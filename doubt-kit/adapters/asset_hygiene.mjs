// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { inspectGlbFile } from '../float-check/checks/pantry_check.mjs';

const SKIP_DIRS = new Set(['.git', '.godot', '.wishsmith-cache', 'node_modules', 'Library', 'Temp', 'Obj', 'Logs', 'dist', 'build', 'build-web']);
const PNG_SIG = '89504e470d0a1a0a';
const MAX_WAV_BYTES = 5 * 1024 * 1024; // 5 MB uncompressed WAV ceiling

function isGitLfsPointer(buf) {
  if (!buf || buf.length < 30 || buf.length > 512) return false;
  return buf.subarray(0, 44).toString('utf8').startsWith('version https://git-lfs.github.com/spec/v1');
}

function walkAssets(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name) || (e.isDirectory() && e.name.endsWith('~'))) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkAssets(full, out);
    else out.push(full);
  }
  return out;
}

/**
 * Pure-Node zero-dependency header check for PNG textures (FC-TEX-01) and WAV audio (FC-AUDIO-01).
 */
export function runAssetHygieneChecks(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const maxTexDim = opts.maxTexDim || 4096;
  const maxTexPixels = opts.maxTexPixels || (opts.engine === 'web_game' ? 2048 * 2048 : 4096 * 4096);
  const findings = [];
  let pngsChecked = 0;
  let wavsChecked = 0;
  let glbsChecked = 0;
  let lfsPointersSkipped = 0;

  for (const full of walkAssets(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    const lower = rel.toLowerCase();

    if (lower.endsWith('.png')) {
      pngsChecked++;
      let buf;
      try {
        buf = readFileSync(full);
      } catch (err) {
        findings.push({ severity: 'error', code: 'FC-TEX-01', file: rel, detail: `unreadable PNG file: ${err.message}`, autoFixable: false });
        continue;
      }
      if (isGitLfsPointer(buf)) {
        lfsPointersSkipped++;
        continue;
      }
      if (buf.length < 24 || buf.subarray(0, 8).toString('hex') !== PNG_SIG || buf.subarray(12, 16).toString('ascii') !== 'IHDR') {
        findings.push({
          severity: 'error',
          code: 'FC-TEX-01',
          file: rel,
          detail: `corrupt or invalid PNG header (${buf.length} bytes)`,
          autoFixable: false,
        });
        continue;
      }
      const w = buf.readUInt32BE(16);
      const h = buf.readUInt32BE(20);
      const isLowMpSpriteStrip = w * h <= maxTexPixels && (w / h >= 4 || h / w >= 4) && w <= 16384 && h <= 16384;
      if (w === 0 || h === 0) {
        findings.push({ severity: 'error', code: 'FC-TEX-01', file: rel, detail: `zero-dimension PNG (${w}x${h})`, autoFixable: false });
      } else if (!isLowMpSpriteStrip && (w > maxTexDim || h > maxTexDim || w * h > maxTexPixels)) {
        findings.push({
          severity: 'error',
          code: 'FC-TEX-01',
          file: rel,
          detail: `oversized PNG texture ${w}x${h} (${(w * h / 1e6).toFixed(2)} MP) exceeds ${(maxTexPixels / 1e6).toFixed(1)} MP / ${maxTexDim}px budget (risk of WebGL/VRAM OOM)`,
          autoFixable: false,
        });
      }
      continue;
    }

    if (lower.endsWith('.wav')) {
      wavsChecked++;
      let st;
      let buf;
      try {
        st = statSync(full);
        buf = readFileSync(full);
      } catch (err) {
        findings.push({ severity: 'error', code: 'FC-AUDIO-01', file: rel, detail: `unreadable WAV file: ${err.message}`, autoFixable: false });
        continue;
      }
      if (isGitLfsPointer(buf)) {
        lfsPointersSkipped++;
        continue;
      }
      const riff = buf.length >= 12 ? buf.subarray(0, 4).toString('ascii') : '';
      const wave = buf.length >= 12 ? buf.subarray(8, 12).toString('ascii') : '';
      if (buf.length < 44 || riff !== 'RIFF' || wave !== 'WAVE') {
        findings.push({
          severity: 'error',
          code: 'FC-AUDIO-01',
          file: rel,
          detail: `corrupt or invalid RIFF/WAVE header (${buf.length} bytes)`,
          autoFixable: false,
        });
      } else if (st.size > MAX_WAV_BYTES) {
        findings.push({
          severity: 'error',
          code: 'FC-AUDIO-01',
          file: rel,
          detail: `oversized uncompressed WAV (${(st.size / (1024 * 1024)).toFixed(2)} MB > 5 MB limit); convert to .ogg or .mp3`,
          autoFixable: false,
        });
      }
      continue;
    }

    if (lower.endsWith('.glb') && opts.engine === 'godot4') {
      glbsChecked++;
      let buf;
      try {
        buf = readFileSync(full);
      } catch {
        continue;
      }
      if (isGitLfsPointer(buf)) {
        lfsPointersSkipped++;
        continue;
      }
      const info = inspectGlbFile(full);
      if (info.ok && info.godotWebpCompatIssues?.length > 0) {
        findings.push({
          severity: 'error',
          code: 'FC-GLB-WEBP-01',
          file: rel,
          detail: `GLB has Godot 4.4 GLTFDocument EXT_texture_webp incompatibility (${info.godotWebpCompatIssues.join(', ')}); auto-fixable via FIX-GLB-01`,
          autoFixable: true,
        });
      }
      if (info.ok && info.godotOmiColliderIssues?.length > 0) {
        findings.push({
          severity: 'error',
          code: 'FC-GLB-OMI-01',
          file: rel,
          detail: `GLB has OMI_physics_body without collider.shape (${info.godotOmiColliderIssues.join(', ')}); Godot 4.4/4.7 requires collider={shape:0} for CollisionShape3D (auto-fixable via FIX-GLB-02)`,
          autoFixable: true,
        });
      }
      if (info.ok && info.godotJpegIccIssues?.length > 0) {
        findings.push({
          severity: 'error',
          code: 'FC-GLB-JPEG-01',
          file: rel,
          detail: `GLB embeds image/jpeg texture (${info.godotJpegIccIssues.join(', ')}); Godot 4.7.2 drops GLB JPEGs with ICC sequence=0 (godot#126124) — transcode to image/webp or image/png`,
          autoFixable: false,
        });
      }
    }
  }

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: { pngsChecked, wavsChecked, glbsChecked, lfsPointersSkipped, maxTexDim },
  };
}
