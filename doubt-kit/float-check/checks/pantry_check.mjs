// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const MAX_PANTRY_TRIS = 2500;

/**
 * Pure Node zero-dependency binary glTF 2.0 (.glb) inspector.
 * Parses the JSON chunk to measure exact triangle count and vertex POSITION Y-min/Y-max bounds.
 */
export function inspectGlbFile(filePath) {
  const buf = readFileSync(filePath);
  if (buf.length < 20) {
    return { ok: false, error: 'file too small for valid GLB header' };
  }
  const magic = buf.subarray(0, 4).toString('ascii');
  if (magic !== 'glTF') {
    return { ok: false, error: `invalid GLB magic '${magic}' (expected 'glTF')` };
  }
  const version = buf.readUInt32LE(4);
  if (version !== 2) {
    return { ok: false, error: `unsupported glTF version ${version} (expected 2)` };
  }
  const chunkLen = buf.readUInt32LE(12);
  const chunkType = buf.subarray(16, 20).toString('ascii');
  if (chunkType !== 'JSON' || 20 + chunkLen > buf.length) {
    return { ok: false, error: 'missing or truncated GLB JSON chunk' };
  }

  let gltf;
  try {
    gltf = JSON.parse(buf.subarray(20, 20 + chunkLen).toString('utf8'));
  } catch (err) {
    return { ok: false, error: `invalid GLB JSON chunk: ${err.message}` };
  }

  const accessors = Array.isArray(gltf.accessors) ? gltf.accessors : [];
  const meshes = Array.isArray(gltf.meshes) ? gltf.meshes : [];
  let triangles = 0;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const mesh of meshes) {
    for (const prim of mesh.primitives || []) {
      const mode = prim.mode === undefined ? 4 : prim.mode; // 4 = TRIANGLES
      if (prim.indices !== undefined && accessors[prim.indices]) {
        const cnt = Number(accessors[prim.indices].count || 0);
        if (mode === 4) triangles += Math.floor(cnt / 3);
        else if (mode === 5 || mode === 6) triangles += Math.max(0, cnt - 2);
      } else if (prim.attributes?.POSITION !== undefined && accessors[prim.attributes.POSITION]) {
        const cnt = Number(accessors[prim.attributes.POSITION].count || 0);
        if (mode === 4) triangles += Math.floor(cnt / 3);
      }
      if (prim.attributes?.POSITION !== undefined && accessors[prim.attributes.POSITION]) {
        const posAcc = accessors[prim.attributes.POSITION];
        if (Array.isArray(posAcc.min) && typeof posAcc.min[1] === 'number') {
          minY = Math.min(minY, posAcc.min[1]);
        }
        if (Array.isArray(posAcc.max) && typeof posAcc.max[1] === 'number') {
          maxY = Math.max(maxY, posAcc.max[1]);
        }
      }
    }
  }

  // Locate BIN chunk (chunk 1) if present so embedded bufferView magic headers can be checked for JPEG SOI (0xFF 0xD8 0xFF)
  const binChunkStart = 20 + chunkLen + 8;
  const hasBinChunk = binChunkStart <= buf.length && buf.subarray(20 + chunkLen + 4, 20 + chunkLen + 8).toString('ascii') === 'BIN\0';
  const bufferViews = Array.isArray(gltf.bufferViews) ? gltf.bufferViews : [];

  const externalImages = [];
  const godotJpegIccIssues = [];
  const imagesArr = Array.isArray(gltf.images) ? gltf.images : [];
  for (let idx = 0; idx < imagesArr.length; idx++) {
    const img = imagesArr[idx];
    if (typeof img?.uri === 'string' && !img.uri.startsWith('data:')) {
      externalImages.push(img.uri);
    }
    const mime = String(img?.mimeType || '').toLowerCase();
    const uri = String(img?.uri || '').toLowerCase();
    let isJpeg = mime === 'image/jpeg' || mime === 'image/jpg' || /\.jpe?g(?:\?|$)/.test(uri) || uri.startsWith('data:image/jpeg');
    if (!isJpeg && hasBinChunk && Number.isInteger(img?.bufferView) && bufferViews[img.bufferView]) {
      const bv = bufferViews[img.bufferView];
      const off = binChunkStart + Number(bv.byteOffset || 0);
      if (off + 3 <= buf.length && buf[off] === 0xff && buf[off + 1] === 0xd8 && buf[off + 2] === 0xff) {
        isJpeg = true;
      }
    }
    if (isJpeg) {
      godotJpegIccIssues.push(`image[${idx}]:embedded_jpeg_godot_126124`);
    }
  }

  const extensionsRequired = Array.isArray(gltf.extensionsRequired) ? gltf.extensionsRequired : [];
  const extensionsUsed = Array.isArray(gltf.extensionsUsed) ? gltf.extensionsUsed : [];
  const unsupportedGodotExtensions = extensionsRequired.filter(
    (e) => e === 'KHR_draco_mesh_compression' || e === 'KHR_mesh_quantization',
  );
  const godotWebpCompatIssues = [];
  const hasImages = Array.isArray(gltf.images) && gltf.images.length > 0;
  if (Array.isArray(gltf.textures) && gltf.textures.length > 0) {
    if (!hasImages) {
      godotWebpCompatIssues.push('orphan_textures_without_images');
    } else if (gltf.textures.some((t) => t && t.source === undefined && t.extensions?.EXT_texture_webp?.source !== undefined)) {
      godotWebpCompatIssues.push('ext_texture_webp_missing_source');
    }
  }

  const godotOmiColliderIssues = [];
  if (Array.isArray(gltf.nodes)) {
    for (let i = 0; i < gltf.nodes.length; i++) {
      const omiBody = gltf.nodes[i]?.extensions?.OMI_physics_body;
      if (omiBody && omiBody.collider?.shape === undefined && omiBody.trigger?.shape === undefined) {
        godotOmiColliderIssues.push(`node[${i}]:omi_physics_body_missing_collider_shape`);
      }
    }
  }

  return {
    ok: true,
    bytes: buf.length,
    meshes: meshes.length,
    triangles,
    minY: Number.isFinite(minY) ? Number(minY.toFixed(4)) : 0,
    maxY: Number.isFinite(maxY) ? Number(maxY.toFixed(4)) : 0,
    externalImages,
    extensionsRequired,
    extensionsUsed,
    unsupportedGodotExtensions,
    godotWebpCompatIssues,
    godotOmiColliderIssues,
    godotJpegIccIssues,
  };
}

/**
 * Validates an asset pantry directory containing index.json + models/*.glb.
 * Enforces strict CC0-1.0 SPDX license, valid GLB v2 binary, <= MAX_PANTRY_TRIS, and bottom-pivot bounds.
 */
export function runPantryAudit(pantryDir, opts = {}) {
  const absDir = resolve(pantryDir);
  const maxTris = opts.maxTris || MAX_PANTRY_TRIS;
  const findings = [];
  const indexPath = existsSync(join(absDir, 'index.json'))
    ? join(absDir, 'index.json')
    : join(absDir, 'catalog.json');
  const manifestName = existsSync(join(absDir, 'index.json')) ? 'index.json' : 'catalog.json';

  if (!existsSync(indexPath)) {
    return {
      ok: false,
      findings: [{ severity: 'error', code: 'FC-ASSET-01', file: 'index.json', detail: 'missing pantry index.json or catalog.json' }],
      stats: { assetsChecked: 0 },
    };
  }

  let manifest;
  try {
    manifest = JSON.parse(readFileSync(indexPath, 'utf8'));
  } catch (err) {
    return {
      ok: false,
      findings: [{ severity: 'error', code: 'FC-ASSET-01', file: manifestName, detail: `invalid ${manifestName}: ${err.message}` }],
      stats: { assetsChecked: 0 },
    };
  }

  const assets = Array.isArray(manifest.assets) ? manifest.assets : [];
  const allowedLicenses = new Set(['CC0-1.0', 'MIT']);
  let totalTris = 0;

  for (const item of assets) {
    const id = String(item.id || '(unnamed)');
    const relPath = String(item.file || item.glb || '');
    const spdx = String(item.license || '');

    if (!allowedLicenses.has(spdx)) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: relPath || manifestName,
        detail: `asset '${id}' license '${spdx}' is not an allowed permissive license (CC0-1.0 or MIT)`,
      });
    }

    const fullFile = join(absDir, relPath);
    if (!relPath || !existsSync(fullFile)) {
      findings.push({
        severity: 'error',
        code: 'FC-RES-01',
        file: relPath || 'index.json',
        detail: `asset '${id}' file missing: ${relPath}`,
      });
      continue;
    }

    const info = inspectGlbFile(fullFile);
    if (!info.ok) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: relPath,
        detail: `asset '${id}' invalid GLB: ${info.error}`,
      });
      continue;
    }

    totalTris += info.triangles;
    if (info.triangles > maxTris) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: relPath,
        detail: `asset '${id}' has ${info.triangles} triangles (exceeds WebGL2 budget ${maxTris})`,
      });
    }

    if (info.externalImages && info.externalImages.length > 0) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: relPath,
        detail: `asset '${id}' references unembedded external image URI(s): ${info.externalImages.join(', ')}`,
      });
    }

    if (info.unsupportedGodotExtensions && info.unsupportedGodotExtensions.length > 0) {
      findings.push({
        severity: 'error',
        code: 'FC-ASSET-01',
        file: relPath,
        detail: `asset '${id}' requires glTF extension(s) unsupported by Godot 4.4: ${info.unsupportedGodotExtensions.join(', ')} (use uncompressed mesh + WebP textures instead of Draco/quantization)`,
      });
    }

    if (info.godotWebpCompatIssues && info.godotWebpCompatIssues.length > 0) {
      findings.push({
        severity: 'error',
        code: 'FC-GLB-WEBP-01',
        file: relPath,
        detail: `asset '${id}' has Godot 4.4 GLTFDocument EXT_texture_webp incompatibility (${info.godotWebpCompatIssues.join(', ')}); copy extensions.EXT_texture_webp.source to textures[].source or strip orphan textures[] (auto-fixable via wishsmith heal / FIX-GLB-01)`,
        autoFixable: true,
      });
    }

    if (info.godotOmiColliderIssues && info.godotOmiColliderIssues.length > 0) {
      findings.push({
        severity: 'error',
        code: 'FC-GLB-OMI-01',
        file: relPath,
        detail: `asset '${id}' has OMI_physics_body without collider.shape (${info.godotOmiColliderIssues.join(', ')}); Godot 4.4/4.7 GLTFDocument skips CollisionShape3D generation unless OMI_physics_body.collider={shape:0} is set (auto-fixable via FIX-GLB-02)`,
        autoFixable: true,
      });
    }

    const declaredPivotOffset = typeof item.pivot_y_offset === 'number' ? item.pivot_y_offset : 0;
    const effectiveBottomY = info.minY + declaredPivotOffset;
    if (!item.allow_float && Math.abs(effectiveBottomY) > 0.15) {
      findings.push({
        severity: 'error',
        code: 'FC-FLOAT-01',
        file: relPath,
        detail: `asset '${id}' off-pivot bottom minY=${info.minY} (with pivot_y_offset=${declaredPivotOffset} -> ${effectiveBottomY.toFixed(3)})`,
      });
    }
  }

  return {
    ok: findings.length === 0,
    findings,
    stats: {
      assetsChecked: assets.length,
      totalTriangles: totalTris,
      maxTrisBudget: maxTris,
    },
  };
}
