// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { runAssetHygieneChecks } from './asset_hygiene.mjs';
import { runV21ProjectChecks } from '../float-check/checks/v21_guards.mjs';

const SKIP_DIRS = new Set(['Library', 'Temp', 'Logs', 'Obj', 'Build', '.git', 'node_modules', '.wishsmith-cache']);
const BUILTIN_UNITY_GUID_RE = /^0000000000000000[ef]000000000000000$/i;

// Deterministic GUIDs from official Unity Package Manager packages (com.unity.ugui,
// com.unity.textmeshpro, com.unity.cinemachine, com.unity.inputsystem,
// com.unity.render-pipelines.universal, com.unity.postprocessing).
// These live inside gitignored Library/PackageCache/ and are absent from Assets/*.meta.
const OFFICIAL_UNITY_PACKAGE_GUIDS = new Set([
  // com.unity.ugui & EventSystem
  '76c392e42b5098c458856cdf6ecaaaa1', // EventSystem
  '4f231c4fb786f3946a6b90b886c48677', // StandaloneInputModule
  '01614664b831546d2ae94a42149d80ac', // InputSystemUIInputModule
  'dc42784cf147c0c48a680349fa168899', // GraphicRaycaster
  '0cd44c1031e13a943bb63640046fad76', // CanvasScaler
  'fe87c0e1cc204ed48ad3b37840f39efc', // Image
  '1344c3c82d62a2a41a3576d8abb8e3ea', // RawImage
  '4e29b1a8efbd4b44bb3f3716e73f07ff', // Button
  '5f7201a12d95ffc409449d95f23cf332', // Text (legacy UI)
  '67db9e8f0e2ae9c40bc1e2b64352a6b4', // Slider
  '9085046f02f69544eb97fd06b6048fe2', // Toggle
  '2fafe2cfe61f6974895a912c3755e8f1', // ToggleGroup
  '1aa08ab6e0800fa44ae55d278d1423e3', // ScrollRect
  '2a4db7a114972834c8e4117be1d82ba3', // Scrollbar
  '31a19414c41e5ae4aae2af33fee712f6', // Mask (com.unity.ugui)
  '31a19414c41e5ae4aae2af33fee725f6', // Mask (variant)
  '3312d7739989d2b4e91e6319e9a96d76', // RectMask2D
  'f5f67c52d1564df4a8936ccd202a3bd8', // UnityEngine.UI.dll (Unity 5/2017 built-in UGUI)
  'f70555f144d8491a825f0804e09c671c', // UnityEngine.UI.dll (Unity 2018-2019 built-in UGUI)
  '6a160d838ff8b4b4693ac20007e008c7', // PixelPerfectCamera (com.unity.2d.pixel-perfect)
  '8b9a305e18de0c04dbd257a21cd47087', // PostProcessLayer/Volume (com.unity.postprocessing v2)
  '59f8146938fff824cb5fd77236b75775', // VerticalLayoutGroup
  '30649d3a9faa99c48a7b1166b86bf2a0', // HorizontalLayoutGroup
  '8a8695521f0d02e499659fee002a26c2', // GridLayoutGroup
  '3245ec927659c4140ac4f8d17403cc18', // ContentSizeFitter
  '306cc8c2b49d7114eaa3623786fc2126', // LayoutElement
  '86710e43de46f6f4bac7c8e50813a599', // AspectRatioFitter
  'cfabb0440166ab443bba8876756fdfa9', // Shadow
  'e19747de3f5aca642ab2be37e372fb86', // Outline
  'd0b148fe25e99eb48b9724523833bab1', // EventTrigger
  'd199490a83bb2b844b9695cbf13b01ef', // InputField
  '0d0b652f32a2cc243917e4028fa0f046', // Dropdown
  // com.unity.textmeshpro
  'f4688fdb7df04437aeb418b961361dc5', // TextMeshProUGUI
  '9541d86e2fd84c1d9990edf0852d74ab', // TextMeshPro
  '2da0c512f12947e489f739169773d7ca', // TMP_InputField
  '7b743370ac3e4ec2a1668f5455a8ef8a', // TMP_Dropdown
  '058cba836c1846c3aa1c5fd2e28aea77', // TMP_SubMeshUI
  // com.unity.inputsystem
  '62899f850307741f2a39c98a8b639597', // PlayerInput
  '621567455fd1c4ceb811cc8a00b6a1a5', // PlayerInputManager
  'e9d677f16810157499e5c08bcb11288c', // OnScreenButton
  'd60a9992acaf67f4795c3b631e35108e', // OnScreenStick
  // com.unity.render-pipelines.universal (URP)
  'a79441f348de89743a2939f4d699eac1', // UniversalAdditionalCameraData
  '474bcb49853aa07438625e644c072ee6', // UniversalAdditionalLightData
  '073797afb82c5a1438f328866b10b3f0', // Light2D
  '172515602e62fb746b5d573b38a5fe58', // Volume
  '0777d029ed3dffa4692f417d4aba19ca', // DecalProjector
  '7db70e0ea77f5ac47a8f4565a9406397', // ShadowCaster2D
  // com.unity.cinemachine
  '72ece51f2901e7445ab60da3685d6b5f', // CinemachineBrain
  '45e653bab7fb20e499bda25e1b646fea', // CinemachineVirtualCamera
  'f453f694addf4275988fac205bc91968', // CinemachineConfiner2D
  'a2fba25a5cd15594e8f050a11e386c80', // CinemachineConfiner
  'ac0b09e7857660247b1477e93731de29', // CinemachinePipeline
  '6ad980451443d70438faac0bc6c235a0', // CinemachineFramingTransposer
  'f4044717213e31446939f7bd49c896ea', // CinemachineComposer
  '68bb026fafb42b14791938953eaace77', // CinemachineBasicMultiChannelPerlin
  'fa7155796051b734daa718462081dc5f', // CinemachineTransposer
  '1e8b78ac948f05a46a6d8339a503172b', // CinemachineHardLookAt
  '3c9beda531928fc40968802117a5d256', // CinemachinePOV
  '319d2fe34a804e245819465c9505ea59', // CinemachineFreeLook
  '8b9a305a19de0c840857af1ce55cc6d6', // PostProcessVolume
  '948f4100a11a5c24981795d21301da5c', // PostProcessLayer
  // com.unity.probuilder
  '8233d90336aea43098adf6dbabd606a2', // ProBuilderMesh
  'bb977b126bc1b4f15813dcf9da9bb600', // PolyShape
  'f029699e028a46348b0a1f73b78440e0', // ProBuilderShape
]);

function isBinaryUnityAsset(text) {
  return !text.includes('%YAML') && !text.includes('--- !u!');
}

function walkUnityFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    // Unity ignores hidden directories and folders ending with '~' (e.g. DotNet~, Samples~, Documentation~)
    if (SKIP_DIRS.has(e.name) || (e.isDirectory() && e.name.endsWith('~'))) continue;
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
    docs.push({ classId, fileId, typeName, body, rawHeader: hdr.trim() });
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

  // Pre-scan .prefab files (including nested prefabs!) to know which prefab GUIDs contain a Camera component
  const prefabMetaGuidByRel = new Map();
  for (const [g, assetRel] of metaGuids.entries()) {
    if (assetRel.endsWith('.prefab')) prefabMetaGuidByRel.set(assetRel, g);
  }
  const cameraPrefabGuids = new Set();
  const prefabDeps = new Map(); // prefabGuid -> Set<childPrefabGuid>
  for (const { full, rel } of prefabFiles) {
    const txt = readFileSync(full, 'utf8');
    if (isBinaryUnityAsset(txt)) continue;
    const g = prefabMetaGuidByRel.get(rel);
    if (!g) continue;
    if (/^--- !u!20\b/m.test(txt) || /^Camera:/m.test(txt)) {
      cameraPrefabGuids.add(g);
    }
    const deps = new Set();
    for (const m of txt.matchAll(/(?:m_SourcePrefab|m_ParentPrefab):\s*\{[^}]*guid:\s*([0-9a-fA-F]{32})/g)) {
      deps.add(m[1].toLowerCase());
    }
    if (deps.size > 0) prefabDeps.set(g, deps);
  }
  // Transitive closure for nested prefabs containing a camera prefab
  let propagated = true;
  while (propagated) {
    propagated = false;
    for (const [g, deps] of prefabDeps.entries()) {
      if (cameraPrefabGuids.has(g)) continue;
      for (const dep of deps) {
        if (cameraPrefabGuids.has(dep)) {
          cameraPrefabGuids.add(g);
          propagated = true;
          break;
        }
      }
    }
  }

  let binaryAssetsSkipped = 0;

  // Audit .unity scenes and .prefab files
  for (const { full, rel } of [...sceneFiles, ...prefabFiles]) {
    if (/(?:^|\/)TextMesh\s*Pro\/Examples/i.test(rel)) continue;
    const isScene = rel.endsWith('.unity');
    const txt = readFileSync(full, 'utf8');
    if (isBinaryUnityAsset(txt)) {
      binaryAssetsSkipped++;
      continue;
    }
    const docs = parseUnityYamlDocs(txt);

    const goNames = new Map(); // goFileId -> name
    const goTransforms = new Map(); // goFileId -> { pos, scale, fileId }
    const goHasMesh = new Set();
    const goHasSprite = new Set();
    const goHas3D = new Set();
    const goHasCamera = new Set();
    const goOrthoCamera = new Set();
    const goDynamicRigidbodies = new Set();
    const goNonConvexMeshCols = new Set();
    let hasCameraPrefabInstance = false;
    let hasStrippedCamera = false;
    let hasTerrain = false;

    // Pass 1: collect GameObject types, transforms, and components
    for (const d of docs) {
      const goMatch = d.body.match(/m_GameObject:\s*\{fileID:\s*(-?\d+)\}/);
      const goId = goMatch ? goMatch[1] : null;

      if (d.classId === 1 || d.typeName === 'GameObject') {
        const nm = d.body.match(/^\s*m_Name:\s*(.+)$/m);
        goNames.set(d.fileId, nm ? nm[1].trim() : `GameObject_${d.fileId}`);
      } else if (d.classId === 4 || d.typeName === 'Transform') {
        const posM = d.body.match(/m_LocalPosition:\s*(\{[^}]+\})/);
        const scM = d.body.match(/m_LocalScale:\s*(\{[^}]+\})/);
        const fatherM = d.body.match(/m_Father:\s*\{fileID:\s*(-?\d+)\}/);
        const hasParent = Boolean(fatherM && fatherM[1] !== '0');
        const pos = posM ? parseYamlVec3(posM[1]) : [0, 0, 0];
        const scale = scM ? parseYamlVec3(scM[1]) : [1, 1, 1];
        if (goId) goTransforms.set(goId, { pos: pos || [0, 0, 0], scale: scale || [1, 1, 1], fileId: d.fileId, hasParent });
      } else if (d.classId === 20 || d.typeName === 'Camera') {
        if (d.typeName === 'Camera' && d.classId !== 20) {
          add('error', 'FC-UNI-CAM-01', rel, `Camera &${d.fileId} uses invalid Unity classID !u!${d.classId} (must be --- !u!20 with m_GameObject: {fileID: ...})`, false);
        } else if (goId) {
          goHasCamera.add(goId);
          const orthoM = d.body.match(/^\s*orthographic:\s*(\d+)/m);
          if (orthoM && Number(orthoM[1]) === 1) goOrthoCamera.add(goId);
        } else if (/stripped\b/.test(d.rawHeader || '')) {
          hasStrippedCamera = true;
        } else {
          add('error', 'FC-UNI-CAM-01', rel, `Camera &${d.fileId} is missing m_GameObject: {fileID: ...} binding to a GameObject`, false);
        }
      } else if (d.classId === 23 || d.typeName === 'MeshRenderer') {
        if (goId) {
          goHasMesh.add(goId);
          goHas3D.add(goId);
        }
      } else if (d.classId === 212 || d.typeName === 'SpriteRenderer') {
        if (goId) goHasSprite.add(goId);
      } else if (d.classId === 218 || d.typeName === 'Terrain') {
        hasTerrain = true;
      } else if (d.classId === 54 || d.typeName === 'Rigidbody') {
        const kinM = d.body.match(/^\s*m_IsKinematic:\s*(\d+)/m);
        const isKinematic = kinM ? Number(kinM[1]) === 1 : false;
        if (goId && !isKinematic) goDynamicRigidbodies.add(goId);
        if (goId) goHas3D.add(goId);
      } else if (d.classId === 64 || d.typeName === 'MeshCollider') {
        const convM = d.body.match(/^\s*m_Convex:\s*(\d+)/m);
        const isConvex = convM ? Number(convM[1]) === 1 : false;
        if (goId && !isConvex) goNonConvexMeshCols.add(goId);
        if (goId) goHas3D.add(goId);
      } else if (d.classId === 65 || d.typeName === 'BoxCollider') {
        if (goId) goHas3D.add(goId);
        const szM = d.body.match(/m_Size:\s*(\{[^}]+\})/);
        const sz = szM ? parseYamlVec3(szM[1]) : null;
        if (sz && sz.some((v) => v <= 0)) {
          add('error', 'FC-UNI-PHYS-01', rel, `BoxCollider &${d.fileId} has non-positive m_Size (${sz.join(', ')})`, false);
        }
      } else if (d.classId === 135 || d.classId === 136) {
        if (goId) goHas3D.add(goId);
      } else if (d.classId === 1001 || d.typeName === 'PrefabInstance' || d.typeName === 'Prefab') {
        const srcM = d.body.match(/m_SourcePrefab:\s*\{[^}]*guid:\s*([0-9a-fA-F]{32})/) || d.body.match(/m_ParentPrefab:\s*\{[^}]*guid:\s*([0-9a-fA-F]{32})/);
        if (srcM && cameraPrefabGuids.has(srcM[1].toLowerCase())) {
          hasCameraPrefabInstance = true;
        }
      } else if (d.classId === 114 || d.typeName === 'MonoBehaviour') {
        const scM = d.body.match(/m_Script:\s*\{[^}]*guid:\s*([0-9a-fA-F]{32})/);
        if (scM) {
          const guid = scM[1].toLowerCase();
          if (!BUILTIN_UNITY_GUID_RE.test(guid) && !OFFICIAL_UNITY_PACKAGE_GUIDS.has(guid) && !metaGuids.has(guid)) {
            const gName = (goId && goNames.get(goId)) || d.fileId;
            add('error', 'FC-UNI-GUID-01', rel, `MonoBehaviour on '${gName}' references missing script guid=${guid} (Missing Mono Script)`, false);
          }
        }
      }
    }

    // Pass 2: Scale checks with 2D Sprite / 3D Mesh awareness
    // (In Unity 2D, flipping a SpriteRenderer with scale.x = -1 or setting Z scale = 0 on 2D objects is standard!)
    for (const [goId, tf] of goTransforms.entries()) {
      const scale = tf.scale;
      const is2DSprite = goHasSprite.has(goId) && !goHas3D.has(goId);
      const is3DObj = goHas3D.has(goId);
      const zeroXY = Math.abs(scale[0]) < 0.001 || Math.abs(scale[1]) < 0.001;
      const zeroZ = Math.abs(scale[2]) < 0.001;
      if (zeroXY || (is3DObj && zeroZ)) {
        add('error', 'FC-UNI-SCALE-01', rel, `Transform &${tf.fileId} has zero scale (${scale.join(', ')})`, true);
      } else if (!is2DSprite && scale[0] * scale[1] * scale[2] < -0.001) {
        add('error', 'FC-UNI-SCALE-01', rel, `Transform &${tf.fileId} has negative scale determinant (${scale.join(', ')}) flipping normals`, true);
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
      const hasAnyCamera = goHasCamera.size > 0 || hasCameraPrefabInstance || hasStrippedCamera;
      if (!hasAnyCamera) {
        add('error', 'FC-UNI-CAM-01', rel, 'Unity scene contains no Camera component', false);
      } else {
        for (const camGoId of goHasCamera) {
          // 2D orthographic cameras legitimately track negative vertical level coordinates
          if (goOrthoCamera.has(camGoId)) continue;
          const tf = goTransforms.get(camGoId);
          if (tf && tf.pos[1] < -0.15) {
            const gName = goNames.get(camGoId) || 'Camera';
            add('error', 'FC-UNI-CAM-01', rel, `Camera '${gName}' is below ground plane (y=${tf.pos[1].toFixed(2)})`, true);
          }
        }
      }

      const hasGroundSurface =
        hasTerrain || [...goNames.values()].some((nm) => /(ground|floor|plane|terrain)/i.test(nm));
      if (hasGroundSurface) {
        for (const meshGoId of goHasMesh) {
          if (goDynamicRigidbodies.has(meshGoId)) continue;
          const gName = goNames.get(meshGoId) || '';
          if (/(ground|floor|plane|terrain|sky|cloud|sun|light|ceiling|roof|wall|bridge|door|pipe|ramp|stairs|platform|allowfloat)/i.test(gName)) continue;
          const tf = goTransforms.get(meshGoId);
          if (tf && !tf.hasParent && tf.pos[1] > 2.0) {
            add('error', 'FC-UNI-FLOAT-01', rel, `MeshRenderer GameObject '${gName}' floats high above ground (y=${tf.pos[1].toFixed(2)})`, false);
          }
        }
      }
    }
  }

  // Audit Unity C# scripts
  for (const { full, rel } of csFiles) {
    const isEditorOnlyScript = /(?:^|\/)(?:Packages\/com\.unity\.[^/]+\/|Editor\/)/i.test(rel);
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
      if (!isEditorOnlyScript && /\bProcess\.Start\s*\(/.test(line)) {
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

  // v2.1 Clean-Room, Spatial & Publishing Safety Guards (voxel_survival blueprints, YouTube/Metastream safety, dist/ devleaks)
  const v21 = runV21ProjectChecks(absDir);
  for (const vf of v21.findings) findings.push(vf);

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: {
      engine: 'unity_static',
      filesChecked: allFiles.length,
      scenes: sceneFiles.length,
      prefabs: prefabFiles.length,
      binaryAssetsSkipped,
      scripts: csFiles.length,
      metaGuidsIndexed: metaGuids.size,
      pngsChecked: hygiene.stats.pngsChecked,
      wavsChecked: hygiene.stats.wavsChecked,
    },
  };
}
