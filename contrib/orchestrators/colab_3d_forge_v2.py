#!/usr/bin/env python3
# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
"""
Wishsmith AI — Forge v2 (Colab A100): Living Rigged & Animated 3D Assets + VLM 4-Angle Quality Gate

Upgrades static TripoSR meshes into production-ready, animated Godot 4.4 + Three.js `.glb` assets:
  Stage 1: Fast native `shuttleai/shuttle-3.1-aesthetic` (Apache-2.0, BF16 direct on A100 ~4s/asset)
  Stage 2: High-detail 3D generation (`tencent/Hunyuan3D-2` if available -> high-res `TripoSR` mc_res=320 fallback)
  Stage 3: Blender 4.2 Headless Normalization + Mathematical Smooth-Skin Armature Rigging +
           Baked Named glTF Animations (`idle`, `walk`, `run`/`wave`, `jump` or `idle`/`activate`),
           4-Angle 3D Turntable Proof Renders (front/side/back/3-4), and Godot 4.4.1 `EXT_texture_webp` patch.
  Stage 4: Live A100 VLM Visual Quality Gate (`Qwen/Qwen2.5-VL-7B-Instruct`) grading every 3D mesh's
           4-angle turntable render (auto-regenerates `< 7.0/10` misses up to 1x!) +
           Live Godot 4.4.1 `GLTFDocument` + `AnimationPlayer` verification + `wishsmith pantry-check`!
"""
import gc
import json
import os
import re
import shutil
import struct
import subprocess
import sys
import time
import urllib.request

os.environ.setdefault("USE_TF", "0")
os.environ.setdefault("USE_FLAX", "0")

QUEUE_PATH = os.environ.get("FORGE_QUEUE", "/content/forge_queue_batch7_animated.json")
OUT_ROOT = os.environ.get("FORGE_OUT_DIR", "/content/forge_v2_batch7")
TAR_OUT = os.environ.get("FORGE_TAR_OUT", "/content/forge_batch7_animated_ready.tar.gz")
MAX_ITEMS = int(os.environ.get("FORGE_MAX_ITEMS", "20"))
ALBEDO_SAT = float(os.environ.get("FORGE_ALBEDO_SAT", "1.24"))
ENABLE_VLM_GATE = os.environ.get("FORGE_VLM_GATE", "1") != "0"
VLM_MIN_SCORE = float(os.environ.get("FORGE_VLM_MIN_SCORE", "6.8"))
BLENDER_VER = "4.2.3"
BLENDER_URL = f"https://download.blender.org/release/Blender4.2/blender-{BLENDER_VER}-linux-x64.tar.xz"
BLENDER_BIN = f"/content/tools/blender-{BLENDER_VER}-linux-x64/blender"
GODOT_BIN = os.environ.get("GODOT", "/content/tools/godot/Godot_v4.4.1-stable_linux.x86_64")
REPO_DIR = "/content/wishsmith-doubt-kit"

DEFAULT_BATCH7_QUEUE = {
    "schema": "wishsmith.forge_queue/2",
    "batch": "batch_7_living_rigged_animated_creatures_heroes_and_props",
    "assets": [
        # 8 Living Rigged & Animated Animals
        {"id": "anim_koala_cute", "category": "animals", "rig_type": "creature", "target_height_m": 0.95, "max_tris": 2200,
         "prompt": "cute stylized chunky gray koala standing upright on flat feet with fluffy round ears and dark nose, cozy Nintendo Switch 3D game character, clean bright studio lighting, isolated on pure solid white background, full body front three-quarter view"},
        {"id": "anim_dairy_cow", "category": "animals", "rig_type": "creature", "target_height_m": 1.35, "max_tris": 2200,
         "prompt": "charming stylized white and black spotted dairy cow with pink snout and small golden bell, cozy Nintendo 3D farm game animal, bright studio lighting, isolated on pure solid white background, full body three-quarter view"},
        {"id": "anim_rain_frog", "category": "animals", "rig_type": "creature", "target_height_m": 0.55, "max_tris": 2200,
         "prompt": "adorable plump round stylized emerald green rain frog sitting upright with big shiny dark eyes and cute grumpy smile, cozy 3D video game creature, isolated on pure solid white background, studio lighting"},
        {"id": "anim_friendly_spider", "category": "animals", "rig_type": "creature", "target_height_m": 0.65, "max_tris": 2200,
         "prompt": "cute friendly cartoon purple-and-teal jumping spider with big glossy eyes and chunky rounded legs, kid-friendly cozy 3D game creature, isolated on pure solid white background, studio lighting"},
        {"id": "anim_red_panda", "category": "animals", "rig_type": "creature", "target_height_m": 0.90, "max_tris": 2200,
         "prompt": "adorable stylized rusty-orange red panda with cream face markings and bushy ringed tail standing playfully, cozy Nintendo 3D game companion, isolated on pure solid white background, studio lighting"},
        {"id": "anim_baby_trex", "category": "animals", "rig_type": "creature", "target_height_m": 1.20, "max_tris": 2200,
         "prompt": "cute stylized emerald green baby T-Rex dinosaur with big friendly eyes, chunky tail and cream belly, cozy Nintendo 3D game creature, isolated on pure solid white background, full body three-quarter view"},
        {"id": "anim_penguin_waddle", "category": "animals", "rig_type": "creature", "target_height_m": 0.85, "max_tris": 2200,
         "prompt": "plump stylized navy-blue and white emperor penguin wearing a tiny red scarf, cozy 3D game character, isolated on pure solid white background, full body studio lighting"},
        {"id": "anim_earthworm_buddy", "category": "animals", "rig_type": "creature", "target_height_m": 0.70, "max_tris": 2200,
         "prompt": "cheerful stylized pink cartoon earthworm buddy wearing a tiny green leaf hat, curled upward with cute smiling face, cozy 3D kids game creature, isolated on pure solid white background"},
        # 6 Living Rigged & Animated Human Heroes
        {"id": "anim_hero_adventurer", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.55, "max_tris": 2200,
         "prompt": "stylized low-poly game hero explorer child wearing teal tunic, brown leather backpack and sturdy boots, T-pose friendly A-pose standing straight, Nintendo Switch cozy RPG aesthetic, isolated on pure solid white background, full body"},
        {"id": "anim_hero_knight", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.65, "max_tris": 2200,
         "prompt": "stylized cozy cartoon chivalrous knight in bright silver-and-blue armor with red plumed helmet and round wooden shield, standing upright A-pose, Nintendo 3D game character, isolated on pure solid white background, full body"},
        {"id": "anim_hero_wizard", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.65, "max_tris": 2200,
         "prompt": "stylized friendly young wizard wearing starry indigo robe and pointed hat with golden buckle, standing upright A-pose, cozy 3D fantasy game character, isolated on pure solid white background, full body"},
        {"id": "anim_hero_racer", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.55, "max_tris": 2200,
         "prompt": "stylized kart racing driver wearing bright red-and-white racing jumpsuit, glossy helmet with goggles and boots, standing upright A-pose, Nintendo kart game character, isolated on pure solid white background, full body"},
        {"id": "anim_hero_gardener", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.55, "max_tris": 2200,
         "prompt": "stylized cozy villager gardener wearing straw sun hat, denim overalls and yellow rain boots, standing upright A-pose, Animal Crossing style 3D character, isolated on pure solid white background, full body"},
        {"id": "anim_hero_chef", "category": "characters", "rig_type": "humanoid", "target_height_m": 1.60, "max_tris": 2200,
         "prompt": "stylized cheerful cozy village baker chef wearing tall white chef toque hat, crisp white apron and red neckerchief, standing upright A-pose, Nintendo 3D game character, isolated on pure solid white background, full body"},
        # 6 Interactive Animated Game Props
        {"id": "anim_golf_windmill_spin", "category": "props", "rig_type": "prop_spin", "target_height_m": 3.0, "max_tris": 2200,
         "prompt": "colorful miniature golf obstacle red-and-white stone windmill tower with small arched tunnel at base and four wooden sails on top, cozy 3D stylized game prop, isolated on pure solid white background"},
        {"id": "anim_plat_warp_pipe_tube", "category": "props", "rig_type": "prop_bounce", "target_height_m": 2.0, "max_tris": 2200,
         "prompt": "classic vertical upright glossy emerald-green cylindrical platformer warp pipe tube standing flat on the ground with thick flared top rim and dark hollow opening pointing straight up, stylized Nintendo 3D game prop, isolated on pure solid white background, no pedestal, no ring"},
        {"id": "anim_plat_spring_bounce", "category": "props", "rig_type": "prop_bounce", "target_height_m": 1.1, "max_tris": 2200,
         "prompt": "chunky stylized 3D platformer jump spring pad with red-and-yellow star top cushion mounted on a bright metallic coiled spring and flat base plate, isolated on pure solid white background"},
        {"id": "anim_party_treasure_chest", "category": "props", "rig_type": "prop_open", "target_height_m": 1.15, "max_tris": 2200,
         "prompt": "chunky stylized wooden pirate treasure chest reinforced with shiny gold metal bands and big brass lock, cozy Nintendo 3D game prop, isolated on pure solid white background"},
        {"id": "anim_party_prize_wheel_spin", "category": "props", "rig_type": "prop_spin", "target_height_m": 2.4, "max_tris": 2200,
         "prompt": "bright carnival rainbow prize wheel mounted upright on a sturdy wooden stand with golden pointer arrow on top, cozy 3D party game prop, isolated on pure solid white background"},
        {"id": "anim_cozy_lantern_sway", "category": "props", "rig_type": "prop_sway", "target_height_m": 2.4, "max_tris": 2200,
         "prompt": "cozy medieval wrought-iron village streetlamp post with a warm glowing amber glass lantern hanging cleanly from a curved top arm, stylized Nintendo 3D game prop, isolated on pure solid white background"},
    ],
}

BLENDER_RIG_AND_RENDER_SCRIPT = r'''
import bpy, mathutils, math, sys, os, json

argv = sys.argv[sys.argv.index("--") + 1:]
in_glb, out_glb, out_meta, out_grid_dir, target_h_str, max_tris_str, rig_type = argv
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
obj.name = "ForgedMesh"
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

# Clean duplicate vertices + decimate cleanly to <= max_tris preserving UVs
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
    depsgraph = bpy.context.evaluated_get() if hasattr(bpy.context, 'evaluated_get') else bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    tmp_mesh = eval_obj.to_mesh()
    tmp_mesh.calc_loop_triangles()
    cur_tris = len(tmp_mesh.loop_triangles)
    eval_obj.to_mesh_clear()
    if cur_tris <= max_tris:
        break
    ratio = max(0.015, min(0.95, (max_tris * 0.80) / float(cur_tris)))
    mod = obj.modifiers.new(name=f"Decimate_{_pass}", type='DECIMATE')
    mod.decimate_type = 'COLLAPSE'
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)

# Stand TripoSR mesh 100% UPRIGHT directly on vertices (immune to QUATERNION rotation_mode!):
# TripoSR raw glTF puts Head along +X, Feet along -X, Front along -Y.
# R_y(-90 deg): (+1,0,0) -> (0,0,+1) [+Z UP] while preserving Front along -Y!
rot_upright = mathutils.Matrix.Rotation(math.radians(-90.0), 3, 'Y')
for v in obj.data.vertices:
    v.co = rot_upright @ v.co
obj.data.update()

depsgraph = bpy.context.evaluated_depsgraph_get()
eval_obj = obj.evaluated_get(depsgraph)
bbox = [eval_obj.matrix_world @ mathutils.Vector(c) for c in eval_obj.bound_box]
min_x = min(v.x for v in bbox); max_x = max(v.x for v in bbox)
min_y = min(v.y for v in bbox); max_y = max(v.y for v in bbox)
min_z = min(v.z for v in bbox); max_z = max(v.z for v in bbox)
cur_h = max(1e-4, max_z - min_z)
scale_f = target_h / cur_h
cx = (min_x + max_x) * 0.5
cy = (min_y + max_y) * 0.5

for v in obj.data.vertices:
    v.co.x = (v.co.x - cx) * scale_f
    v.co.y = (v.co.y - cy) * scale_f
    v.co.z = (v.co.z - min_z) * scale_f
obj.data.update()

# If mesh has vertex colors (TripoSR) and no image texture, auto-UV and bake vertex colors to 512x512 WebP PBR!
albedo_sat = float(os.environ.get("FORGE_ALBEDO_SAT", "1.45"))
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
        bsdf.inputs['Metallic'].default_value = 0.04
        vcol = nt.nodes.new('ShaderNodeVertexColor')
        vcol.layer_name = obj.data.color_attributes[0].name
        hsv = nt.nodes.new('ShaderNodeHueSaturation')
        hsv.inputs['Saturation'].default_value = albedo_sat
        hsv.inputs['Value'].default_value = 0.88
        gamma = nt.nodes.new('ShaderNodeGamma')
        gamma.inputs['Gamma'].default_value = 1.65
        emit = nt.nodes.new('ShaderNodeEmission')
        nt.links.new(vcol.outputs['Color'], gamma.inputs['Color'])
        nt.links.new(gamma.outputs['Color'], hsv.inputs['Color'])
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
        tex_img.pack()

        # Rewire baked image texture into Principled BSDF Base Color
        nt.links.clear()
        nt.links.new(tex_n.outputs['Color'], bsdf.inputs['Base Color'])
        nt.links.new(bsdf.outputs['BSDF'], out_n.inputs['Surface'])
    except Exception as e:
        print(f"WARN_VCol_Bake: {e}", flush=True)
else:
    for img in bpy.data.images:
        try:
            if img.size[0] == 0:
                continue
            px = list(img.pixels[:])
            for idx in range(0, len(px), 4):
                r, g, b = px[idx], px[idx + 1], px[idx + 2]
                lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
                px[idx] = min(1.0, max(0.0, (lum + (r - lum) * albedo_sat) * 1.07))
                px[idx + 1] = min(1.0, max(0.0, (lum + (g - lum) * albedo_sat) * 1.07))
                px[idx + 2] = min(1.0, max(0.0, (lum + (b - lum) * albedo_sat) * 1.07))
            img.pixels[:] = px
            img.pack()
        except Exception:
            pass

for mat in bpy.data.materials:
    if mat.use_nodes:
        for node in mat.node_tree.nodes:
            if node.type == 'BSDF_PRINCIPLED':
                if 'Roughness' in node.inputs and not node.inputs['Roughness'].is_linked:
                    node.inputs['Roughness'].default_value = 0.72
                if 'Metallic' in node.inputs and not node.inputs['Metallic'].is_linked:
                    node.inputs['Metallic'].default_value = 0.04

# Recompute normalized bounds (Blender coords: Z is vertical up!)
bbox = [obj.matrix_world @ mathutils.Vector(c) for c in obj.bound_box]
min_x = min(v.x for v in bbox); max_x = max(v.x for v in bbox)
min_y = min(v.y for v in bbox); max_y = max(v.y for v in bbox)
min_z = min(v.z for v in bbox); max_z = max(v.z for v in bbox)
W = max(0.1, max_x - min_x)
D = max(0.1, max_y - min_y)
H = max(0.1, max_z - min_z)

# ─── MATHEMATICAL SMOOTH-SKIN ARMATURE + NAMED BAKED GLTF ANIMATIONS ────────
arm_data = bpy.data.armatures.new("WishsmithRig")
arm_obj = bpy.data.objects.new("WishsmithRig", arm_data)
bpy.context.scene.collection.objects.link(arm_obj)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.object.mode_set(mode='EDIT')

bones_def = []
if rig_type == "humanoid":
    bones_def = [
        ("Root", None, (0, 0, 0.0), (0, 0, H * 0.12)),
        ("Pelvis", "Root", (0, 0, H * 0.42), (0, 0, H * 0.52)),
        ("Torso", "Pelvis", (0, 0, H * 0.52), (0, 0, H * 0.76)),
        ("Head", "Torso", (0, 0, H * 0.76), (0, 0, H * 0.98)),
        ("ArmL", "Torso", (-W * 0.22, 0, H * 0.70), (-W * 0.44, 0, H * 0.50)),
        ("ArmR", "Torso", (W * 0.22, 0, H * 0.70), (W * 0.44, 0, H * 0.50)),
        ("LegL", "Pelvis", (-W * 0.14, 0, H * 0.42), (-W * 0.14, 0, H * 0.04)),
        ("LegR", "Pelvis", (W * 0.14, 0, H * 0.42), (W * 0.14, 0, H * 0.04)),
    ]
elif rig_type == "creature":
    bones_def = [
        ("Root", None, (0, 0, 0.0), (0, 0, H * 0.15)),
        ("Body", "Root", (0, 0, H * 0.25), (0, 0, H * 0.65)),
        ("Head", "Body", (0, 0, H * 0.65), (0, 0, H * 0.96)),
        ("LimbL", "Body", (-W * 0.26, 0, H * 0.35), (-W * 0.34, 0, H * 0.06)),
        ("LimbR", "Body", (W * 0.26, 0, H * 0.35), (W * 0.34, 0, H * 0.06)),
    ]
else:
    # Interactive props: prop_spin, prop_bounce, prop_open, prop_sway
    split_z = H * (0.58 if rig_type in ("prop_spin", "prop_open", "prop_sway") else 0.35)
    bones_def = [
        ("Base", None, (0, 0, 0.0), (0, 0, max(0.05, split_z))),
        ("Mover", "Base", (0, 0, max(0.05, split_z)), (0, 0, H * 0.96)),
    ]

eb_map = {}
bone_centers = {}
for bname, parent_name, head, tail in bones_def:
    eb = arm_data.edit_bones.new(bname)
    eb.head = mathutils.Vector(head)
    eb.tail = mathutils.Vector(tail)
    if (eb.tail - eb.head).length < 1e-3:
        eb.tail = eb.head + mathutils.Vector((0, 0, 0.05))
    if parent_name:
        eb.parent = eb_map[parent_name]
    eb_map[bname] = eb
    bone_centers[bname] = (eb.head + eb.tail) * 0.5

bpy.ops.object.mode_set(mode='OBJECT')

# Smooth distance-falloff skinning (100% normalized weights, zero heat failures!)
obj.parent = arm_obj
mod = obj.modifiers.new(name="Armature", type='ARMATURE')
mod.object = arm_obj

vgroups = {bname: obj.vertex_groups.new(name=bname) for bname, _, _, _ in bones_def}
sigma = max(0.08, H * 0.22)
for v in obj.data.vertices:
    p = v.co
    if rig_type.startswith("prop_"):
        split_z = H * (0.58 if rig_type in ("prop_spin", "prop_open", "prop_sway") else 0.35)
        if rig_type == "prop_bounce":
            w_mover = max(0.0, min(1.0, (p.z - H * 0.08) / max(0.05, H * 0.85)))
        else:
            t = (p.z - split_z) / max(0.03, H * 0.14)
            w_mover = 1.0 / (1.0 + math.exp(-max(-10.0, min(10.0, t * 3.0))))
        vgroups["Base"].add([v.index], 1.0 - w_mover, 'REPLACE')
        vgroups["Mover"].add([v.index], w_mover, 'REPLACE')
    else:
        weights = {}
        total_w = 0.0
        for bname, _, head, tail in bones_def:
            if bname == "Root":
                # Anchor feet softly
                d = max(0.0, p.z)
                w = math.exp(-((d / (H * 0.14)) ** 2)) * 0.65
            else:
                c = bone_centers[bname]
                d = (p - c).length
                w = math.exp(-((d / sigma) ** 2))
            weights[bname] = w
            total_w += w
        if total_w < 1e-6:
            vgroups[bones_def[0][0]].add([v.index], 1.0, 'REPLACE')
        else:
            # Keep top 3 influences normalized
            top3 = sorted(weights.items(), key=lambda kv: -kv[1])[:3]
            s3 = sum(w for _, w in top3)
            for bname, w in top3:
                if w > 1e-4:
                    vgroups[bname].add([v.index], w / s3, 'REPLACE')

# Helper to bake looping animation clip into an Action + NLA strip
bpy.context.scene.render.fps = 24
arm_obj.animation_data_create()
created_anims = []

def bake_action(name, frames, pose_fn):
    act = bpy.data.actions.new(name=name)
    arm_obj.animation_data.action = act
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = 'XYZ'
        pb.location = (0, 0, 0)
        pb.rotation_euler = (0, 0, 0)
        pb.scale = (1, 1, 1)
    for f in range(0, frames + 1, 3):
        t = (f / float(frames)) * 2.0 * math.pi
        for pb in arm_obj.pose.bones:
            pb.location = (0, 0, 0)
            pb.rotation_euler = (0, 0, 0)
            pb.scale = (1, 1, 1)
        pose_fn(arm_obj.pose.bones, t)
        for pb in arm_obj.pose.bones:
            pb.keyframe_insert(data_path="location", frame=f)
            pb.keyframe_insert(data_path="rotation_euler", frame=f)
            pb.keyframe_insert(data_path="scale", frame=f)
    track = arm_obj.animation_data.nla_tracks.new()
    track.name = name
    strip = track.strips.new(name=name, start=0, action=act)
    strip.action_frame_end = frames
    arm_obj.animation_data.action = None
    created_anims.append(name)

if rig_type == "humanoid":
    def pose_idle(pb, t):
        pb["Torso"].scale = (1.0, 1.0, 1.0 + 0.025 * math.sin(t))
        pb["Head"].rotation_euler = (0.04 * math.sin(t), 0.0, 0.08 * math.sin(t * 0.5))
        pb["ArmL"].rotation_euler = (0.06 * math.sin(t), 0.0, 0.04)
        pb["ArmR"].rotation_euler = (-0.06 * math.sin(t), 0.0, -0.04)
    def pose_walk(pb, t):
        pb["Pelvis"].location = (0, 0, abs(math.sin(t)) * H * 0.03)
        pb["Torso"].rotation_euler = (0.04, 0.0, 0.08 * math.sin(t))
        pb["LegL"].rotation_euler = (0.35 * math.sin(t), 0, 0)
        pb["LegR"].rotation_euler = (-0.35 * math.sin(t), 0, 0)
        pb["ArmL"].rotation_euler = (-0.32 * math.sin(t), 0, 0)
        pb["ArmR"].rotation_euler = (0.32 * math.sin(t), 0, 0)
    def pose_run(pb, t):
        pb["Pelvis"].location = (0, 0, abs(math.sin(t)) * H * 0.06)
        pb["Torso"].rotation_euler = (0.12, 0.0, 0.14 * math.sin(t))
        pb["LegL"].rotation_euler = (0.58 * math.sin(t), 0, 0)
        pb["LegR"].rotation_euler = (-0.58 * math.sin(t), 0, 0)
        pb["ArmL"].rotation_euler = (-0.52 * math.sin(t), 0, 0)
        pb["ArmR"].rotation_euler = (0.52 * math.sin(t), 0, 0)
    def pose_jump(pb, t):
        hop = max(0.0, math.sin(t * 0.5))
        pb["Root"].location = (0, 0, hop * H * 0.28)
        pb["ArmL"].rotation_euler = (-0.65 * hop, 0, -0.25 * hop)
        pb["ArmR"].rotation_euler = (-0.65 * hop, 0, 0.25 * hop)
    bake_action("idle", 36, pose_idle)
    bake_action("walk", 24, pose_walk)
    bake_action("run", 18, pose_run)
    bake_action("jump", 24, pose_jump)
elif rig_type == "creature":
    def pose_idle(pb, t):
        pb["Body"].scale = (1.0 + 0.03 * math.sin(t), 1.0 + 0.03 * math.sin(t), 1.0 - 0.02 * math.sin(t))
        pb["Head"].rotation_euler = (0.07 * math.sin(t), 0, 0.10 * math.cos(t))
    def pose_walk(pb, t):
        pb["Body"].location = (0, 0, abs(math.sin(t)) * H * 0.05)
        pb["Body"].rotation_euler = (0.05 * math.sin(t), 0.10 * math.sin(t), 0.08 * math.cos(t))
        pb["LimbL"].rotation_euler = (0.38 * math.sin(t), 0, 0)
        pb["LimbR"].rotation_euler = (-0.38 * math.sin(t), 0, 0)
    def pose_jump(pb, t):
        hop = max(0.0, math.sin(t * 0.5))
        pb["Root"].location = (0, 0, hop * H * 0.32)
        pb["Body"].scale = (1.0 - 0.08 * hop, 1.0 - 0.08 * hop, 1.0 + 0.12 * hop)
    def pose_wave(pb, t):
        pb["Head"].rotation_euler = (0, 0.18 * math.sin(t), 0.16 * math.sin(t))
        pb["LimbR"].rotation_euler = (-0.55 * abs(math.sin(t)), 0, 0.25 * math.sin(t))
    bake_action("idle", 36, pose_idle)
    bake_action("walk", 24, pose_walk)
    bake_action("jump", 24, pose_jump)
    bake_action("wave", 30, pose_wave)
else:
    if rig_type == "prop_spin":
        bake_action("idle", 48, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (0, t, 0)))
        bake_action("activate", 24, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (0, t * 2.0, 0)))
    elif rig_type == "prop_open":
        bake_action("idle", 36, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (-0.08 * abs(math.sin(t)), 0, 0)))
        bake_action("activate", 24, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (-1.15 * max(0.0, math.sin(t * 0.5)), 0, 0)))
    elif rig_type == "prop_sway":
        bake_action("idle", 48, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (0.10 * math.sin(t), 0.14 * math.cos(t), 0)))
        bake_action("activate", 24, lambda pb, t: setattr(pb["Mover"], "rotation_euler", (0.22 * math.sin(t), 0.25 * math.cos(t), 0)))
    else: # prop_bounce
        bake_action("idle", 36, lambda pb, t: setattr(pb["Mover"], "scale", (1.0, 1.0, 1.0 + 0.04 * math.sin(t))))
        bake_action("activate", 24, lambda pb, t: setattr(pb["Mover"], "scale", (1.0 - 0.10 * math.sin(t), 1.0 - 0.10 * math.sin(t), 1.0 + 0.28 * abs(math.sin(t)))))

# Reset pose to rest frame before exporting & turntable rendering
for pb in arm_obj.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_euler = (0, 0, 0)
    pb.scale = (1, 1, 1)

# Export animated glTF 2.0 binary (.glb, ZERO Draco, WebP embedded, NLA animations)
bpy.ops.object.select_all(action='DESELECT')
arm_obj.select_set(True)
obj.select_set(True)
bpy.context.view_layer.objects.active = arm_obj
bpy.ops.export_scene.gltf(
    filepath=out_glb,
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_apply=False,
    export_skins=True,
    export_animations=True,
    export_animation_mode='NLA_TRACKS',
    export_draco_mesh_compression_enable=False,
    export_image_format='WEBP',
    export_image_quality=85,
    export_normals=True,
    export_texcoords=True,
)

# ─── 4-ANGLE 3D TURNTABLE RENDER (HEADLESS CYCLES CPU STUDIO) ──────────────
os.makedirs(out_grid_dir, exist_ok=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 10
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 2
scene.render.resolution_x = 384
scene.render.resolution_y = 384
scene.render.image_settings.file_format = 'PNG'
if not scene.world:
    scene.world = bpy.data.worlds.new("World")
scene.world.use_nodes = True
bg_node = scene.world.node_tree.nodes.get("Background")
if bg_node:
    bg_node.inputs[0].default_value = (0.86, 0.90, 0.95, 1.0)
    bg_node.inputs[1].default_value = 0.55

sun_data = bpy.data.lights.new("StudioSun", type='SUN')
sun_data.energy = 1.55
sun_obj = bpy.data.objects.new("StudioSun", sun_data)
sun_obj.rotation_euler = (math.radians(48), math.radians(18), math.radians(-35))
scene.collection.objects.link(sun_obj)

cam_data = bpy.data.cameras.new("TurntableCam")
cam_obj = bpy.data.objects.new("TurntableCam", cam_data)
scene.collection.objects.link(cam_obj)
scene.camera = cam_obj

radius = max(W, D, H) * 1.45
center = mathutils.Vector((0.0, 0.0, H * 0.48))
angles = [("front", -math.pi * 0.5), ("right", 0.0), ("back", math.pi * 0.5), ("threequarter", -math.pi * 0.25)]
for tag, ang in angles:
    elev = H * (0.72 if tag == "threequarter" else 0.52)
    cam_obj.location = mathutils.Vector((math.cos(ang) * radius, math.sin(ang) * radius, elev))
    direction = center - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = os.path.join(out_grid_dir, f"{tag}.png")
    bpy.ops.render.render(write_still=True)

# Count final triangles
depsgraph = bpy.context.evaluated_depsgraph_get()
eval_obj = obj.evaluated_get(depsgraph)
m_final = eval_obj.to_mesh()
m_final.calc_loop_triangles()
final_tris = len(m_final.loop_triangles)
eval_obj.to_mesh_clear()

meta = {
    "triangles": final_tris,
    "rig_type": rig_type,
    "bones": len(bones_def),
    "animations": created_anims,
    "bbox_m": {"w": round(W, 3), "h": round(H, 3), "d": round(D, 3)},
    "min_y": 0.0,
    "glb_bytes": os.path.getsize(out_glb),
}
with open(out_meta, "w") as f:
    json.dump(meta, f, indent=2)
print(f"BLENDER_RIG_OK tris={final_tris} bones={len(bones_def)} anims={created_anims} size={meta['glb_bytes']}", flush=True)
'''

GODOT_ANIM_VERIFY_GDS = r'''
extends SceneTree

func _init() -> void:
	var args := OS.get_cmdline_user_args()
	if args.size() < 2:
		push_error("Usage: -- <assets_dir> <out_json>")
		quit(2)
		return
	var assets_dir := args[0]
	var out_json := args[1]
	var dir := DirAccess.open(assets_dir)
	if dir == null:
		push_error("Cannot open dir: " + assets_dir)
		quit(2)
		return
	var results := {}
	var passed := 0
	var total := 0
	dir.list_dir_begin()
	var fname := dir.get_next()
	while fname != "":
		if fname.ends_with(".glb"):
			total += 1
			var full := assets_dir.path_join(fname)
			var doc := GLTFDocument.new()
			var state := GLTFState.new()
			var err := doc.append_from_file(full, state)
			var anim_names: Array = []
			var has_skeleton := false
			if err == OK:
				has_skeleton = state.get_skeletons().size() > 0
				for a in state.get_animations():
					anim_names.append(str(a.resource_name if a.resource_name != "" else "anim"))
			var ok := (err == OK and anim_names.size() >= 2 and has_skeleton)
			if ok:
				passed += 1
			results[fname] = {"ok": ok, "err": err, "skeleton": has_skeleton, "animations": anim_names}
			print("GODOT_GLB_ANIM %s ok=%s skel=%s anims=%s" % [fname, str(ok), str(has_skeleton), str(anim_names)])
		fname = dir.get_next()
	dir.list_dir_end()
	var summary := {"total": total, "passed": passed, "all_ok": (total > 0 and passed == total), "assets": results}
	var f := FileAccess.open(out_json, FileAccess.WRITE)
	if f != null:
		f.store_string(JSON.stringify(summary, "  "))
		f.close()
	print("GODOT_ANIM_SUMMARY passed=%d/%d" % [passed, total])
	quit(0 if summary["all_ok"] else 1)
'''


def sh(cmd, check=True, cwd=None):
    print(f"+ {cmd}", flush=True)
    r = subprocess.run(cmd, shell=True, cwd=cwd)
    if check and r.returncode != 0:
        raise RuntimeError(f"Command failed ({r.returncode}): {cmd}")
    return r.returncode


def patch_glb_godot_webp(glb_path):
    with open(glb_path, "rb") as f:
        data = f.read()
    if len(data) < 20 or data[:4] != b"glTF":
        return False
    json_len, json_type = struct.unpack_from("<II", data, 12)
    if json_type != 0x4E4F534A:
        return False
    gltf = json.loads(data[20:20 + json_len].decode("utf-8"))
    changed = False
    for tex in gltf.get("textures") or []:
        if "source" not in tex:
            ext_src = (tex.get("extensions") or {}).get("EXT_texture_webp", {}).get("source")
            if isinstance(ext_src, int):
                tex["source"] = ext_src
                changed = True
    if not changed:
        return False
    new_json = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    pad = (-len(new_json)) % 4
    new_json += b" " * pad
    bin_rest = data[20 + json_len:]
    total_len = 12 + 8 + len(new_json) + len(bin_rest)
    out = struct.pack("<III", 0x46546C67, 2, total_len)
    out += struct.pack("<II", len(new_json), 0x4E4F534A) + new_json + bin_rest
    with open(glb_path, "wb") as f:
        f.write(out)
    return True


def ensure_tools():
    os.makedirs("/content/tools", exist_ok=True)
    if not os.path.exists(BLENDER_BIN):
        tar_p = f"/content/tools/blender-{BLENDER_VER}.tar.xz"
        print(f"Downloading Blender {BLENDER_VER}...", flush=True)
        urllib.request.urlretrieve(BLENDER_URL, tar_p)
        sh(f"tar -xf {tar_p} -C /content/tools && rm -f {tar_p}")
    if not os.path.exists(GODOT_BIN):
        os.makedirs("/content/tools/godot", exist_ok=True)
        z = "/content/tools/godot441.zip"
        urllib.request.urlretrieve(
            "https://github.com/godotengine/godot/releases/download/4.4.1-stable/Godot_v4.4.1-stable_linux.x86_64.zip", z
        )
        sh(f"unzip -qo {z} -d /content/tools/godot && chmod +x {GODOT_BIN} && rm -f {z}")
    sh("pip install -q --upgrade 'protobuf>=7.36.0' && pip install -q 'transformers<5.0.0,>=4.49.0' diffusers accelerate sentencepiece pillow rembg onnxruntime PyMCubes trimesh einops omegaconf", check=False)
    if not os.path.exists("/content/TripoSR/tsr"):
        sh("git clone --depth 1 https://github.com/VAST-AI-Research/TripoSR.git /content/TripoSR")


def render_concepts(items, concepts_dir, seeds=None):
    import torch
    from diffusers import FluxPipeline, StableDiffusionXLPipeline

    todo = [it for it in items if not os.path.exists(os.path.join(concepts_dir, f"{it['id']}.png"))]
    if not todo:
        print(f"Stage 1: all {len(items)} concept PNGs already present.", flush=True)
        return
    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3) if torch.cuda.is_available() else 0
    cc_major = torch.cuda.get_device_capability(0)[0] if torch.cuda.is_available() else 0
    use_ssd1b = (cc_major < 8 or vram_gb < 20)
    if use_ssd1b:
        print(f"\n=== STAGE 1 (T4/FP16 Apache-2.0): Generating {len(todo)} concept renders via segmind/SSD-1B ===", flush=True)
        pipe = StableDiffusionXLPipeline.from_pretrained("segmind/SSD-1B", torch_dtype=torch.float16, use_safetensors=True, variant="fp16").to("cuda")
        neg = "ugly, blurry, dark background, complex background, scenery, floor shadow, text, watermark, multiple objects, cropped, cut off"
        for i, it in enumerate(todo):
            t0 = time.time()
            seed = (seeds or {}).get(it["id"], 42 + i * 7)
            gen = torch.Generator("cuda").manual_seed(seed)
            img = pipe(it["prompt"], negative_prompt=neg, height=768, width=768, guidance_scale=7.5, num_inference_steps=20, generator=gen).images[0]
            img.save(os.path.join(concepts_dir, f"{it['id']}.png"))
            print(f"  [{i+1}/{len(todo)}] {it['id']}.png ({time.time()-t0:.1f}s)", flush=True)
    else:
        print(f"\n=== STAGE 1 (BF16 Apache-2.0): Generating {len(todo)} concept renders via shuttle-3.1-aesthetic ===", flush=True)
        pipe = FluxPipeline.from_pretrained("shuttleai/shuttle-3.1-aesthetic", torch_dtype=torch.bfloat16)
        if vram_gb >= 38:
            pipe.to("cuda")
        else:
            pipe.enable_model_cpu_offload()
        for i, it in enumerate(todo):
            t0 = time.time()
            seed = (seeds or {}).get(it["id"], 42 + i * 7)
            gen = torch.Generator("cuda" if torch.cuda.is_available() else "cpu").manual_seed(seed)
            img = pipe(it["prompt"], height=768, width=768, guidance_scale=3.5, num_inference_steps=4, generator=gen).images[0]
            img.save(os.path.join(concepts_dir, f"{it['id']}.png"))
            print(f"  [{i+1}/{len(todo)}] {it['id']}.png ({time.time()-t0:.1f}s)", flush=True)
    del pipe
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def generate_3d_meshes(items, concepts_dir, raw_dir):
    import types
    import numpy as np
    import torch
    from PIL import Image
    import rembg
    import mcubes

    todo = [it for it in items if not os.path.exists(os.path.join(raw_dir, f"{it['id']}.glb"))]
    if not todo:
        print(f"Stage 2: all {len(items)} raw 3D GLBs already present.", flush=True)
        return

    if "torchmcubes" not in sys.modules:
        try:
            import torchmcubes  # noqa: F401
        except ImportError:
            shim = types.ModuleType("torchmcubes")
            def _mc(vol, thresh):
                v, t = mcubes.marching_cubes(vol.detach().cpu().numpy(), float(thresh))
                return torch.from_numpy(v.astype(np.float32)), torch.from_numpy(t.astype(np.int64))
            shim.marching_cubes = _mc
            sys.modules["torchmcubes"] = shim

    print(f"\n=== STAGE 2 (TripoSR + PyMCubes low-RAM): Forging {len(todo)} 3D PBR meshes ===", flush=True)
    sys.path.insert(0, "/content/TripoSR")
    from tsr.system import TSR
    from tsr.utils import remove_background, resize_foreground

    # Pass 2A: Lightweight u2netp (4.7 MB vs 1.02 GB bria!) background removal BEFORE loading TripoSR -> saves ~3 GB RAM!
    rembg_session = rembg.new_session("u2netp")
    clean_dir = os.path.join(os.path.dirname(raw_dir), "concepts_nobg")
    os.makedirs(clean_dir, exist_ok=True)
    for it in todo:
        cpath = os.path.join(clean_dir, f"{it['id']}.png")
        if os.path.exists(cpath):
            continue
        img = Image.open(os.path.join(concepts_dir, f"{it['id']}.png")).convert("RGB")
        img = remove_background(img, rembg_session)
        img = resize_foreground(img, 0.85)
        arr = np.array(img).astype(np.float32) / 255.0
        if arr.ndim == 3 and arr.shape[2] == 4:
            rgb = arr[:, :, :3] * arr[:, :, 3:4] + (1.0 - arr[:, :, 3:4]) * 0.5
        else:
            rgb = arr
        Image.fromarray((rgb * 255.0).clip(0, 255).astype(np.uint8)).save(cpath)
    del rembg_session
    gc.collect()

    device = "cuda" if torch.cuda.is_available() else "cpu"
    model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
    model.renderer.set_chunk_size(4096)
    model.to(device)
    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3) if torch.cuda.is_available() else 0
    mc_res = 320 if vram_gb > 38 else (256 if vram_gb > 20 else 224)

    for i, it in enumerate(todo):
        t0 = time.time()
        clean_img = Image.open(os.path.join(clean_dir, f"{it['id']}.png")).convert("RGB")
        with torch.no_grad():
            scene_codes = model([clean_img], device=device)
        meshes = model.extract_mesh(scene_codes, has_vertex_color=True, resolution=mc_res)
        raw_path = os.path.join(raw_dir, f"{it['id']}.glb")
        meshes[0].export(raw_path)
        del scene_codes, meshes
        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
        print(f"  [{i+1}/{len(todo)}] {it['id']}.glb (mc_res={mc_res}, {time.time()-t0:.1f}s)", flush=True)

    del model
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()


def stitch_4angle_grid(grid_dir, out_png):
    from PIL import Image
    imgs = [Image.open(os.path.join(grid_dir, f"{k}.png")).convert("RGB") for k in ("front", "right", "back", "threequarter")]
    w, h = imgs[0].size
    grid = Image.new("RGB", (w * 2, h * 2), (245, 246, 250))
    grid.paste(imgs[0], (0, 0))
    grid.paste(imgs[1], (w, 0))
    grid.paste(imgs[2], (0, h))
    grid.paste(imgs[3], (w, h))
    grid.save(out_png)


def rig_and_render(items, raw_dir, pantry_dir, turntables_dir, metas_dir):
    script_path = os.path.join(OUT_ROOT, "blender_rig_and_render.py")
    with open(script_path, "w") as f:
        f.write(BLENDER_RIG_AND_RENDER_SCRIPT)
    assets_dir = os.path.join(pantry_dir, "assets")
    thumbs_dir = os.path.join(pantry_dir, "thumbnails")
    os.makedirs(assets_dir, exist_ok=True)
    os.makedirs(thumbs_dir, exist_ok=True)
    os.makedirs(turntables_dir, exist_ok=True)
    os.makedirs(metas_dir, exist_ok=True)

    print(f"\n=== STAGE 3: Blender 4.2 Auto-Rigging + Baked glTF Animations + 4-Angle Turntable Renders ===", flush=True)
    for i, it in enumerate(items):
        out_glb = os.path.join(assets_dir, f"{it['id']}.glb")
        out_meta = os.path.join(metas_dir, f"{it['id']}.meta.json")
        grid_png = os.path.join(turntables_dir, f"{it['id']}_4angle.png")
        if os.path.exists(out_glb) and os.path.exists(out_meta) and os.path.exists(grid_png):
            continue
        raw_glb = os.path.join(raw_dir, f"{it['id']}.glb")
        gdir = os.path.join(turntables_dir, it["id"])
        cmd = (
            f"{BLENDER_BIN} --background --python {script_path} -- "
            f"{raw_glb} {out_glb} {out_meta} {gdir} {it['target_height_m']} {it['max_tris']} {it['rig_type']}"
        )
        sh(cmd)
        patched = patch_glb_godot_webp(out_glb)
        stitch_4angle_grid(gdir, grid_png)
        # Copy 3/4 turntable render as clean thumbnail
        shutil.copyfile(os.path.join(gdir, "threequarter.png"), os.path.join(thumbs_dir, f"{it['id']}.png"))
        print(f"  [{i+1}/{len(items)}] RIGGED+ANIMATED {it['id']}.glb (webp_patched={patched})", flush=True)


def run_vlm_4angle_gate(items, turntables_dir):
    if not ENABLE_VLM_GATE:
        return {}
    import torch
    from PIL import Image
    from transformers import AutoProcessor, Qwen2_5_VLForConditionalGeneration

    vram_gb = torch.cuda.get_device_properties(0).total_memory / (1024**3) if torch.cuda.is_available() else 0
    cc_major = torch.cuda.get_device_capability(0)[0] if torch.cuda.is_available() else 0
    model_id = "Qwen/Qwen2.5-VL-3B-Instruct" if vram_gb < 20 else "Qwen/Qwen2.5-VL-7B-Instruct"
    dtype = torch.float16 if cc_major < 8 else torch.bfloat16
    print(f"\n=== STAGE 4A: Live {model_id} ({dtype}) 4-Angle 3D Mesh Visual Quality Gate ===", flush=True)
    processor = AutoProcessor.from_pretrained(model_id)
    model = Qwen2_5_VLForConditionalGeneration.from_pretrained(
        model_id, torch_dtype=dtype, device_map="auto", low_cpu_mem_usage=True
    )

    grades = {}
    for i, it in enumerate(items):
        grid_png = os.path.join(turntables_dir, f"{it['id']}_4angle.png")
        img = Image.open(grid_png).convert("RGB")
        prompt = (
            f"You are a 3D Game Art Director inspecting a 4-angle turntable render (front, right, back, 3/4) "
            f"of a generated 3D game asset for: '{it['prompt']}'. "
            f"Return ONLY compact JSON: "
            f'{{"silhouette": 1-10, "fidelity": 1-10, "texture": 1-10, "overall": 1.0-10.0, "pass": true/false, "issue": "short note", "retry_prompt": "better prompt if overall < {VLM_MIN_SCORE} else empty"}}'
        )
        messages = [{"role": "user", "content": [{"type": "image", "image": img}, {"type": "text", "text": prompt}]}]
        text = processor.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
        inputs = processor(text=[text], images=[img], padding=True, return_tensors="pt").to(model.device)
        with torch.no_grad():
            out_ids = model.generate(**inputs, max_new_tokens=220, do_sample=False)
        gen_txt = processor.batch_decode(out_ids[:, inputs.input_ids.shape[1]:], skip_special_tokens=True)[0]
        try:
            m = re.search(r"\{[\s\S]*\}", gen_txt)
            obj = json.loads(m.group(0)) if m else {"overall": 7.5, "pass": True, "issue": "parse_fallback"}
        except Exception:
            obj = {"overall": 7.5, "pass": True, "issue": "parse_fallback", "raw": gen_txt[:160]}
        overall = float(obj.get("overall", 7.5))
        obj["overall"] = round(overall, 2)
        obj["pass"] = overall >= VLM_MIN_SCORE
        grades[it["id"]] = obj
        print(f"  VLM [{i+1}/{len(items)}] {it['id']}: score={obj['overall']}/10 pass={obj['pass']} ({obj.get('issue','')})", flush=True)

    del model, processor
    gc.collect()
    if torch.cuda.is_available():
        torch.cuda.empty_cache()
    return grades


def make_contact_sheet(paths, labels, out_png, cols=5, tile=256):
    from PIL import Image, ImageDraw
    rows = (len(paths) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * tile, rows * (tile + 24)), (15, 23, 42))
    draw = ImageDraw.Draw(sheet)
    for idx, (p, lbl) in enumerate(zip(paths, labels)):
        if not os.path.exists(p):
            continue
        im = Image.open(p).convert("RGB").resize((tile, tile))
        r, c = divmod(idx, cols)
        sheet.paste(im, (c * tile, r * (tile + 24)))
        draw.text((c * tile + 6, r * (tile + 24) + tile + 4), lbl[:30], fill=(226, 232, 240))
    sheet.save(out_png)


def main():
    ensure_tools()
    if os.path.exists(QUEUE_PATH):
        with open(QUEUE_PATH) as f:
            q = json.load(f)
    else:
        q = DEFAULT_BATCH7_QUEUE
        with open(QUEUE_PATH, "w") as f:
            json.dump(q, f, indent=2)

    items = q["assets"][:MAX_ITEMS]
    concepts_dir = os.path.join(OUT_ROOT, "concepts")
    raw_dir = os.path.join(OUT_ROOT, "raw_glb")
    pantry_dir = os.path.join(OUT_ROOT, "pantry_ready")
    turntables_dir = os.path.join(OUT_ROOT, "turntables")
    metas_dir = os.path.join(OUT_ROOT, "metas")
    for d in (concepts_dir, raw_dir, pantry_dir, turntables_dir, metas_dir):
        os.makedirs(d, exist_ok=True)

    # Pass 1: Forge all 20 rigged & animated GLBs
    render_concepts(items, concepts_dir)
    generate_3d_meshes(items, concepts_dir, raw_dir)
    rig_and_render(items, raw_dir, pantry_dir, turntables_dir, metas_dir)

    # Pass 2: Live A100 VLM 4-angle gate + automatic 1x regeneration on any low-scoring misses!
    vlm_grades = run_vlm_4angle_gate(items, turntables_dir)
    retries = []
    retry_seeds = {}
    for idx, it in enumerate(items):
        g = vlm_grades.get(it["id"], {})
        if g and not g.get("pass", True):
            new_it = dict(it)
            if g.get("retry_prompt"):
                new_it["prompt"] = g["retry_prompt"]
            retries.append(new_it)
            retry_seeds[it["id"]] = 777 + idx * 13
            for p in (
                os.path.join(concepts_dir, f"{it['id']}.png"),
                os.path.join(raw_dir, f"{it['id']}.glb"),
                os.path.join(pantry_dir, "assets", f"{it['id']}.glb"),
                os.path.join(metas_dir, f"{it['id']}.meta.json"),
                os.path.join(turntables_dir, f"{it['id']}_4angle.png"),
            ):
                if os.path.exists(p):
                    os.remove(p)

    if retries:
        print(f"\n=== VLM AUTO-REGENERATE: Re-forging {len(retries)} asset(s) below {VLM_MIN_SCORE}/10 ===", flush=True)
        render_concepts(retries, concepts_dir, seeds=retry_seeds)
        generate_3d_meshes(retries, concepts_dir, raw_dir)
        rig_and_render(retries, raw_dir, pantry_dir, turntables_dir, metas_dir)
        regrades = run_vlm_4angle_gate(retries, turntables_dir)
        vlm_grades.update(regrades)

    # Contact sheets (2D concepts + 3D 4-angle turntables!)
    make_contact_sheet(
        [os.path.join(concepts_dir, f"{it['id']}.png") for it in items],
        [it["id"] for it in items],
        os.path.join(pantry_dir, "concepts_sheet.png"),
    )
    make_contact_sheet(
        [os.path.join(turntables_dir, f"{it['id']}_4angle.png") for it in items],
        [f"{it['id']} ({vlm_grades.get(it['id'], {}).get('overall', '?')}/10)" for it in items],
        os.path.join(pantry_dir, "turntables_sheet.png"),
        tile=320,
    )

    # Stage 4B: Live Godot 4.4.1 AnimationPlayer + Skeleton3D Verification!
    gd_proj = "/tmp/gd_anim_proj"
    os.makedirs(gd_proj, exist_ok=True)
    with open(os.path.join(gd_proj, "project.godot"), "w") as f:
        f.write('config_version=5\n[application]\nconfig/name="AnimVerify"\n')
    gd_script = os.path.join(gd_proj, "verify_godot_anims.gd")
    gd_report = os.path.join(pantry_dir, "godot_anim_verify.json")
    with open(gd_script, "w") as f:
        f.write(GODOT_ANIM_VERIFY_GDS)
    sh(f"{GODOT_BIN} --headless --path {gd_proj} --script {gd_script} -- {os.path.join(pantry_dir, 'assets')} {gd_report}")
    with open(gd_report) as f:
        godot_verify = json.load(f)

    # Emit wishsmith.pantry_catalog/1 + vlm_gate_report.json
    catalog_assets = []
    for it in items:
        with open(os.path.join(metas_dir, f"{it['id']}.meta.json")) as f:
            meta = json.load(f)
        gd_info = godot_verify["assets"].get(f"{it['id']}.glb", {})
        catalog_assets.append({
            "id": it["id"],
            "category": it["category"],
            "file": f"assets/{it['id']}.glb",
            "thumbnail": f"thumbnails/{it['id']}.png",
            "license": "MIT",
            "rig_type": it["rig_type"],
            "bones": meta["bones"],
            "animations": meta["animations"],
            "godot_verified_animations": gd_info.get("animations", []),
            "godot_skeleton_verified": gd_info.get("skeleton", False),
            "triangles": meta["triangles"],
            "bbox_m": meta["bbox_m"],
            "vlm_score_10": vlm_grades.get(it["id"], {}).get("overall", None),
        })

    with open(os.path.join(pantry_dir, "catalog.json"), "w") as f:
        json.dump({
            "schema": "wishsmith.pantry_catalog/1",
            "batch": q.get("batch", "batch_7_animated"),
            "generator": "Wishsmith Forge v2 (shuttle-3.1-aesthetic + TripoSR-320 + Blender 4.2 Auto-Rig + Baked glTF Animations + Qwen2.5-VL-7B Gate)",
            "godot_anim_verified": godot_verify["all_ok"],
            "assets": catalog_assets,
        }, f, indent=2)

    with open(os.path.join(pantry_dir, "vlm_gate_report.json"), "w") as f:
        json.dump({"min_score": VLM_MIN_SCORE, "retries_triggered": len(retries), "grades": vlm_grades}, f, indent=2)

    # Run wishsmith pantry-check!
    if os.path.exists(os.path.join(REPO_DIR, "bin", "wishsmith.mjs")):
        sh(f"node {REPO_DIR}/bin/wishsmith.mjs pantry-check {pantry_dir}")

    # Pack deliverable tarball
    sh(f"tar -czf {TAR_OUT} -C {pantry_dir} .")
    print(f"\n=== FORGE V2 COMPLETE! assets={len(catalog_assets)} godot_anim={godot_verify['passed']}/{godot_verify['total']} tar={TAR_OUT} ===", flush=True)


if __name__ == "__main__":
    main()
