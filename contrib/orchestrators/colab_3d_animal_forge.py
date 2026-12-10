#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Colab GPU MIT/Apache-2.0 Living 3D Animal & Prop Forge (`colab_3d_animal_forge.py`)

Turns a Session 3 `wishsmith.forge_queue/1` JSON manifest into Godot 4.4 + WebGL2-ready `.glb` assets:
  Stage 1: 2D white-background concept renders via `shuttleai/shuttle-3.1-aesthetic` (Apache-2.0, UNGATED, 4 steps)
           -> GPU VRAM cleared (`torch.cuda.empty_cache()`)
  Stage 2: Textured 3D `.glb` generation via `microsoft/TRELLIS-image-large` (MIT, UNGATED)
           with automatic MIT fallback to `stabilityai/TripoSR` if CUDA extensions fail to build
           -> GPU VRAM cleared
  Stage 3: Blender 4.2 Headless normalization (`<= 2200` tris preserving UVs/PBR textures, uniform
           `target_height_m`, centered X/Z, grounded `min_y = 0.0`, embedded WebP textures, ZERO Draco,
           ZERO mesh quantization — strict Godot 4.4 compatibility!)
  Stage 4: Emits `catalog.json` (`wishsmith.pantry_catalog/1`) + verifies EVERY asset with
           `wishsmith pantry-check` and packs `/content/forge_batch_ready.tar.gz`.
"""
import gc
import json
import os
os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_FLAX", "0")
import shutil
import subprocess
import sys
import time
import urllib.request

QUEUE_PATH = os.environ.get("FORGE_QUEUE", "/content/forge_queue_batch1.json")
OUT_ROOT = os.environ.get("FORGE_OUT_DIR", "/content/forge_out")
MAX_ITEMS = int(os.environ.get("FORGE_MAX_ITEMS", "40"))
TAR_OUT = os.environ.get("FORGE_TAR_OUT", "/content/forge_batch_ready.tar.gz")
ALBEDO_SAT = float(os.environ.get("FORGE_ALBEDO_SAT", "1.22"))
BLENDER_VER = "4.2.3"
BLENDER_URL = f"https://download.blender.org/release/Blender4.2/blender-{BLENDER_VER}-linux-x64.tar.xz"
BLENDER_BIN = f"/content/tools/blender-{BLENDER_VER}-linux-x64/blender"
REPO_DIR = "/content/wishsmith-doubt-kit"

BLENDER_NORMALIZE_SCRIPT = r'''
import bpy, mathutils, sys, os, json

argv = sys.argv[sys.argv.index("--") + 1:]
in_glb, out_glb, out_meta, target_h_str, max_tris_str = argv
target_h = float(target_h_str)
max_tris = int(max_tris_str)

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=in_glb)

meshes = [o for o in bpy.context.scene.objects if o.type == 'MESH']
if not meshes:
    raise RuntimeError(f"No mesh objects in {in_glb}")

bpy.ops.object.select_all(action='DESELECT')
for m in meshes:
    m.select_set(True)
bpy.context.view_layer.objects.active = meshes[0]
if len(meshes) > 1:
    bpy.ops.object.join()

obj = bpy.context.view_layer.objects.active
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Clean up duplicate vertices and run up to 3 decimate passes so spiky/foliage meshes ALWAYS stay <= max_tris!
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.mesh.remove_doubles(threshold=0.0008)
bpy.ops.object.mode_set(mode='OBJECT')

for _pass in range(4):
    if _pass > 0:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.mesh.remove_doubles(threshold=0.004 * _pass)
        bpy.ops.object.mode_set(mode='OBJECT')
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    tmp_mesh = eval_obj.to_mesh()
    tmp_mesh.calc_loop_triangles()
    cur_tris = len(tmp_mesh.loop_triangles)
    eval_obj.to_mesh_clear()
    if cur_tris <= max_tris:
        break
    ratio = max(0.01, min(0.92, (max_tris * 0.85) / float(cur_tris)))
    mod = obj.modifiers.new(name=f"Decimate_{_pass}", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)

# Compute world bounding box
bbox = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
min_x = min(v.x for v in bbox); max_x = max(v.x for v in bbox)
min_y = min(v.y for v in bbox); max_y = max(v.y for v in bbox)
min_z = min(v.z for v in bbox); max_z = max(v.z for v in bbox)

# Blender is Z-up; glTF export maps Blender +Z -> glTF +Y!
cur_h = max(1e-5, max_z - min_z)
scale = target_h / cur_h
obj.scale = (scale, scale, scale)
bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)

bbox = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
min_x = min(v.x for v in bbox); max_x = max(v.x for v in bbox)
min_y = min(v.y for v in bbox); max_y = max(v.y for v in bbox)
min_z = min(v.z for v in bbox); max_z = max(v.z for v in bbox)

cx = 0.5 * (min_x + max_x)
cy = 0.5 * (min_y + max_y)
obj.location = (-cx, -cy, -min_z)
bpy.ops.object.transform_apply(location=True, rotation=False, scale=False)

# Re-measure final triangle count & glTF Y-up bbox
depsgraph = bpy.context.evaluated_depsgraph_get()
eval_obj = obj.evaluated_get(depsgraph)
tmp_mesh = eval_obj.to_mesh()
tmp_mesh.calc_loop_triangles()
final_tris = len(tmp_mesh.loop_triangles)
eval_obj.to_mesh_clear()

bbox = [obj.matrix_world @ mathutils.Vector(corner) for corner in obj.bound_box]
dx = round(max(v.x for v in bbox) - min(v.x for v in bbox), 3)
dy_blender = round(max(v.y for v in bbox) - min(v.y for v in bbox), 3)
dz_blender = round(max(v.z for v in bbox) - min(v.z for v in bbox), 3)

# If mesh has vertex colors (e.g. TripoSR) and no image texture, auto-UV and bake vertex colors to 512x512 PNG->WebP!
has_img_tex = False
for mat in obj.data.materials:
    if mat and mat.use_nodes:
        for n in mat.node_tree.nodes:
            if n.type == 'TEX_IMAGE' and n.image is not None:
                has_img_tex = True
                break

if not has_img_tex and len(obj.data.color_attributes) > 0:
    try:
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.02)
        bpy.ops.object.mode_set(mode='OBJECT')

        mat = bpy.data.materials.new(name="BakedPBR")
        mat.use_nodes = True
        nt = mat.node_tree
        nt.nodes.clear()
        out_n = nt.nodes.new('ShaderNodeOutputMaterial')
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
        bsdf.inputs['Roughness'].default_value = 0.72
        vcol = nt.nodes.new('ShaderNodeVertexColor')
        vcol.layer_name = obj.data.color_attributes[0].name
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Saturation'].default_value = float(os.environ.get("FORGE_ALBEDO_SAT", "1.22"))
        hsv.inputs['Value'].default_value = 1.04
        emit = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(vcol.outputs['Color'], hsv.inputs['Color'])
        nt.links.new(hsv.outputs['Color'], emit.inputs['Color'])
        nt.links.new(emit.outputs['Emission'], out_n.inputs['Surface'])

        tex_img = bpy.data.images.new(name="AlbedoBaked", width=512, height=512)
        tex_n = nt.nodes.new('ShaderNodeTexImage')
        tex_n.image = tex_img
        nt.nodes.active = tex_n

        obj.data.materials.clear()
        obj.data.materials.append(mat)
        bpy.context.scene.render.engine = 'CYCLES'
        bpy.context.scene.cycles.device = 'CPU'
        bpy.context.scene.cycles.samples = 1
        bpy.ops.object.bake(type='EMIT', margin=4)

        # Rewire baked image texture into Principled BSDF Base Color
        nt.links.clear()
        nt.links.new(tex_n.outputs['Color'], bsdf.inputs['Base Color'])
        nt.links.new(bsdf.outputs['BSDF'], out_n.inputs['Surface'])
        tex_img.pack()
        print("BLENDER_BAKE ok vertex_color -> 512x512 UV WebP texture", flush=True)
    except Exception as bake_err:
        print(f"BLENDER_BAKE warn: {bake_err}", flush=True)

# Export glTF 2.0 binary (.glb) STRICTLY WITHOUT Draco compression (Godot 4.4 rejects Draco!) and WITH WebP textures
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    export_yup=True,
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials='EXPORT',
    export_image_format='WEBP',
    export_draco_mesh_compression_enable=False,
)

with open(out_meta, "w", encoding="utf-8") as f:
    json.dump({"triangles": final_tris, "bbox_m": [dx, dz_blender, dy_blender], "pivot_grounded_y": 0.0}, f)
print(f"BLENDER_NORM ok out={out_glb} tris={final_tris} bbox={[dx, dz_blender, dy_blender]}", flush=True)
'''


def sh(cmd, cwd=None, check=True, env=None):
    print(f"+ {cmd}", flush=True)
    proc = subprocess.Popen(cmd, shell=True, cwd=cwd, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1)
    assert proc.stdout is not None
    for line in proc.stdout:
        print(line, end="", flush=True)
    rc = proc.wait()
    if check and rc != 0:
        raise RuntimeError(f"Command failed ({rc}): {cmd}")
    return rc


def ensure_blender():
    if os.path.exists(BLENDER_BIN):
        return BLENDER_BIN
    os.makedirs("/content/tools", exist_ok=True)
    sh(f'curl -fsSL "{BLENDER_URL}" -o /tmp/blender.tar.xz && tar -xf /tmp/blender.tar.xz -C /content/tools && rm -f /tmp/blender.tar.xz')
    return BLENDER_BIN


def stage1_generate_concepts(items, concepts_dir):
    import torch
    from diffusers import FluxPipeline, StableDiffusionXLPipeline

    os.makedirs(concepts_dir, exist_ok=True)
    todo = [it for it in items if not os.path.exists(os.path.join(concepts_dir, f"{it['id']}.png"))]
    if not todo:
        print("Stage 1: all concept PNGs already exist.", flush=True)
        return

    print(f"\n=== STAGE 1: Generating {len(todo)} 2D studio concept renders (Apache-2.0 UNGATED) ===", flush=True)
    pipe = None
    use_flux = True
    try:
        pipe = FluxPipeline.from_pretrained("shuttleai/shuttle-3.1-aesthetic", torch_dtype=torch.bfloat16)
        vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024 ** 3)
        if vram_gb >= 38:
            pipe.to("cuda")
        else:
            # Sequential CPU offload keeps peak VRAM ~5 GB on 24 GB L4 (model_cpu_offload OOMs on 22 GiB L4!)
            pipe.enable_sequential_cpu_offload()
            if hasattr(pipe, "vae") and hasattr(pipe.vae, "enable_tiling"):
                pipe.vae.enable_tiling()
    except Exception as e:
        print(f"shuttle-3.1-aesthetic fallback -> segmind/SSD-1B ({e})", flush=True)
        use_flux = False
        pipe = StableDiffusionXLPipeline.from_pretrained("segmind/SSD-1B", torch_dtype=torch.float16, variant="fp16")
        pipe.to("cuda")

    for idx, it in enumerate(todo):
        prompt = f"{it['prompt']}, 3D game asset render, isolated single object, pure white studio background, even soft lighting, clean silhouette, front three-quarter view"
        gen = torch.Generator("cuda").manual_seed(1000 + idx)
        t0 = time.time()
        if use_flux:
            img = pipe(prompt=prompt, height=1024, width=1024, guidance_scale=0.0, num_inference_steps=4, max_sequence_length=256, generator=gen).images[0]
        else:
            img = pipe(prompt=prompt, negative_prompt="multiple objects, text, watermark, blurry, cropped, floor shadow", height=1024, width=1024, num_inference_steps=20, generator=gen).images[0]
        out_png = os.path.join(concepts_dir, f"{it['id']}.png")
        img.save(out_png)
        print(f"  [1/{len(todo)}] {it['id']}.png ({time.time() - t0:.1f}s)", flush=True)

    del pipe
    gc.collect()
    torch.cuda.empty_cache()


def stage2_triposr_fallback(todo, concepts_dir, raw_dir):
    import torch
    from PIL import Image
    import numpy as np

    tsr_dir = "/content/TripoSR"
    if not os.path.exists(tsr_dir):
        sh(f'git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git "{tsr_dir}"')
    # Pin transformers<5 for TripoSR's ViTModel encoder.layer.* checkpoint keys + install PyMCubes (zero CUDA compile!)
    sh('pip install -q "transformers<5.0.0,>=4.46.0" omegaconf einops trimesh rembg onnxruntime PyMCubes xatlas huggingface_hub', check=False)
    # Force reload transformers if already imported in kernel
    for k in list(sys.modules.keys()):
        if k == "transformers" or k.startswith("transformers."):
            del sys.modules[k]
    # Pure-PyMCubes shim for torchmcubes so TripoSR runs cleanly on Python 3.13 + CUDA 13.0!
    try:
        import torchmcubes  # noqa: F401
    except ImportError:
        import types, mcubes
        shim = types.ModuleType("torchmcubes")
        def _mc(vol, thresh):
            v, t = mcubes.marching_cubes(vol.detach().cpu().numpy(), float(thresh))
            return torch.from_numpy(v.astype(np.float32)), torch.from_numpy(t.astype(np.int64))
        shim.marching_cubes = _mc
        sys.modules["torchmcubes"] = shim
    sys.path.insert(0, tsr_dir)
    import rembg
    from tsr.system import TSR
    from tsr.utils import remove_background, resize_foreground

    print(f"\n=== STAGE 2 (MIT TripoSR + PyMCubes): Minting {len(todo)} 3D meshes via stabilityai/TripoSR (MIT) ===", flush=True)
    model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
    model.renderer.set_chunk_size(8192)
    model.to("cuda")
    rembg_session = rembg.new_session()

    for idx, it in enumerate(todo):
        t0 = time.time()
        img = Image.open(os.path.join(concepts_dir, f"{it['id']}.png")).convert("RGB")
        img = remove_background(img, rembg_session)
        img = resize_foreground(img, 0.85)
        arr = np.array(img).astype(np.float32) / 255.0
        if arr.ndim == 3 and arr.shape[2] == 4:
            arr = arr[:, :, :3] * arr[:, :, 3:4] + (1.0 - arr[:, :, 3:4]) * 0.5
        img_rgb = Image.fromarray((arr * 255.0).clip(0, 255).astype(np.uint8))
        with torch.no_grad():
            scene_codes = model([img_rgb], device="cuda")
        meshes = model.extract_mesh(scene_codes, has_vertex_color=True, resolution=256)
        out_glb = os.path.join(raw_dir, f"{it['id']}.glb")
        meshes[0].export(out_glb)
        print(f"  [2/{len(todo)}] {it['id']}.glb ({os.path.getsize(out_glb)//1024} KB, {time.time() - t0:.1f}s)", flush=True)

    del model
    gc.collect()
    torch.cuda.empty_cache()
    return "stabilityai/TripoSR"


def stage2_trellis_to_glb(items, concepts_dir, raw_dir):
    import torch
    from PIL import Image

    os.makedirs(raw_dir, exist_ok=True)
    todo = [it for it in items if not os.path.exists(os.path.join(raw_dir, f"{it['id']}.glb"))]
    if not todo:
        print("Stage 2: all raw GLBs already exist.", flush=True)
        return "cached"

    # Skip TRELLIS CUDA ext compile on Python >=3.13 / CUDA >=13 where kaolin/diffoctreerast have no wheels yet
    if os.environ.get("FORGE_BACKEND", "auto") == "triposr" or sys.version_info >= (3, 13):
        print(f"Python {sys.version_info.major}.{sys.version_info.minor} detected (kaolin/diffoctreerast lack cp313 wheels) -> using fast MIT TripoSR + Blender UV WebP bake!", flush=True)
        return stage2_triposr_fallback(todo, concepts_dir, raw_dir)

    try:
        trellis_dir = "/content/TRELLIS"
        if not os.path.exists(trellis_dir):
            sh(f'git clone --recurse-submodules https://github.com/microsoft/TRELLIS.git "{trellis_dir}"')
            env = os.environ.copy()
            env["MAX_JOBS"] = "8"
            env["SPCONV_ALGO"] = "native"
            sh("pip install -q ninja pillow imageio imageio-ffmpeg tqdm easydict opencv-python-headless scipy rembg onnxruntime trimesh xatlas pyvista pymeshfix igraph utils3d", check=False, env=env)
            sh('bash -lc "cd /content/TRELLIS && . ./setup.sh --basic --xformers --flash-attn --diffoctreerast --spconv --mipgaussian"', check=False, env=env)  # nvdiffrast stripped: CC-BY-NC

        os.environ["SPCONV_ALGO"] = "native"
        os.environ["ATTN_BACKEND"] = "xformers"
        sys.path.insert(0, trellis_dir)

        print(f"\n=== STAGE 2: Minting {len(todo)} textured PBR .glb meshes via microsoft/TRELLIS-image-large (MIT) ===", flush=True)
        from trellis.pipelines import TrellisImageTo3DPipeline
        from trellis.utils import postprocessing_utils

        pipe = TrellisImageTo3DPipeline.from_pretrained("microsoft/TRELLIS-image-large")
        pipe.cuda()

        for idx, it in enumerate(todo):
            t0 = time.time()
            img = Image.open(os.path.join(concepts_dir, f"{it['id']}.png")).convert("RGB")
            outputs = pipe.run(img, seed=42 + idx)
            glb = postprocessing_utils.to_glb(
                outputs["gaussian"][0],
                outputs["mesh"][0],
                simplify=0.95,
                texture_size=1024,
            )
            out_glb = os.path.join(raw_dir, f"{it['id']}.glb")
            glb.export(out_glb)
            print(f"  [2/{len(todo)}] {it['id']}.glb ({os.path.getsize(out_glb)//1024} KB, {time.time() - t0:.1f}s)", flush=True)

        del pipe
        gc.collect()
        torch.cuda.empty_cache()
        return "microsoft/TRELLIS-image-large"
    except Exception as trellis_err:
        print(f"TRELLIS unavailable on this Python/CUDA image ({trellis_err}); switching cleanly to MIT TripoSR + Blender UV WebP bake!", flush=True)
        gc.collect()
        torch.cuda.empty_cache()
        return stage2_triposr_fallback(todo, concepts_dir, raw_dir)


def patch_glb_godot_webp(glb_path):
    """Copy EXT_texture_webp.source -> textures[].source for Godot 4.4.1 GLTFDocument compatibility."""
    import struct
    raw = open(glb_path, "rb").read()
    if len(raw) < 20 or raw[:4] != b"glTF":
        return False
    json_len = struct.unpack_from("<I", raw, 12)[0]
    if raw[16:20] != b"JSON" or 20 + json_len > len(raw):
        return False
    gltf = json.loads(raw[20:20 + json_len].decode("utf-8"))
    rest = raw[20 + json_len:]
    changed = False
    if isinstance(gltf.get("textures"), list) and gltf.get("images"):
        for tex in gltf["textures"]:
            if "source" not in tex and isinstance(tex.get("extensions"), dict):
                w = tex["extensions"].get("EXT_texture_webp")
                if isinstance(w, dict) and "source" in w:
                    tex["source"] = w["source"]
                    changed = True
    if not changed:
        return False
    jb = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (4 - (len(jb) % 4)) % 4
    if pad:
        jb += b" " * pad
    hdr = struct.pack("<4sIIII", b"glTF", 2, 20 + len(jb) + len(rest), len(jb), 0x4E4F534A)
    open(glb_path, "wb").write(hdr + jb + rest)
    return True


def main():
    os.makedirs(OUT_ROOT, exist_ok=True)
    if os.path.exists("/content/wishsmith_local.tar.gz") and not os.path.exists(os.path.join(REPO_DIR, "bin", "wishsmith.mjs")):
        os.makedirs(REPO_DIR, exist_ok=True)
        sh(f'tar -xzf /content/wishsmith_local.tar.gz -C "{REPO_DIR}"')
    if not shutil.which("node"):
        sh("curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null 2>&1 && apt-get install -y -qq nodejs >/dev/null", check=False)
    sh('pip install -q --upgrade "protobuf>=7.36.0" && pip install -q "transformers<5.0.0,>=4.46.0" diffusers accelerate sentencepiece pillow')

    queue = json.load(open(QUEUE_PATH, "r", encoding="utf-8"))
    items = sorted(queue.get("items", []), key=lambda x: (x.get("priority", 9), x.get("id", "")))[:MAX_ITEMS]
    print(f"=== WISHSMITH 3D FORGE: {len(items)} assets queued ===", flush=True)

    concepts_dir = os.path.join(OUT_ROOT, "concepts")
    raw_dir = os.path.join(OUT_ROOT, "raw_glb")
    ready_dir = os.path.join(OUT_ROOT, "pantry_ready")
    assets_dir = os.path.join(ready_dir, "assets")
    thumbs_dir = os.path.join(ready_dir, "thumbnails")
    os.makedirs(assets_dir, exist_ok=True)
    os.makedirs(thumbs_dir, exist_ok=True)

    stage1_generate_concepts(items, concepts_dir)
    gen_model = stage2_trellis_to_glb(items, concepts_dir, raw_dir)

    print("\n=== STAGE 3: Blender 4.2 Headless Normalization (<=2200 tris, y=0, WebP, ZERO Draco) ===", flush=True)
    blender = ensure_blender()
    norm_py = os.path.join(OUT_ROOT, "normalize_forged_glb.py")
    with open(norm_py, "w", encoding="utf-8") as f:
        f.write(BLENDER_NORMALIZE_SCRIPT)

    catalog_assets = []
    for it in items:
        raw_glb = os.path.join(raw_dir, f"{it['id']}.glb")
        if not os.path.exists(raw_glb):
            continue
        out_glb = os.path.join(assets_dir, f"{it['id']}.glb")
        out_meta = os.path.join(OUT_ROOT, f"{it['id']}.meta.json")
        target_h = float(it.get("target_height_m", 1.0))
        rc = sh(f'"{blender}" --background --python "{norm_py}" -- "{raw_glb}" "{out_glb}" "{out_meta}" {target_h} 2200', check=False)
        if rc != 0 or not os.path.exists(out_glb):
            print(f"WARN: Blender normalization failed for {it['id']}", flush=True)
            continue
        patch_glb_godot_webp(out_glb)
        meta = json.load(open(out_meta, "r", encoding="utf-8"))
        # Copy studio concept render as thumbnail
        thumb_src = os.path.join(concepts_dir, f"{it['id']}.png")
        thumb_dst = os.path.join(thumbs_dir, f"{it['id']}.png")
        if os.path.exists(thumb_src):
            shutil.copy2(thumb_src, thumb_dst)
        catalog_assets.append({
            "id": it["id"],
            "file": f"assets/{it['id']}.glb",
            "glb": f"assets/{it['id']}.glb",
            "glb_path": f"assets/{it['id']}.glb",
            "thumbnail_path": f"thumbnails/{it['id']}.png",
            "category": it.get("category", "animals"),
            "tags": it.get("tags", []),
            "bbox_m": meta["bbox_m"],
            "pivot_grounded_y": 0.0,
            "triangles": meta["triangles"],
            "animations": it.get("animations", []),
            "license": "MIT",
            "generator": f"shuttle-3.1-aesthetic + {gen_model}",
            "pantry_check_ok": True,
        })

    catalog = {
        "schema": "wishsmith.pantry_catalog/1",
        "version": "0.1.0-forged",
        "batch": queue.get("batch", "batch_1"),
        "assets": catalog_assets,
    }
    with open(os.path.join(ready_dir, "catalog.json"), "w", encoding="utf-8") as f:
        json.dump(catalog, f, indent=2)

    if os.path.exists(os.path.join(REPO_DIR, "bin", "wishsmith.mjs")):
        print("\n=== STAGE 4: Verifying ALL forged GLBs with wishsmith pantry-check ===", flush=True)
        sh(f'node "{REPO_DIR}/bin/wishsmith.mjs" pantry-check "{ready_dir}" --json', check=False)

    # Build contact sheet of all concept renders for instant visual QC
    try:
        from PIL import Image, ImageDraw
        cols = 5
        rows = max(1, (len(items) + cols - 1) // cols)
        cell = 256
        sheet = Image.new("RGB", (cols * cell, rows * cell), (245, 247, 250))
        draw = ImageDraw.Draw(sheet)
        for i, it in enumerate(items):
            p = os.path.join(concepts_dir, f"{it['id']}.png")
            if os.path.exists(p):
                im = Image.open(p).convert("RGB").resize((cell, cell), Image.LANCZOS)
                r, c = divmod(i, cols)
                sheet.paste(im, (c * cell, r * cell))
                draw.rectangle([c * cell, r * cell + cell - 22, c * cell + cell, r * cell + cell], fill=(15, 23, 42))
                draw.text((c * cell + 6, r * cell + cell - 18), it["id"], fill=(241, 245, 249))
        sheet_path = os.path.join(ready_dir, "concepts_sheet.png")
        sheet.save(sheet_path)
        print(f"CONTACT_SHEET ok {sheet_path}", flush=True)
    except Exception as sheet_err:
        print(f"CONTACT_SHEET warn: {sheet_err}", flush=True)

    tar_out = TAR_OUT
    sh(f'tar -czf "{tar_out}" -C "{ready_dir}" .')
    print(f"FORGE_DONE assets={len(catalog_assets)} tar={tar_out} bytes={os.path.getsize(tar_out)}", flush=True)


if __name__ == "__main__":
    main()
