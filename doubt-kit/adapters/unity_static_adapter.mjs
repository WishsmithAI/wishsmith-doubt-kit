import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { runAssetHygieneChecks } from './asset_hygiene.mjs';

const SKIP_DIRS = new Set(['Library', 'Temp', 'Logs', 'Obj', 'Build', '.git', 'node_modules', '.wishsmith-cache']);
const BUILTIN_UNITY_GUID_RE = /^0000000000000000[ef]000000000000000$/i;

function walkUnityFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) walkUnityFiles(full, out);
    else out.push(full);
  }
  return out;
}

function parseYamlVec3(str) {
  const m = String(str || '').match(/\{\s*x:\s*([+-]?[\d.eE+-]+)\s*,\s*y:\s*([+-]?[\d.eE+-]+)\s*,\s*z:\s*([+-]?[\d.eE+-]+)\s*\}/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function parseUnityYamlDocs(text) {
  const docs = [];
  const parts = text.split(/^--- !u!/m);
  for (let i = 1; i < parts.length; i++) {
    const chunk = parts[i];
    const firstNl = chunk.indexOf('\n');
    const hdr = firstNl === -1 ? chunk : chunk.slice(0, firstNl);
    const body = firstNl === -1 ? '' : chunk.slice(firstNl + 1);
    const hm = hdr.trim().match(/^(\d+)\s+&(-?\d+)/);
    if (!hm) continue;
    const classId = Number(hm[1]);
    const fileId = hm[2];
    const typeMatch = body.match(/^([A-Za-z0-9_]+):/m);
    const typeName = typeMatch ? typeMatch[1] : `Class_${classId}`;
    docs.push({ classId, fileId, typeName, body });
  }
  return docs;
}

/**
 * 100% offline Unity static YAML (.unity / .prefab), .meta GUID graph, and C# script verifier.
 * Requires zero Unity Editor binary or login.
 */
export function runUnityStaticChecks(projectDir) {
  const absDir = resolve(projectDir);
  const findings = [];
  const add = (severity, code, file, detail, autoFixable = false) => {
    findings.push({ severity, code, file, detail, autoFixable });
  };

  const allFiles = walkUnityFiles(absDir);
  const metaGuids = new Map();
  let sceneFiles = [];
  let prefabFiles = [];
  let csFiles = [];
  let isKidSafe = existsSync(join(absDir, 'wishsmith_kid_safe.flag'));

  for (const full of allFiles) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    if (rel.endsWith('.meta')) {
      const txt = readFileSync(full, 'utf8');
      const gm = txt.match(/^\s*guid:\s*([0-9a-fA-F]{32})\b/m);
      if (gm) metaGuids.set(gm[1].toLowerCase(), rel.replace(/\.meta$/, ''));
    } else if (rel.endsWith('.unity')) {
      sceneFiles.push({ full, rel });
    } else if (rel.endsWith('.prefab')) {
      prefabFiles.push({ full, rel });
    } else if (rel.endsWith('.cs')) {
      csFiles.push({ full, rel });
    } else if (rel === 'ProjectSettings/ProjectSettings.asset' || rel === 'ProjectSettings/ProjectVersion.txt') {
      const txt = readFileSync(full, 'utf8');
      if (/wishsmith[_-]kid[_-]safe/i.test(txt)) isKidSafe = true;
    }
  }

  if (sceneFiles.length === 0 && prefabFiles.length === 0 && !existsSync(join(absDir, 'ProjectSettings', 'ProjectVersion.txt'))) {
    add('error', 'FC-PROJ-01', 'ProjectSettings', 'not a recognizable Unity project (no .unity scenes or ProjectVersion.txt)');
    return { ok: false, findings, stats: { engine: 'unity_static', filesChecked: allFiles.length } };
  }

  // Audit .unity scenes and .prefab files
  for (const { full, rel } of [...sceneFiles, ...prefabFiles]) {
    const isScene = rel.endsWith('.unity');
    const txt = readFileSync(full, 'utf8');
    const docs = parseUnityYamlDocs(txt);

    const goNames = new Map(); // goFileId -> name
    const goTransforms = new Map(); // goFileId -> { pos, scale }
    const goHasMesh = new Set();
    const goHasCamera = new Set();
    const goDynamicRigidbodies = new Set();
    const goNonConvexMeshCols = new Set();

    for (const d of docs) {
      const goMatch = d.body.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
      const goId = goMatch ? goMatch[1] : null;

      if (d.classId === 1 || d.typeName === 'GameObject') {
        const nm = d.body.match(/^\s*m_Name:\s*(.+)$/m);
        goNames.set(d.fileId, nm ? nm[1].trim() : `GameObject_${d.fileId}`);
      } else if (d.classId === 4 || d.typeName === 'Transform') {
        const posM = d.body.match(/m_LocalPosition:\s*(\{[^}]+\})/);
        const scM = d.body.match(/m_LocalScale:\s*(\{[^}]+\})/);
        const pos = posM ? parseYamlVec3(posM[1]) : [0, 0, 0];
        const scale = scM ? parseYamlVec3(scM[1]) : [1, 1, 1];
        if (goId) goTransforms.set(goId, { pos: pos || [0, 0, 0], scale: scale || [1, 1, 1], fileId: d.fileId });

        if (scale) {
          if (scale.some((v) => Math.abs(v) < 0.001)) {
            add('error', 'FC-UNI-SCALE-01', rel, `Transform &${d.fileId} has zero scale (${scale.join(', ')})`, true);
          } else if (scale[0] * scale[1] * scale[2] < -0.001) {
            add('error', 'FC-UNI-SCALE-01', rel, `Transform &${d.fileId} has negative scale determinant (${scale.join(', ')}) flipping normals`, true);
          }
        }
      } else if (d.classId === 20 || d.typeName === 'Camera') {
        if (goId) goHasCamera.add(goId);
      } else if (d.classId === 23 || d.typeName === 'MeshRenderer') {
        if (goId) goHasMesh.add(goId);
      } else if (d.classId === 54 || d.typeName === 'Rigidbody') {
        const kinM = d.body.match(/^\s*m_IsKinematic:\s*(\d+)/m);
        const isKinematic = kinM ? Number(kinM[1]) === 1 : false;
        if (goId && !isKinematic) goDynamicRigidbodies.add(goId);
      } else if (d.classId === 64 || d.typeName === 'MeshCollider') {
        const convM = d.body.match(/^\s*m_Convex:\s*(\d+)/m);
        const isConvex = convM ? Number(convM[1]) === 1 : false;
        if (goId && !isConvex) goNonConvexMeshCols.add(goId);
      } else if (d.classId === 65 || d.typeName === 'BoxCollider') {
        const szM = d.body.match(/m_Size:\s*(\{[^}]+\})/);
        const sz = szM ? parseYamlVec3(szM[1]) : null;
        if (sz && sz.some((v) => v <= 0)) {
          add('error', 'FC-UNI-PHYS-01', rel, `BoxCollider &${d.fileId} has non-positive m_Size (${sz.join(', ')})`, false);
        }
      } else if (d.classId === 114 || d.typeName === 'MonoBehaviour') {
        const scM = d.body.match(/m_Script:\s*\{[^}]*guid:\s*([0-9a-fA-F]{32})/);
        if (scM) {
          const guid = scM[1].toLowerCase();
          if (!BUILTIN_UNITY_GUID_RE.test(guid) && !metaGuids.has(guid)) {
            const gName = (goId && goNames.get(goId)) || d.fileId;
            add('error', 'FC-UNI-GUID-01', rel, `MonoBehaviour on '${gName}' references missing script guid=${guid} (Missing Mono Script)`, false);
          }
        }
      }
    }

    // Dynamic Rigidbody + non-convex MeshCollider check (runtime PhysX error in Unity)
    for (const goId of goDynamicRigidbodies) {
      if (goNonConvexMeshCols.has(goId)) {
        const gName = goNames.get(goId) || goId;
        add('error', 'FC-UNI-PHYS-01', rel, `GameObject '${gName}' has dynamic Rigidbody paired with non-convex MeshCollider (m_Convex: 0)`, true);
      }
    }

    // Scene-level camera & grounding audits
    if (isScene) {
      if (goHasCamera.size === 0) {
        add('error', 'FC-UNI-CAM-01', rel, 'Unity scene contains no Camera component', false);
      } else {
        for (const camGoId of goHasCamera) {
          const tf = goTransforms.get(camGoId);
          if (tf && tf.pos[1] < -0.15) {
            const gName = goNames.get(camGoId) || 'Camera';
            add('error', 'FC-UNI-CAM-01', rel, `Camera '${gName}' is below ground plane (y=${tf.pos[1].toFixed(2)})`, true);
          }
        }
      }

      for (const meshGoId of goHasMesh) {
        const gName = goNames.get(meshGoId) || '';
        if (/(ground|floor|plane|terrain|sky|cloud|sun|light|ceiling|roof|wall|allowfloat)/i.test(gName)) continue;
        const tf = goTransforms.get(meshGoId);
        if (tf && tf.pos[1] > 2.0) {
          add('error', 'FC-UNI-FLOAT-01', rel, `MeshRenderer GameObject '${gName}' floats high above ground (y=${tf.pos[1].toFixed(2)})`, false);
        }
      }
    }
  }

  // Audit Unity C# scripts
  for (const { full, rel } of csFiles) {
    const txt = readFileSync(full, 'utf8');
    const lines = txt.split(/\r?\n/);
    lines.forEach((line, idx) => {
      const ln = idx + 1;
      const trimmed = line.trim();
      if (trimmed.startsWith('//')) return;
      if (/\bApplication\.LoadLevel\s*\(/.test(line)) {
        add('error', 'FC-UNI-CS-01', `${rel}:${ln}`, 'removed legacy Unity API Application.LoadLevel() (use SceneManager.LoadScene)', true);
      }
      if (/\brigidbody\.velocity\b/.test(line) || /\bgameObject\.active\s*=/.test(line) || /\bParticleEmitter\b/.test(line) || /\bGUIText\b/.test(line)) {
        add('error', 'FC-UNI-CS-01', `${rel}:${ln}`, `removed legacy Unity C# API in '${trimmed}'`, false);
      }
      if (/\bProcess\.Start\s*\(/.test(line)) {
        add('error', 'FC-GD-02', `${rel}:${ln}`, 'disallowed System.Diagnostics.Process.Start shell execution in generated C# script', false);
      }
      if (isKidSafe && /(google-analytics|googletagmanager|mixpanel|segment\.io|UnityAnalytics)/i.test(line)) {
        add('error', 'FC-PRIV-01', `${rel}:${ln}`, 'analytics/telemetry disallowed in zero-tracking kids Unity project', false);
      }
    });
  }

  // Universal PNG/WAV asset hygiene checks
  const hygiene = runAssetHygieneChecks(absDir, { engine: 'unity_static', maxTexDim: 4096 });
  for (const hf of hygiene.findings) findings.push(hf);

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: {
      engine: 'unity_static',
      filesChecked: allFiles.length,
      scenes: sceneFiles.length,
      prefabs: prefabFiles.length,
      scripts: csFiles.length,
      metaGuidsIndexed: metaGuids.size,
      pngsChecked: hygiene.stats.pngsChecked,
      wavsChecked: hygiene.stats.wavsChecked,
    },
  };
}
