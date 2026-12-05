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

      // 2. Lift underground Camera Transform and fix dynamic Rigidbody + non-convex MeshCollider
      const docs = parseUnityYamlDocs(text);
      const camGos = new Set();
      const dynRbGos = new Set();
      for (const d of docs) {
        const gm = d.body.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
        const goId = gm ? gm[1] : null;
        if ((d.classId === 20 || d.typeName === 'Camera') && goId) camGos.add(goId);
        if ((d.classId === 54 || d.typeName === 'Rigidbody') && goId) {
          const km = d.body.match(/^\s*m_IsKinematic:\s*(\d+)/m);
          if (!km || Number(km[1]) === 0) dynRbGos.add(goId);
        }
      }

      const chunks = text.split(/(?=^--- !u!)/m);
      const outChunks = chunks.map((chunk) => {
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
