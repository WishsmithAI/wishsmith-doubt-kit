// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { parseUnityYamlDocs } from './unity_static_adapter.mjs';

const SKIP_DIRS = new Set(['Library', 'Temp', 'Logs', 'Obj', 'Build', '.git', 'node_modules', '.wishsmith-cache']);

function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function fixUnityProject(projectDir, apply = false) {
  const absDir = resolve(projectDir);
  const fixes = [];
  const files = walkFiles(absDir);

  for (const full of files) {
    const rel = relative(absDir, full).replace(/\\/g, '/');

    if (rel.endsWith('.unity') || rel.endsWith('.prefab')) {
      let text = readFileSync(full, 'utf8');
      let changed = false;

      // 1. Repair zero or negative m_LocalScale
      text = text.replace(
        /(m_LocalScale:\s*\{\s*x:\s*)([+-]?[\d.eE+-]+)(\s*,\s*y:\s*)([+-]?[\d.eE+-]+)(\s*,\s*z:\s*)([+-]?[\d.eE+-]+)(\s*\})/g,
        (fullMatch, p1, sx, p2, sy, p3, sz, p4) => {
          const vals = [Number(sx), Number(sy), Number(sz)];
          const hasZero = vals.some((v) => Math.abs(v) < 0.001);
          const negDet = vals[0] * vals[1] * vals[2] < -0.001;
          if (!hasZero && !negDet) return fullMatch;
          const fixed = vals.map((v) => (Math.abs(v) < 0.001 ? 1 : Math.abs(v)));
          fixes.push({ code: 'FIX-UNI-SCALE-01', file: rel, detail: `repaired m_LocalScale (${vals.join(', ')}) -> (${fixed.join(', ')})` });
          changed = true;
          return `${p1}${fixed[0]}${p2}${fixed[1]}${p3}${fixed[2]}${p4}`;
        },
      );

      // 2. Lift underground Camera Transform, repair hallucinated Camera classID (!u!15/!u!81 -> !u!20),
      //    inject missing Main Camera in YAML .unity scenes, and fix dynamic Rigidbody + non-convex MeshCollider
      if (!text.includes('%YAML') && !text.includes('--- !u!')) continue;
      const docs = parseUnityYamlDocs(text);
      const camGos = new Set();
      const dynRbGos = new Set();
      let hasPrefabCameraOrStripped = false;
      let firstGoId = null;
      for (const d of docs) {
        const gm = d.body.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
        const goId = gm ? gm[1] : null;
        if (d.classId === 1 && !firstGoId) firstGoId = d.fileId;
        if (d.classId === 20 && goId) camGos.add(goId);
        else if (d.classId === 20 && /stripped\b/.test(d.rawHeader || '')) hasPrefabCameraOrStripped = true;
        else if (d.classId === 1001 || d.typeName === 'PrefabInstance') hasPrefabCameraOrStripped = true;
        if ((d.classId === 54 || d.typeName === 'Rigidbody') && goId) {
          const km = d.body.match(/^\s*m_IsKinematic:\s*(\d+)/m);
          if (!km || Number(km[1]) === 0) dynRbGos.add(goId);
        }
      }

      const chunks = text.split(/(?=^--- !u!)/m);
      const outChunks = chunks.map((chunk) => {
        // Repair hallucinated Camera component under wrong Unity classID (e.g. --- !u!15 or !u!81)
        const badCamHdr = chunk.match(/^--- !u!(\d+) &(-?\d+)([^\n]*)\nCamera:/);
        if (badCamHdr && Number(badCamHdr[1]) !== 20) {
          let nextChunk = chunk.replace(/^--- !u!\d+/, '--- !u!20');
          if (!/m_GameObject:\s*\{fileID:/.test(nextChunk) && firstGoId) {
            nextChunk = nextChunk.replace(/^(--- !u!20[^\n]*\nCamera:\s*\n)/, `$1  m_GameObject: {fileID: ${firstGoId}}\n`);
            camGos.add(firstGoId);
          } else {
            const gm2 = nextChunk.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
            if (gm2) camGos.add(gm2[1]);
          }
          fixes.push({ code: 'FIX-UNI-CAM-01', file: rel, detail: `repaired hallucinated Camera classID !u!${badCamHdr[1]} -> !u!20` });
          changed = true;
          return nextChunk;
        }
        if (chunk.startsWith('--- !u!4 ')) {
          const gm = chunk.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
          if (gm && camGos.has(gm[1])) {
            return chunk.replace(
              /(m_LocalPosition:\s*\{\s*x:\s*[+-]?[\d.eE+-]+\s*,\s*y:\s*)([+-]?[\d.eE+-]+)(\s*,\s*z:\s*[+-]?[\d.eE+-]+\s*\})/,
              (m, a, yStr, c) => {
                if (Number(yStr) < -0.15) {
                  fixes.push({ code: 'FIX-UNI-CAM-01', file: rel, detail: `lifted underground Unity Camera y=${yStr} -> 2.5` });
                  changed = true;
                  return `${a}2.5${c}`;
                }
                return m;
              },
            );
          }
        }
        if (chunk.startsWith('--- !u!64 ')) {
          const gm = chunk.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
          if (gm && dynRbGos.has(gm[1]) && /^\s*m_Convex:\s*0\b/m.test(chunk)) {
            fixes.push({ code: 'FIX-UNI-PHYS-01', file: rel, detail: `set m_Convex: 1 on MeshCollider paired with dynamic Rigidbody (go=${gm[1]})` });
            changed = true;
            return chunk.replace(/^(\s*m_Convex:\s*)0\b/m, '$11');
          }
        }
        return chunk;
      });
      text = outChunks.join('');

      // 3. Inject a clean valid Main Camera if a YAML .unity scene has zero Camera components
      if (rel.endsWith('.unity') && camGos.size === 0 && !hasPrefabCameraOrStripped) {
        const camYaml = [
          '',
          '--- !u!1 &9900100',
          'GameObject:',
          '  m_Name: Main Camera',
          '  m_TagString: MainCamera',
          '  m_IsActive: 1',
          '  m_Component:',
          '  - component: {fileID: 9900101}',
          '  - component: {fileID: 9900102}',
          '--- !u!4 &9900101',
          'Transform:',
          '  m_GameObject: {fileID: 9900100}',
          '  m_LocalPosition: {x: 0, y: 2.5, z: -8}',
          '  m_LocalRotation: {x: 0, y: 0, z: 0, w: 1}',
          '  m_LocalScale: {x: 1, y: 1, z: 1}',
          '  m_Father: {fileID: 0}',
          '--- !u!20 &9900102',
          'Camera:',
          '  m_GameObject: {fileID: 9900100}',
          '  m_Enabled: 1',
          '  orthographic: 0',
          '  field of view: 60',
          '',
        ].join('\n');
        text = text.trimEnd() + '\n' + camYaml;
        fixes.push({ code: 'FIX-UNI-CAM-01', file: rel, detail: 'injected missing Main Camera GameObject (!u!1, !u!4 at y=2.5, !u!20 Camera)' });
        changed = true;
      }

      if (changed && apply) writeFileSync(full, text, 'utf8');
    } else if (rel.endsWith('.cs')) {
      const orig = readFileSync(full, 'utf8');
      if (/\bApplication\.LoadLevel\s*\(/.test(orig)) {
        const next = orig.replace(/\bApplication\.LoadLevel\s*\(/g, 'UnityEngine.SceneManagement.SceneManager.LoadScene(');
        fixes.push({ code: 'FIX-UNI-CS-01', file: rel, detail: 'upgraded Application.LoadLevel() -> SceneManager.LoadScene()' });
        if (apply) writeFileSync(full, next, 'utf8');
      }
    }
  }

  return fixes;
}
