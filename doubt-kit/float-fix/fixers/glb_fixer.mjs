import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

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
    const patched = patchGlbBufferForGodotWebp(buf);
    if (!patched) continue;
    if (apply) {
      writeFileSync(full, patched.buffer);
    }
    fixes.push({
      code: 'FIX-GLB-01',
      file: rel,
      detail: `patched GLB for Godot 4.4 GLTFDocument EXT_texture_webp compatibility (${patched.detail})`,
    });
  }
  return fixes;
}
