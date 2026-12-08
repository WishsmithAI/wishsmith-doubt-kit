// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set(['.git', '.godot', '.wishsmith-cache', 'node_modules', 'dist', 'build', 'build-web']);

function walkGlbs(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkGlbs(full, out);
    else if (e.isFile() && e.name.toLowerCase().endsWith('.glb')) out.push(full);
  }
  return out;
}

/**
 * FIX-GLB-01: Patches Blender 4.2+/5.2+ EXT_texture_webp quirks that cause
 * Godot 4.4.1 GLTFDocument ERR_PARSE_ERROR:
 *   1. Orphan textures[] with missing images[] -> strips textures & texture refs.
 *   2. textures[i].extensions.EXT_texture_webp.source without textures[i].source -> copies source.
 * Preserves 4-byte glTF 2.0 binary JSON chunk alignment.
 */
export function patchGlbBufferForGodotWebp(buf) {
  if (!buf || buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) return null;
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > buf.length) return null;

  let gltf;
  try {
    gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  } catch {
    return null;
  }
  const rest = buf.subarray(20 + jsonLen);
  const reasons = [];
  const hasImages = Array.isArray(gltf.images) && gltf.images.length > 0;

  if (Array.isArray(gltf.textures) && gltf.textures.length > 0) {
    if (!hasImages) {
      delete gltf.textures;
      if (Array.isArray(gltf.materials)) {
        for (const m of gltf.materials) {
          if (m?.pbrMetallicRoughness) {
            delete m.pbrMetallicRoughness.baseColorTexture;
            delete m.pbrMetallicRoughness.metallicRoughnessTexture;
          }
          if (m) {
            delete m.normalTexture;
            delete m.occlusionTexture;
            delete m.emissiveTexture;
          }
        }
      }
      if (Array.isArray(gltf.extensionsUsed)) {
        gltf.extensionsUsed = gltf.extensionsUsed.filter((e) => e !== 'EXT_texture_webp');
        if (!gltf.extensionsUsed.length) delete gltf.extensionsUsed;
      }
      if (Array.isArray(gltf.extensionsRequired)) {
        gltf.extensionsRequired = gltf.extensionsRequired.filter((e) => e !== 'EXT_texture_webp');
        if (!gltf.extensionsRequired.length) delete gltf.extensionsRequired;
      }
      reasons.push('stripped orphan textures[] with missing images[]');
    } else {
      let copied = 0;
      for (const tex of gltf.textures) {
        if (tex && tex.source === undefined && tex.extensions?.EXT_texture_webp?.source !== undefined) {
          tex.source = tex.extensions.EXT_texture_webp.source;
          copied++;
        }
      }
      if (copied > 0) {
        reasons.push(`copied EXT_texture_webp.source -> textures[].source (${copied} texture${copied === 1 ? '' : 's'})`);
      }
    }
  }

  if (reasons.length === 0) return null;

  let jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const pad = (4 - (jsonBytes.length % 4)) % 4;
  if (pad) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(pad, 0x20)]);

  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0); // glTF
  header.writeUInt32LE(2, 4); // version 2
  header.writeUInt32LE(20 + jsonBytes.length + rest.length, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16); // JSON
  return { buffer: Buffer.concat([header, jsonBytes, rest]), detail: reasons.join('; ') };
}

/**
 * FIX-GLB-02: Repairs OMI_physics_body nodes missing `collider: { shape: 0 }` so Godot 4.4/4.7
 * GLTFDocument generates BoxShape3D CollisionShape3D children instead of empty StaticBody3D nodes.
 */
export function patchGlbBufferForOmiCollider(buf) {
  if (!buf || buf.length < 20 || buf.readUInt32LE(0) !== 0x46546c67) return null;
  const jsonLen = buf.readUInt32LE(12);
  const jsonType = buf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > buf.length) return null;

  let gltf;
  try {
    gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  } catch {
    return null;
  }
  const rest = buf.subarray(20 + jsonLen);
  if (!Array.isArray(gltf.nodes)) return null;

  let patchedNodes = 0;
  for (const node of gltf.nodes) {
    const omiBody = node?.extensions?.OMI_physics_body;
    if (omiBody && omiBody.collider?.shape === undefined && omiBody.trigger?.shape === undefined) {
      omiBody.collider = { shape: 0 };
      patchedNodes++;
    }
  }
  if (patchedNodes === 0) return null;

  const aabb = computeGltfAabb(gltf);
  gltf.extensions = gltf.extensions || {};
  if (!Array.isArray(gltf.extensions.OMI_physics_shape?.shapes) || gltf.extensions.OMI_physics_shape.shapes.length === 0) {
    gltf.extensions.OMI_physics_shape = {
      shapes: [{ type: 'box', box: { size: aabb.size } }],
    };
  }
  const used = new Set(Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed : []);
  used.add('OMI_physics_shape');
  used.add('OMI_physics_body');
  gltf.extensionsUsed = [...used];

  let jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const pad = (4 - (jsonBytes.length % 4)) % 4;
  if (pad) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(pad, 0x20)]);

  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonBytes.length + rest.length, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return {
    buffer: Buffer.concat([header, jsonBytes, rest]),
    detail: `set OMI_physics_body.collider={shape:0} on ${patchedNodes} node${patchedNodes === 1 ? '' : 's'} with box shape [${aabb.size.join(', ')}]`,
  };
}

export function fixGlbsInProject(projectDir, apply = false) {
  const absDir = resolve(projectDir);
  const fixes = [];
  for (const full of walkGlbs(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    let buf;
    try {
      buf = readFileSync(full);
    } catch {
      continue;
    }
    let curBuf = buf;
    let dirty = false;
    const patchedWebp = patchGlbBufferForGodotWebp(curBuf);
    if (patchedWebp) {
      curBuf = patchedWebp.buffer;
      dirty = true;
      fixes.push({
        code: 'FIX-GLB-01',
        file: rel,
        detail: `patched GLB for Godot 4.4 GLTFDocument EXT_texture_webp compatibility (${patchedWebp.detail})`,
      });
    }
    const patchedOmi = patchGlbBufferForOmiCollider(curBuf);
    if (patchedOmi) {
      curBuf = patchedOmi.buffer;
      dirty = true;
      fixes.push({
        code: 'FIX-GLB-02',
        file: rel,
        detail: `patched GLB for Godot 4.4/4.7 OMI_physics_body collider auto-generation (${patchedOmi.detail})`,
      });
    }
    if (dirty && apply) {
      writeFileSync(full, curBuf);
    }
  }
  return fixes;
}

function computeGltfAabb(gltf) {
  let minX = Infinity; let minY = Infinity; let minZ = Infinity;
  let maxX = -Infinity; let maxY = -Infinity; let maxZ = -Infinity;
  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  for (const mesh of Array.isArray(gltf.meshes) ? gltf.meshes : []) {
    for (const prim of Array.isArray(mesh.primitives) ? mesh.primitives : []) {
      const posIdx = prim?.attributes?.POSITION;
      const acc = posIdx !== undefined ? accessors[posIdx] : null;
      if (acc && Array.isArray(acc.min) && Array.isArray(acc.max) && acc.min.length >= 3 && acc.max.length >= 3) {
        minX = Math.min(minX, acc.min[0]); minY = Math.min(minY, acc.min[1]); minZ = Math.min(minZ, acc.min[2]);
        maxX = Math.max(maxX, acc.max[0]); maxY = Math.max(maxY, acc.max[1]); maxZ = Math.max(maxZ, acc.max[2]);
      }
    }
  }
  if (!Number.isFinite(minX)) {
    return { min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5], size: [1, 1, 1] };
  }
  const r3 = (v) => Number(v.toFixed(4));
  return {
    min: [r3(minX), r3(minY), r3(minZ)],
    max: [r3(maxX), r3(maxY), r3(maxZ)],
    size: [r3(Math.max(0.05, maxX - minX)), r3(Math.max(0.05, maxY - minY)), r3(Math.max(0.05, maxZ - minZ))],
  };
}

/**
 * SMART-GLB-01: Dual-stamps glTF 2.0 binary with:
 *   - KHR_physics_rigid_bodies + KHR_implicit_shapes (Godot 4.5–4.7.2 native)
 *   - OMI_physics_body + OMI_physics_shape (Godot 4.4.1 & legacy OMI/Three.js loaders)
 *   - asset.extras.wishsmith (aabb_m, sockets, animations, rigged, juice, provenance)
 *   - Automatic EXT_texture_webp tex.source repair (FIX-GLB-01)
 * 100% pure-Node MIT JSON chunk rewrite (zero GPL Blender exporter dependencies).
 */
export function stampSmartGlbBuffer(buf, opts = {}) {
  const webpPatched = patchGlbBufferForGodotWebp(buf);
  const srcBuf = webpPatched ? webpPatched.buffer : buf;
  if (!srcBuf || srcBuf.length < 20 || srcBuf.readUInt32LE(0) !== 0x46546c67) return null;
  const jsonLen = srcBuf.readUInt32LE(12);
  const jsonType = srcBuf.readUInt32LE(16);
  if (jsonType !== 0x4e4f534a || 20 + jsonLen > srcBuf.length) return null;

  const gltf = JSON.parse(srcBuf.subarray(20, 20 + jsonLen).toString('utf8'));
  const rest = srcBuf.subarray(20 + jsonLen);
  const aabb = computeGltfAabb(gltf);
  const [sx, sy, sz] = aabb.size;
  const bodyType = opts.bodyType || 'static';
  const category = opts.category || 'prop';
  const spdx = opts.spdx || 'MIT';

  // Ensure extensionsUsed contains dual physics extensions (non-required so all engines load safely)
  const used = new Set(Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed : []);
  used.add('KHR_implicit_shapes');
  used.add('KHR_physics_rigid_bodies');
  used.add('OMI_physics_shape');
  used.add('OMI_physics_body');
  gltf.extensionsUsed = [...used];

  gltf.extensions = gltf.extensions || {};
  gltf.extensions.KHR_implicit_shapes = {
    shapes: [{ type: 'box', box: { size: [sx, sy, sz] } }],
  };
  gltf.extensions.OMI_physics_shape = {
    shapes: [{ type: 'box', box: { size: [sx, sy, sz] } }],
  };

  // Attach collider & rigid-body metadata onto scene root node(s)
  if (Array.isArray(gltf.nodes) && gltf.nodes.length > 0) {
    const rootNode = gltf.nodes[0];
    rootNode.extensions = rootNode.extensions || {};
    rootNode.extensions.KHR_physics_rigid_bodies = {
      collider: { geometry: { shape: 0 } },
      ...(bodyType === 'dynamic' ? { motion: { isKinematic: false, mass: Number(opts.mass || 1.0) } } : {}),
    };
    rootNode.extensions.OMI_physics_body = {
      type: bodyType,
      collider: { shape: 0 },
      ...(bodyType === 'dynamic' ? { mass: Number(opts.mass || 1.0) } : {}),
    };
    rootNode.extensions.OMI_physics_shape = { shape: 0 };
  }

  const animNames = Array.isArray(gltf.animations) ? gltf.animations.map((a, i) => a.name || `clip_${i}`) : [];
  const rigged = Array.isArray(gltf.skins) && gltf.skins.length > 0;
  const cx = Number(((aabb.min[0] + aabb.max[0]) / 2).toFixed(4));
  const cz = Number(((aabb.min[2] + aabb.max[2]) / 2).toFixed(4));

  gltf.asset = gltf.asset || { version: '2.0' };
  gltf.asset.extras = gltf.asset.extras || {};
  gltf.asset.extras.wishsmith = {
    schema: 'wishsmith.smart_glb/1',
    aabb_m: aabb.size,
    category,
    rigged,
    animations: animNames,
    sockets: {
      floor: [cx, aabb.min[1], cz],
      top: [cx, aabb.max[1], cz],
      front: [cx, Number((aabb.min[1] + sy * 0.5).toFixed(4)), aabb.min[2]],
      back: [cx, Number((aabb.min[1] + sy * 0.5).toFixed(4)), aabb.max[2]],
    },
    sfx_profile: opts.sfxProfile || (category === 'animal' ? 'cute_chirp' : 'wood_tap'),
    juice: {
      hop_height: category === 'animal' || category === 'character' ? 0.25 : 0.12,
      squash: 0.14,
      wobble_freq: 6.5,
    },
    provenance: {
      spdx,
      generator: opts.generator || gltf.asset.generator || 'wishsmith-smart-glb',
      verified_by: 'wishsmith-doubt-kit/glb_fixer.mjs',
      dual_physics: ['KHR_physics_rigid_bodies', 'OMI_physics_body'],
    },
  };

  let jsonBytes = Buffer.from(JSON.stringify(gltf), 'utf8');
  const pad = (4 - (jsonBytes.length % 4)) % 4;
  if (pad) jsonBytes = Buffer.concat([jsonBytes, Buffer.alloc(pad, 0x20)]);

  const header = Buffer.alloc(20);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + jsonBytes.length + rest.length, 8);
  header.writeUInt32LE(jsonBytes.length, 12);
  header.writeUInt32LE(0x4e4f534a, 16);
  return {
    buffer: Buffer.concat([header, jsonBytes, rest]),
    meta: gltf.asset.extras.wishsmith,
    webpPatched: Boolean(webpPatched),
  };
}

function runSmartGlbSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'ws-smart-glb-'));
  try {
    const gltf = {
      asset: { version: '2.0', generator: 'selftest' },
      scene: 0,
      scenes: [{ nodes: [0] }],
      nodes: [{ name: 'Koala', mesh: 0 }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
      accessors: [{ componentType: 5126, count: 3, type: 'VEC3', min: [-0.4, 0, -0.3], max: [0.4, 0.9, 0.3] }],
    };
    let jb = Buffer.from(JSON.stringify(gltf), 'utf8');
    const pad = (4 - (jb.length % 4)) % 4;
    if (pad) jb = Buffer.concat([jb, Buffer.alloc(pad, 0x20)]);
    const hdr = Buffer.alloc(20);
    hdr.writeUInt32LE(0x46546c67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(20 + jb.length, 8); hdr.writeUInt32LE(jb.length, 12); hdr.writeUInt32LE(0x4e4f534a, 16);
    const stamped = stampSmartGlbBuffer(Buffer.concat([hdr, jb]), { category: 'animal', spdx: 'MIT', bodyType: 'static' });
    const parsed = JSON.parse(stamped.buffer.subarray(20, 20 + stamped.buffer.readUInt32LE(12)).toString('utf8'));
    const ok =
      parsed.extensionsUsed.includes('KHR_physics_rigid_bodies') &&
      parsed.extensionsUsed.includes('OMI_physics_body') &&
      parsed.nodes[0].extensions.OMI_physics_body.collider?.shape === 0 &&
      parsed.extensions.KHR_implicit_shapes.shapes[0].box.size[1] === 0.9 &&
      parsed.asset.extras.wishsmith.sockets.top[1] === 0.9 &&
      parsed.asset.extras.wishsmith.provenance.spdx === 'MIT';
    console.log(`SMART_GLB_SELFTEST ok=${ok} extensions=${parsed.extensionsUsed.length} top_y=${parsed.asset.extras.wishsmith.sockets.top[1]}`);
    process.exit(ok ? 0 : 1);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) runSmartGlbSelfTest();
  const target = args.find((a) => !a.startsWith('-'));
  if (!target) {
    console.error('Usage: wishsmith smart-glb <file.glb|dir> [--category prop|animal|character] [--body static|dynamic] [--spdx MIT|CC0-1.0] [--apply] [--self-test]');
    process.exit(2);
  }
  const getArg = (flag, def) => {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : def;
  };
  const apply = args.includes('--apply');
  const opts = { category: getArg('--category', 'prop'), bodyType: getArg('--body', 'static'), spdx: getArg('--spdx', 'MIT') };
  const abs = resolve(target);
  const files = abs.toLowerCase().endsWith('.glb') ? [abs] : walkGlbs(abs);
  let stampedCount = 0;
  for (const f of files) {
    const out = stampSmartGlbBuffer(readFileSync(f), opts);
    if (!out) continue;
    if (apply) writeFileSync(f, out.buffer);
    stampedCount++;
  }
  console.log(`SMART_GLB ok files=${stampedCount} apply=${apply} dual_physics=KHR+OMI category=${opts.category}`);
}
