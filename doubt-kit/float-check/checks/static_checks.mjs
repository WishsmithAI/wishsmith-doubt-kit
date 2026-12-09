// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { runAssetHygieneChecks } from '../../adapters/asset_hygiene.mjs';
import {
  checkHud960x540NonOverlap,
  isValidGodot47SceneHeader,
  runGodot47Gates,
} from '../../gatekeeper/godot47_and_three187_gates.mjs';
import {
  VOXEL_GRID_M,
  autofixTscnFormatText,
  checkIndieDevLeak,
  checkIndieDevLeakText,
  checkTscnFormat,
  checkVoxel750mm,
  checkYoutubeSafety,
  fixTscnFormat,
  fixVoxelBlueprintsInProject,
  isPublishingConfigCandidate,
  isSnapped750mm,
  isVoxelStructuralEntity,
  isVoxelSurvivalObject,
  normalizeGodotResPath,
  runV21ProjectChecks,
  snap750mm,
} from './v21_guards.mjs';

export {
  VOXEL_GRID_M,
  autofixTscnFormatText,
  checkIndieDevLeak,
  checkIndieDevLeakText,
  checkTscnFormat,
  checkVoxel750mm,
  checkYoutubeSafety,
  fixTscnFormat,
  fixVoxelBlueprintsInProject,
  isPublishingConfigCandidate,
  isSnapped750mm,
  isVoxelStructuralEntity,
  isVoxelSurvivalObject,
  normalizeGodotResPath,
  runV21ProjectChecks,
  snap750mm,
  checkHud960x540NonOverlap,
  isValidGodot47SceneHeader,
  runGodot47Gates,
};

export function walkFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name.startsWith('.godot') ||
      entry.name === '.wishsmith-cache' ||
      entry.name === 'node_modules' ||
      entry.name === '.git' ||
      entry.name === '.vscode' ||
      entry.name === '.github' ||
      entry.name === '.idea'
    ) {
      continue;
    }
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

export function parseVec2(str) {
  const m = String(str || '').match(/Vector2\(\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*\)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2])];
}

export function parseVec3(str) {
  const m = String(str || '').match(/Vector3\(\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*\)/);
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function parseTransform3D(str) {
  const m = String(str || '').match(/Transform3D\(([^)]+)\)/);
  if (!m) return null;
  const nums = m[1].split(',').map((s) => Number(s.trim()));
  if (nums.length !== 12 || nums.some((n) => !Number.isFinite(n))) return null;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz, ox, oy, oz] = nums;
  const sx = Math.hypot(xx, yx, zx);
  const sy = Math.hypot(xy, yy, zy);
  const sz = Math.hypot(xz, yz, zz);
  const det =
    xx * (yy * zz - yz * zy) -
    xy * (yx * zz - yz * zx) +
    xz * (yx * zy - yy * zx);
  return { scale: [sx, sy, sz], origin: [ox, oy, oz], det };
}

export function parseTscn(text) {
  const sections = [];
  let cur = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      const inner = line.slice(1, -1);
      const attrs = {};
      const firstSpace = inner.indexOf(' ');
      const kind = firstSpace === -1 ? inner : inner.slice(0, firstSpace);
      const rest = firstSpace === -1 ? '' : inner.slice(firstSpace + 1);
      const attrRe = /([A-Za-z0-9_]+)=("[^"]*"|[^\s]+)/g;
      let match;
      while ((match = attrRe.exec(rest)) !== null) {
        let val = match[2];
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        attrs[match[1]] = val;
      }
      cur = { kind, attrs, props: {} };
      sections.push(cur);
    } else if (cur && line.includes('=')) {
      const eq = line.indexOf('=');
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      cur.props[k] = v;
    }
  }
  return sections;
}

function estimateMeshDims(sub) {
  if (!sub) return { size: [1, 1, 1], halfH: 0.5 };
  const t = sub.attrs.type;
  if (t === 'PlaneMesh') {
    const p2 = parseVec2(sub.props.size) || [2, 2];
    return { size: [p2[0], 0, p2[1]], halfH: 0.0 };
  }
  if (t === 'BoxMesh') {
    const sz = parseVec3(sub.props.size) || [1, 1, 1];
    return { size: sz, halfH: sz[1] * 0.5 };
  }
  if (t === 'BoxShape3D') {
    const sz = parseVec3(sub.props.size) || [1, 1, 1];
    return { size: sz, halfH: sz[1] * 0.5 };
  }
  if (t === 'CylinderMesh' || t === 'CapsuleMesh') {
    const h = sub.props.height !== undefined ? Number(sub.props.height) : 2.0;
    const r =
      sub.props.bottom_radius !== undefined
        ? Number(sub.props.bottom_radius)
        : sub.props.radius !== undefined
          ? Number(sub.props.radius)
          : 0.5;
    const vh = Number.isFinite(h) ? h : 2.0;
    const vr = Number.isFinite(r) ? r : 0.5;
    return { size: [vr * 2, vh, vr * 2], halfH: vh * 0.5 };
  }
  if (t === 'SphereMesh') {
    const r = sub.props.radius !== undefined ? Number(sub.props.radius) : 0.5;
    const vr = Number.isFinite(r) ? r : 0.5;
    return { size: [vr * 2, vr * 2, vr * 2], halfH: vr };
  }
  return { size: [1, 1, 1], halfH: 0.5 };
}

function resolveNodePath(nodeAttrs, rootName) {
  const name = nodeAttrs.name;
  const parent = nodeAttrs.parent;
  if (parent === undefined) return '.';
  if (parent === '.') return name;
  return `${parent}/${name}`;
}

export function parseProjectInputActions(projText) {
  const actions = new Set();
  let inInput = false;
  for (const rawLine of String(projText || '').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('[')) {
      inInput = line === '[input]';
      continue;
    }
    if (!inInput || !line || line.startsWith(';')) continue;
    const m = line.match(/^([A-Za-z0-9_.-]+)\s*=/);
    if (m) actions.add(m[1]);
  }
  return actions;
}

function editDistance(a, b) {
  const m = a.length; const n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

const INPUT_ALIAS_MAP = {
  move_backward: 'move_back',
  move_backwards: 'move_back',
  move_fwd: 'move_forward',
  move_lt: 'move_left',
  move_rt: 'move_right',
  p1_backward: 'p1_back',
  p2_backward: 'p2_back',
};

export function resolveClosestInputAction(name, definedActions) {
  if (!definedActions || definedActions.size === 0) return null;
  if (INPUT_ALIAS_MAP[name] && definedActions.has(INPUT_ALIAS_MAP[name])) {
    return INPUT_ALIAS_MAP[name];
  }
  let best = null;
  let bestDist = 3;
  let tied = false;
  for (const candidate of definedActions) {
    const d = editDistance(name, candidate);
    if (d < bestDist) {
      bestDist = d;
      best = candidate;
      tied = false;
    } else if (d === bestDist) {
      tied = true;
    }
  }
  return !tied && bestDist <= 2 ? best : null;
}

export function runStaticChecks(projectDir) {
  const absDir = resolve(projectDir);
  const findings = [];
  const add = (severity, code, file, detail, autoFixable = false, meta = {}) => {
    findings.push({ severity, code, file, detail, autoFixable, ...meta });
  };

  const projPath = join(absDir, 'project.godot');
  if (!existsSync(projPath)) {
    add('error', 'FC-PROJ-01', 'project.godot', 'missing project.godot in project root', false);
    return { ok: false, findings, stats: { filesChecked: 0 } };
  }

  const projText = readFileSync(projPath, 'utf8');
  const usesJolt = /3d\/physics_engine\s*=\s*"Jolt Physics"/.test(projText);
  const joltAreasDetectStatic = /areas_detect_static_bodies\s*=\s*true/.test(projText);
  const usesThreadedPhysics3d = /3d\/run_on_separate_thread\s*=\s*true/.test(projText);
  const usesGlCompat = /rendering_method\s*=\s*"gl_compatibility"/.test(projText);
  const isGodot45OrLater = /config\/features\s*=\s*PackedStringArray\([^)]*"4\.[5-9]"/.test(projText);
  const exportPresetsPath = join(absDir, 'export_presets.cfg');
  const webNoThreads =
    existsSync(exportPresetsPath) &&
    /variant\/thread_support\s*=\s*false/.test(readFileSync(exportPresetsPath, 'utf8'));
  let isKidsPortal = /wishsmith\/kid_safe\s*=\s*true/.test(projText);
  if (!/config_version\s*=\s*5/.test(projText)) {
    add('error', 'FC-PROJ-01', 'project.godot', 'expected Godot 4 config_version=5', false);
  }
  const allFiles = walkFiles(absDir);
  const definedInputActions = parseProjectInputActions(projText);
  const hasProjectInputMap = definedInputActions.size > 0;

  // Dual Xbox controller device 0/1 isolation check (block device=-1 joypad crosstalk in P1/P2 co-op projects)
  const hasP1Actions = [...definedInputActions].some((a) => /^(?:p1_|player1_)/i.test(a));
  const hasP2Actions = [...definedInputActions].some((a) => /^(?:p2_|player2_)/i.test(a));
  if (hasP1Actions && hasP2Actions) {
    const inputSectionIdx = projText.indexOf('[input]');
    if (inputSectionIdx !== -1) {
      const afterInput = projText.slice(inputSectionIdx + 7);
      const nextHeaderMatch = afterInput.match(/\r?\n\[[A-Za-z0-9_./-]+\]/);
      const inputBody = nextHeaderMatch ? afterInput.slice(0, nextHeaderMatch.index) : afterInput;
      // Split top-level action blocks inside [input]
      const actionBlocks = inputBody.split(/\r?\n(?=[A-Za-z0-9_.-]+\s*=\s*\{)/);
      for (const blk of actionBlocks) {
        const am = blk.match(/^\s*([A-Za-z0-9_.-]+)\s*=/);
        if (!am) continue;
        const actName = am[1];
        const isP1 = /^(?:p1_|player1_)/i.test(actName);
        const isP2 = /^(?:p2_|player2_)/i.test(actName);
        const isSharedMove = /^(?:move_|jump\b|action\b)/i.test(actName);
        if (!isP1 && !isP2 && !isSharedMove) continue;
        for (const jm of blk.matchAll(/Object\(InputEventJoypad(?:Button|Motion)[^)]*"device"\s*:\s*(-?\d+)/g)) {
          const dev = Number(jm[1]);
          if (dev === -1) {
            add('error', 'FC-INPUT-XBOX-01', 'project.godot', `Dual-player joypad crosstalk on '${actName}': InputEventJoypad binds device=-1 (all controllers); isolate P1 to device=0 and P2 to device=1`, false);
          } else if (isP1 && dev !== 0) {
            add('error', 'FC-INPUT-XBOX-01', 'project.godot', `P1 joypad action '${actName}' binds device=${dev} (expected device=0)`, false);
          } else if (isP2 && dev !== 1) {
            add('error', 'FC-INPUT-XBOX-01', 'project.godot', `P2 joypad action '${actName}' binds device=${dev} (expected device=1)`, false);
          }
        }
      }
    }
  }

  for (const fullPath of allFiles) {
    if (!fullPath.endsWith('.gd')) continue;
    const gdText = readFileSync(fullPath, 'utf8');
    if (usesThreadedPhysics3d && /\bSoftBody3D\b/.test(gdText)) {
      const relGd = relative(absDir, fullPath).replace(/\\/g, '/');
      add('error', 'FC-SOFTBODY-THREAD-01', relGd, 'SoftBody3D with physics/3d/run_on_separate_thread=true triggers Godot 4 crash (godot#126053)', false);
    }
    for (const m of gdText.matchAll(/InputMap\.add_action\(\s*["']([^"']+)["']\s*\)/g)) {
      definedInputActions.add(m[1]);
    }
  }

  // Index Godot 4.4+ scene uid:// headers so run/main_scene="uid://..." resolves cleanly
  const sceneUidMap = new Map();
  for (const fullPath of allFiles) {
    const rel = relative(absDir, fullPath).replace(/\\/g, '/');
    if (rel === 'dist' || rel.startsWith('dist/')) continue;
    if (rel.endsWith('.tscn')) {
      const head = readFileSync(fullPath, 'utf8').slice(0, 400);
      const um = head.match(/\[gd_scene\b[^\]]*\buid="(uid:\/\/[^"]+)"/);
      if (um) sceneUidMap.set(um[1], rel);
    }
  }

  let mainSceneRel = null;
  const mainSceneMatch = projText.match(/run\/main_scene\s*=\s*"([^"]+)"/);
  if (!mainSceneMatch) {
    add('error', 'FC-PROJ-01', 'project.godot', 'missing application/run/main_scene', false);
  } else {
    const rawMain = mainSceneMatch[1];
    if (rawMain.startsWith('uid://')) {
      const resolvedUid = sceneUidMap.get(rawMain);
      if (!resolvedUid) {
        add('error', 'FC-RES-01', 'project.godot', `main_scene target '${rawMain}' does not exist`, false);
      } else {
        mainSceneRel = resolvedUid;
      }
    } else {
      const relMain = rawMain.replace(/^res:\/\//, '');
      mainSceneRel = relMain;
      if (!existsSync(join(absDir, relMain))) {
        add('error', 'FC-RES-01', 'project.godot', `main_scene target '${rawMain}' does not exist`, false);
      }
    }
  }

  // Ground Y from baked recipe if present
  let groundY = 0.0;
  let isVoxelSurvivalProj = /voxel[_-]?survival/i.test(projText);
  const bakedPath = join(absDir, 'data', 'recipe_baked.json');
  if (existsSync(bakedPath)) {
    try {
      const baked = JSON.parse(readFileSync(bakedPath, 'utf8'));
      if (isVoxelSurvivalObject(baked, 'data/recipe_baked.json')) {
        isVoxelSurvivalProj = true;
      }
      if (Array.isArray(baked?.towns) && typeof baked.towns[0]?.ground_y === 'number') {
        groundY = baked.towns[0].ground_y;
      }
      if (typeof baked?.game?.rating === 'string' && baked.game.rating.startsWith('kids_')) {
        isKidsPortal = true;
      }
      // Check baked landmarks & chars grounding/scale
      const checkBox = (arr, kindLabel) => {
        if (!Array.isArray(arr)) return;
        for (const item of arr) {
          if (Array.isArray(item?.size_m) && item.size_m.some((n) => typeof n !== 'number' || n <= 0)) {
            add('error', 'FC-SCALE-01', 'data/recipe_baked.json', `${kindLabel} '${item.id}' has non-positive size_m`, true);
          }
          if (Array.isArray(item?.at) && Math.abs(item.at[1] - groundY) > 0.15 && !item.allow_float) {
            add('error', 'FC-FLOAT-01', 'data/recipe_baked.json', `${kindLabel} '${item.id}' at y=${item.at[1]} vs ground_y=${groundY}`, true);
          }
        }
      };
      if (Array.isArray(baked?.towns)) {
        for (const t of baked.towns) checkBox(t?.landmarks, 'landmark');
      }
      if (Array.isArray(baked?.chars)) {
        for (const c of baked.chars) {
          if (c?.grounded && Array.isArray(c?.spawn) && Math.abs(c.spawn[1] - groundY) > 0.15) {
            add('error', 'FC-FLOAT-01', 'data/recipe_baked.json', `char '${c.id}' spawn y=${c.spawn[1]} vs ground_y=${groundY}`, true);
          }
        }
      }
    } catch (err) {
      add('error', 'FC-ASSET-01', 'data/recipe_baked.json', `invalid JSON: ${err.message}`, false);
    }
  }

  let cameraCount = 0;

  for (const fullPath of allFiles) {
    const rel = relative(absDir, fullPath).replace(/\\/g, '/');
    if (rel === 'dist' || rel.startsWith('dist/')) continue;

    if (rel.endsWith('.json')) {
      try {
        const raw = readFileSync(fullPath, 'utf8');
        if (!raw.trim()) add('error', 'FC-ASSET-01', rel, 'empty JSON file', false);
        else JSON.parse(raw);
      } catch (err) {
        add('error', 'FC-ASSET-01', rel, `invalid JSON: ${err.message}`, false);
      }
      continue;
    }

    if (rel.endsWith('.gd')) {
      const text = readFileSync(fullPath, 'utf8');
      const lines = text.split(/\r?\n/);
      if (/Camera3D\.new\(\)/.test(text)) cameraCount++;
      const extendsCharBody = /^\s*extends\s+CharacterBody(?:2D|3D)\b/m.test(text);

      lines.forEach((line, idx) => {
        const ln = idx + 1;
        const trimmedLine = line.trim();
        if (trimmedLine.startsWith('#')) return;
        const gd3ClassMatch = line.match(/^\s*extends\s+(Spatial|KinematicBody|KinematicBody2D|RigidBody)\b/);
        if (gd3ClassMatch) {
          const map4 = { Spatial: 'Node3D', KinematicBody: 'CharacterBody3D', KinematicBody2D: 'CharacterBody2D', RigidBody: 'RigidBody3D' };
          add('error', 'FC-GD-01', `${rel}:${ln}`, `Godot 3 base class in '${trimmedLine}' (replace with 'extends ${map4[gd3ClassMatch[1]]}')`, true, { fileRel: rel, line: ln });
        }
        if (extendsCharBody && /^\s*(?:@export\s+)?var\s+velocity\b/.test(line)) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, `Member 'velocity' redefined on CharacterBody (already built-in in Godot 4; delete 'var velocity' and assign 'velocity = ...' directly)`, true, { fileRel: rel, line: ln });
        }
        if (/^\s*(export|onready)\s+var\b/.test(line)) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, `Godot 3 annotation syntax in '${trimmedLine}' (use @export / @onready)`, true, { fileRel: rel, line: ln });
        }
        if (/\bmove_and_slide_with_snap\s*\(/.test(line)) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, 'Godot 3 move_and_slide_with_snap() was removed in Godot 4; set floor_snap_length and call move_and_slide()', true, { fileRel: rel, line: ln });
        }
        if (/\bmove_and_slide\s*\(\s*[^)\s][^)]*\)/.test(line)) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, 'Godot 3 move_and_slide(...) arguments; Godot 4 takes 0 args (set velocity property, then call move_and_slide())', true, { fileRel: rel, line: ln });
        }
        const gd3BtnMatch = line.match(/\b(BUTTON_LEFT|BUTTON_RIGHT|BUTTON_MIDDLE)\b/);
        if (gd3BtnMatch) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, `Godot 3 mouse constant '${gd3BtnMatch[1]}' was renamed to 'MOUSE_${gd3BtnMatch[1]}' in Godot 4`, true, { fileRel: rel, line: ln });
        }
        if (/\bFileAccess\.new\s*\(/.test(line)) {
          add('error', 'FC-GD-01', `${rel}:${ln}`, 'FileAccess is abstract in Godot 4; use static FileAccess.open(path, mode) instead of FileAccess.new()', false, { fileRel: rel, line: ln });
        }
        if (/OS\.execute\s*\(/.test(line)) {
          const isEditorToolAddon = rel.startsWith('addons/') && /^\s*@tool\b/m.test(text);
          add(isEditorToolAddon ? 'warn' : 'error', 'FC-GD-02', `${rel}:${ln}`, isEditorToolAddon ? 'OS.execute call inside @tool editor addon (allowed for editor tooling)' : 'disallowed OS.execute call in generated script', false);
        }
        if (webNoThreads && !line.trim().startsWith('#') && /\bThread\.new\s*\(/.test(line)) {
          add(
            'error',
            'FC-WEB-01',
            `${rel}:${ln}`,
            'Thread.new() is unsupported in single-threaded HTML5 Web export (variant/thread_support=false)',
            false,
          );
        }
        if (
          isKidsPortal &&
          !line.trim().startsWith('#') &&
          /(\bHTTPRequest\.new\s*\(|^\s*extends\s+HTTPRequest\b|google-analytics|googletagmanager|mixpanel|segment\.io)/i.test(line)
        ) {
          add(
            'error',
            'FC-PRIV-01',
            `${rel}:${ln}`,
            'network telemetry / HTTPRequest disallowed in zero-tracking kids portal',
            false,
          );
        }
        if (hasProjectInputMap && !line.trim().startsWith('#')) {
          const actCalls = [
            ...line.matchAll(/Input\.(?:is_action_pressed|is_action_just_pressed|is_action_just_released|get_action_strength)\(\s*["']([^"']+)["']/g),
            ...line.matchAll(/Input\.get_axis\(\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']/g),
            ...line.matchAll(/Input\.get_vector\(\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']\s*,\s*["']([^"']+)["']/g),
          ];
          for (const am of actCalls) {
            for (const actName of am.slice(1).filter(Boolean)) {
              if (actName.startsWith('ui_') || definedInputActions.has(actName)) continue;
              const suggestion = resolveClosestInputAction(actName, definedInputActions);
              if (suggestion) {
                add(
                  'error',
                  'FC-INPUT-01',
                  `${rel}:${ln}`,
                  `undefined InputMap action '${actName}' in project.godot [input] (closest defined action is '${suggestion}'; auto-fixable via FIX-GD-INPUT-01)`,
                  true,
                  { fileRel: rel, line: ln, badAction: actName, suggestedAction: suggestion },
                );
              }
            }
          }
        }
        const resMatches = line.match(/res:\/\/[A-Za-z0-9_./-]+/g);
        if (resMatches && !line.trim().startsWith('#')) {
          for (const rp of resMatches) {
            // Skip bare directory/prefix strings without file extension (e.g. "res://sample")
            if (!/\.[A-Za-z0-9]{1,6}$/.test(rp)) continue;
            const diskPath = join(absDir, rp.replace(/^res:\/\//, ''));
            if (!existsSync(diskPath)) {
              add('error', 'FC-RES-01', `${rel}:${ln}`, `missing resource '${rp}'`, false);
            }
          }
        }
      });
      // FC-GLB-CACHE-01: Static GLB/GLTF cache dictionary without _exit_tree cleanup leaks orphan nodes on scene reload
      const staticCacheMatch = text.match(/^\s*static\s+var\s+([A-Za-z0-9_]*cache[A-Za-z0-9_]*)\b[^\n]*(?:Dictionary|\{\s*\})/mi);
      if (staticCacheMatch && /\b(?:GLTFDocument|GLTFState|\.glb)\b/i.test(text) && !/^\s*func\s+_exit_tree\s*\(/m.test(text)) {
        add(
          'error',
          'FC-GLB-CACHE-01',
          rel,
          `script caches GLB/GLTF instances in static var '${staticCacheMatch[1]}' without func _exit_tree() cleanup (leaks orphan Node3D instances on reload; auto-fixable via FIX-GD-CACHE-01)`,
          true,
          { fileRel: rel, cacheVar: staticCacheMatch[1] },
        );
      }
      // FC-RIG-GROUND-01: Reading BoneAttachment3D global transform directly inside _ready() before physics ticks settle returns identity in Godot 4.4
      const readyBlockMatch = text.match(/func\s+_ready\s*\([^)]*\)\s*(?:->\s*void\s*)?:([\s\S]*?)(?=\nfunc\s+|\nclass\s+|$)/);
      if (
        readyBlockMatch &&
        /\bBoneAttachment3D\b/.test(text) &&
        /BoneAttachment3D[^\n]*\.(?:global_position|global_transform)|\b_?bone_att[^\n]*\.(?:global_position|global_transform)/.test(readyBlockMatch[1]) &&
        !/func\s+_physics_process\s*\(/.test(text)
      ) {
        add(
          'error',
          'FC-RIG-GROUND-01',
          rel,
          `queries BoneAttachment3D global_transform/global_position inside _ready() without _physics_process() settle ticks (Godot 4.4 BoneAttachment3D global transforms update on early physics ticks, causing rigged character float)`,
          false,
          { fileRel: rel },
        );
      }
      continue;
    }

    if (rel.endsWith('.gdshader')) {
      if (usesGlCompat) {
        const shaderText = readFileSync(fullPath, 'utf8');
        const sLines = shaderText.split(/\r?\n/);
        sLines.forEach((line, idx) => {
          const trimmed = line.trim();
          if (trimmed.startsWith('//')) return;
          if (/\bhint_normal_roughness_texture\b/.test(line) || /^\s*shader_type\s+fog\b/.test(line)) {
            add(
              'error',
              'FC-SHADER-01',
              `${rel}:${idx + 1}`,
              `shader uses Forward+-only feature '${trimmed}' incompatible with gl_compatibility`,
              false,
            );
          }
        });
      }
      continue;
    }

    if (rel.endsWith('.tscn')) {
      const text = readFileSync(fullPath, 'utf8');
      const tscnFormatRes = checkTscnFormat(text, rel);
      for (const tf of tscnFormatRes.findings) findings.push(tf);
      const sections = parseTscn(text);
      const extResources = new Map();
      const subResources = new Map();
      const nodes = [];
      let rootName = '';
      let rootIsInherited = false;
      const tscnFmtMatch = text.match(/^\[gd_scene[^\]]*\bformat=(\d+)/m);
      const tscnFmt = tscnFmtMatch ? Number(tscnFmtMatch[1]) : 3;

      // Harvested 22B/32B LLM .tscn syntax hallucinations (unquoted attrs, type="GDScript", inline constructors, out-of-order sub_resource)
      const tscnLines = text.split(/\r?\n/);
      let seenNodeSection = false;
      let curSectionType = '';
      let curSectionKind = '';
      tscnLines.forEach((rawLine, idx) => {
        const line = rawLine.trim();
        const ln = idx + 1;
        if (/^\[gd_scene_root/i.test(line)) {
          add(
            'error',
            'FC-PROJ-01',
            `${rel}:${ln}`,
            `hallucinated .tscn section '${line}' (Godot .tscn uses [gd_scene ...] followed by [node name="..." type="..."])`,
            true,
          );
        }
        if (/^\[node\s/.test(line) && /\b(?:position|transform|scale|rotation)\s*=/.test(line)) {
          add(
            'error',
            'FC-PROJ-01',
            `${rel}:${ln}`,
            `transform/position property placed inside [node ...] header brackets (properties belong on separate lines below [node ...])`,
            true,
          );
        }
        if (/^\[(?:node|sub_resource|ext_resource|gd_scene|connection)\b/.test(line)) {
          const km = line.match(/^\[([a-z_]+)/);
          const tm = line.match(/\btype="([^"]+)"/);
          curSectionKind = km ? km[1] : '';
          curSectionType = tm ? tm[1] : '';
        }
        if (/^\[node\s/.test(line)) seenNodeSection = true;
        if (/^\[(?:sub_resource|ext_resource)\s/.test(line) && seenNodeSection) {
          add(
            'error',
            'FC-PROJ-01',
            `${rel}:${ln}`,
            `[${curSectionKind || 'sub_resource'}] declared after [node] section in .tscn (all [ext_resource] and [sub_resource] blocks MUST precede [node] blocks)`,
            true,
          );
        }
        if (/^\[(?:node|ext_resource|sub_resource)\s/.test(line)) {
          const unquotedAttr = line.match(/\b(name|type|parent|path)=([^"\s\]]+)/);
          if (unquotedAttr) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `unquoted .tscn attribute '${unquotedAttr[1]}=${unquotedAttr[2]}' (Godot 4 requires quotes: ${unquotedAttr[1]}="${unquotedAttr[2]}")`,
              true,
            );
          }
          if (tscnFmt >= 3 && /^\[(?:ext_resource|sub_resource)\s/.test(line)) {
            const unquotedId = line.match(/\bid=([A-Za-z0-9_]+)(?=[\s\]])/);
            if (unquotedId) {
              add(
                'error',
                'FC-PROJ-01',
                `${rel}:${ln}`,
                `unquoted resource id=${unquotedId[1]} in format=${tscnFmt} .tscn (use id="${unquotedId[1]}")`,
                true,
              );
            }
          }
          if (/^\[ext_resource\s/.test(line) && /\btype="GDScript"/.test(line)) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `ext_resource uses invalid type="GDScript" in .tscn (use type="Script")`,
              true,
            );
          }
          const nodeSubMatch = line.match(/^\[sub_resource\b[^\]]*\btype="(Node|Node2D|Node3D|StaticBody3D|StaticBody2D|CharacterBody3D|CharacterBody2D|RigidBody3D|RigidBody2D|Area3D|Area2D|MeshInstance3D|CollisionShape3D|CollisionShape2D|Camera3D|Camera2D|Control|CanvasLayer)"/);
          if (nodeSubMatch) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `invalid [sub_resource type="${nodeSubMatch[1]}"] in .tscn ('${nodeSubMatch[1]}' is a Node class, not a Resource; declare it as [node name="..." type="${nodeSubMatch[1]}" parent="."])`,
              true,
            );
          }
        } else if (/^\[node\]\s*$/.test(line)) {
          add(
            'error',
            'FC-PROJ-01',
            `${rel}:${ln}`,
            `bare TOML-style [node] header missing inline name="..." type="..." attributes in .tscn`,
            true,
          );
        } else if (/^\[(Node3D|Node2D|Node|Camera3D|Camera2D|StaticBody3D|CharacterBody3D|RigidBody3D|Area3D|MeshInstance3D|CollisionShape3D|DirectionalLight3D|WorldEnvironment|CanvasLayer|Control|Label)\b/.test(line)) {
          const classHdrMatch = line.match(/^\[([A-Za-z0-9_]+)\b/);
          add(
            'error',
            'FC-PROJ-01',
            `${rel}:${ln}`,
            `invalid node-class section header [${classHdrMatch[1]} ...] in .tscn (must be [node name="..." type="${classHdrMatch[1]}" parent="."])`,
            true,
          );
        } else if (!line.startsWith(';') && !line.startsWith('[')) {
          if (curSectionKind === 'node' && /^children\s*=/.test(line)) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `invalid 'children = ...' property inside [node] block (Godot .tscn declares hierarchy via parent="..." on child [node] headers)`,
              true,
            );
          }
          if (curSectionKind === 'sub_resource' && curSectionType === 'BoxShape3D' && /^extents\s*=\s*Vector3\s*\(/.test(line)) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `Godot 3 BoxShape3D property 'extents' was replaced by 'size' (= 2 * extents) in Godot 4`,
              true,
            );
          }
          if (tscnFmt >= 3) {
            const unqRef = line.match(/\b(SubResource|ExtResource)\(\s*(\d+)\s*\)/);
            if (unqRef) {
              add(
                'error',
                'FC-PROJ-01',
                `${rel}:${ln}`,
                `unquoted integer ${unqRef[1]}(${unqRef[2]}) in format=${tscnFmt} .tscn (Godot 4 requires string id: ${unqRef[1]}("${unqRef[2]}"))`,
                true,
              );
            }
          }
          const inlineCtor = line.match(/=\s*(BoxMesh|PlaneMesh|SphereMesh|CylinderMesh|CapsuleMesh|BoxShape3D|CapsuleShape3D|SphereShape3D|CylinderShape3D|StandardMaterial3D)\s*\(/);
          if (inlineCtor) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `invalid inline resource constructor '${inlineCtor[1]}(...)' in .tscn (define a [sub_resource type="${inlineCtor[1]}" id="..."] and reference SubResource("..."))`,
              true,
            );
          }
          const poolArr = line.match(/\b(Pool(?:Vector3|Vector2|Int|Real|String|Color|Byte)Array)\b/);
          if (poolArr) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `Godot 3 type '${poolArr[1]}' removed in Godot 4 .tscn (use Packed*Array, e.g. PackedVector3Array)`,
              true,
            );
          }
          if (/\b(?:SubResource|ExtResource)\s*\{/.test(line)) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `invalid brace syntax in SubResource{...}/ExtResource{...} (Godot 4 requires parentheses: SubResource("id"))`,
              true,
            );
          }
          if (/(?:^|\s)\/\//.test(line.replace(/"[^"]*"/g, '""'))) {
            add(
              'error',
              'FC-PROJ-01',
              `${rel}:${ln}`,
              `invalid C++/JS '//' comment in Godot .tscn file (Godot .tscn uses ';' comments or no trailing comments)`,
              true,
            );
          }
        }
      });

      for (const sec of sections) {
        if (sec.kind === 'gd_scene' && sec.attrs.format) {
          const fmt = Number(sec.attrs.format);
          if (fmt < 3 || fmt > 4 || (fmt === 4 && !isGodot45OrLater)) {
            add(
              'error',
              'FC-PROJ-01',
              rel,
              `invalid Godot 4 scene header format=${sec.attrs.format} (Godot 4.0-4.4 .tscn files require format=3)`,
              true,
            );
          }
        } else if (sec.kind === 'ext_resource' && sec.attrs.path) {
          if (sec.attrs.id) extResources.set(sec.attrs.id, sec);
          const rp = sec.attrs.path;
          if (rp.startsWith('res://') && !existsSync(join(absDir, rp.replace(/^res:\/\//, '')))) {
            add('error', 'FC-RES-01', rel, `missing ext_resource '${rp}'`, false);
          }
        } else if (sec.kind === 'sub_resource' && sec.attrs.id) {
          subResources.set(sec.attrs.id, sec);
        } else if (sec.kind === 'node') {
          if (sec.attrs.parent === undefined) {
            rootName = sec.attrs.name || 'Root';
            rootIsInherited = Boolean(sec.attrs.instance);
          }
          const path = resolveNodePath(sec.attrs, rootName);
          nodes.push({ path, sec });
        }
      }

      // Catch LLM hallucination using root node name in parent="Main" instead of parent="."
      // Exempt inherited scenes (root has instance=ExtResource(...), e.g. imported .glb rigs with same-named child hierarchy)
      if (rootName && !rootIsInherited && !nodes.some((n) => n.sec.attrs.parent === '.' && n.sec.attrs.name === rootName)) {
        for (const n of nodes) {
          const p = n.sec.attrs.parent;
          if (p === rootName || (p && p.startsWith(`${rootName}/`))) {
            add(
              'error',
              'FC-PROJ-01',
              rel,
              `node '${n.sec.attrs.name}' uses root name '${rootName}' in parent="${p}" (children of the scene root must use parent=".")`,
              true,
            );
          }
        }
      }

      const nodeMap = new Map(nodes.map((n) => [n.path, n]));

      const resolveWorldTransform = (sec) => {
        let localPos = [0, 0, 0];
        let localScale = [1, 1, 1];
        if (sec.props.transform) {
          const tf = parseTransform3D(sec.props.transform);
          if (tf) {
            localPos = tf.origin;
            localScale = tf.scale;
          }
        }
        if (sec.props.position) {
          const p = parseVec3(sec.props.position);
          if (p) localPos = p;
        }
        if (sec.props.scale) {
          const s = parseVec3(sec.props.scale);
          if (s) localScale = s;
        }

        let worldPos = [...localPos];
        let worldScale = [...localScale];
        let pCursor = sec.attrs.parent;
        while (pCursor && pCursor !== '.') {
          const anc = nodeMap.get(pCursor);
          if (!anc) break;
          let ap = [0, 0, 0];
          let asc = [1, 1, 1];
          if (anc.sec.props.transform) {
            const atf = parseTransform3D(anc.sec.props.transform);
            if (atf) {
              ap = atf.origin;
              asc = atf.scale;
            }
          }
          if (anc.sec.props.position) {
            const p2 = parseVec3(anc.sec.props.position);
            if (p2) ap = p2;
          }
          if (anc.sec.props.scale) {
            const s2 = parseVec3(anc.sec.props.scale);
            if (s2) asc = s2;
          }
          worldPos[0] += ap[0];
          worldPos[1] += ap[1];
          worldPos[2] += ap[2];
          worldScale[0] *= asc[0];
          worldScale[1] *= asc[1];
          worldScale[2] *= asc[2];
          pCursor = anc.sec.attrs.parent;
        }
        return { localPos, localScale, worldPos, worldScale };
      };

      // Collect XZ support surfaces so props resting cleanly on tables/platforms pass --tier fast
      const supportSurfaces = [];
      for (const { path, sec } of nodes) {
        const nodeType = sec.attrs.type || '';
        if (nodeType !== 'MeshInstance3D' && nodeType !== 'CollisionShape3D') continue;
        const propKey = nodeType === 'MeshInstance3D' ? sec.props.mesh : sec.props.shape;
        const sm = String(propKey || '').match(/SubResource\(\s*"([^"]+)"\s*\)/);
        const sub = sm ? subResources.get(sm[1]) : null;
        if (!sub) continue;
        const { size, halfH } = estimateMeshDims(sub);
        const { worldPos, worldScale } = resolveWorldTransform(sec);
        const hx = Math.abs(size[0] * worldScale[0]) * 0.5;
        const hz = Math.abs(size[2] * worldScale[2]) * 0.5;
        const topY = worldPos[1] + halfH * Math.abs(worldScale[1]);
        supportSurfaces.push({
          path,
          parent: sec.attrs.parent || '.',
          minX: worldPos[0] - hx,
          maxX: worldPos[0] + hx,
          minZ: worldPos[2] - hz,
          maxZ: worldPos[2] + hz,
          topY,
        });
      }

      const staticBodies = [];
      const dynamicBodies = [];
      const areaBodies = [];
      for (const { path, sec } of nodes) {
        const nt = sec.attrs.type || '';
        const layer = sec.props.collision_layer !== undefined ? Number(sec.props.collision_layer) : 1;
        const mask = sec.props.collision_mask !== undefined ? Number(sec.props.collision_mask) : 1;
        const name = sec.attrs.name || path;
        if (nt === 'StaticBody3D') staticBodies.push({ path, name, layer, mask, sec });
        else if (nt === 'CharacterBody3D' || nt === 'RigidBody3D') dynamicBodies.push({ path, name, type: nt, layer, mask, sec });
        else if (nt === 'Area3D') areaBodies.push({ path, name, layer, mask, sec });
      }

      const isMainOrGroundedScene =
        rel === mainSceneRel ||
        nodes.some((n) => n.sec.props['metadata/ground_surface'] === 'true' || /^Ground/i.test(n.sec.attrs.name || ''));

      const hasCompositeSkipAncestor = (pAttr) => {
        let cur = pAttr;
        while (cur) {
          const anc = nodeMap.get(cur);
          if (!anc) break;
          const at = anc.sec.attrs.type || '';
          if (['CharacterBody3D', 'RigidBody3D', 'Skeleton3D', 'Camera3D', 'Area3D', 'AnimatableBody3D'].includes(at)) {
            return true;
          }
          if (cur === '.') break;
          cur = anc.sec.attrs.parent;
        }
        return false;
      };

      const hasDynamicAncestor = (pAttr) => {
        let cur = pAttr;
        while (cur) {
          const anc = nodeMap.get(cur);
          if (!anc) break;
          const at = anc.sec.attrs.type || '';
          if (at === 'CharacterBody3D' || at === 'RigidBody3D') return true;
          if (cur === '.') break;
          cur = anc.sec.attrs.parent;
        }
        return false;
      };

      const hasRotatedAncestor = (pAttr) => {
        let cur = pAttr;
        while (cur && cur !== '.') {
          const anc = nodeMap.get(cur);
          if (!anc) break;
          if (anc.sec.props.rotation || anc.sec.props.rotation_degrees) return true;
          if (anc.sec.props.transform) {
            const m = String(anc.sec.props.transform).match(/Transform3D\(([^)]+)\)/);
            if (m) {
              const nums = m[1].split(',').map((s) => Number(s.trim()));
              // Check off-diagonal rotation terms
              if (nums.length === 12 && [nums[1], nums[2], nums[3], nums[5], nums[6], nums[7]].some((v) => Math.abs(v) > 0.01)) {
                return true;
              }
            }
          }
          cur = anc.sec.attrs.parent;
        }
        return false;
      };

      // Collision bitmask reachability checks (RFC-02)
      for (const dyn of dynamicBodies) {
        if (staticBodies.length > 0 && !staticBodies.some((st) => (dyn.mask & st.layer) !== 0)) {
          add(
            'error',
            'FC-MASK-01',
            rel,
            `${dyn.type} '${dyn.name}' collision_mask=${dyn.mask} shares no bits with any StaticBody3D collision_layer`,
            true,
            { fileRel: rel, nodePath: dyn.path, currentMask: dyn.mask, suggestedMask: dyn.mask | staticBodies[0].layer },
          );
        }
      }
      for (const area of areaBodies) {
        // Passive hurtboxes/clickable targets explicitly set monitoring = false (detected by other bodies/rays, not active detectors)
        if (area.sec.props.monitoring === 'false') continue;
        // Attached hurtboxes/detectors on a player/mob body intentionally exclude their own body layer
        const attachedToBody = hasDynamicAncestor(area.sec.attrs.parent);
        if (area.mask === 0 || (!attachedToBody && dynamicBodies.length > 0 && !dynamicBodies.some((d) => (area.mask & d.layer) !== 0))) {
          add(
            'error',
            'FC-MASK-01',
            rel,
            `Area3D '${area.name}' collision_mask=${area.mask} excludes dynamic/player collision_layer`,
            true,
            { fileRel: rel, nodePath: area.path, currentMask: area.mask, suggestedMask: dynamicBodies.length > 0 ? area.mask | dynamicBodies[0].layer : 1 },
          );
        }
        const areaParentPath = area.sec.attrs.parent || '.';
        const nonParentStatics = staticBodies.filter((st) => st.path !== areaParentPath);
        if (
          usesJolt &&
          !joltAreasDetectStatic &&
          isMainOrGroundedScene &&
          area.sec.props['metadata/jolt_ignore_static'] !== 'true' &&
          nonParentStatics.some((st) => (area.mask & st.layer) !== 0)
        ) {
          add(
            'error',
            'FC-JOLT-01',
            rel,
            `Jolt Physics active: Area3D '${area.name}' overlaps StaticBody3D layer while physics/jolt_physics_3d/simulation/areas_detect_static_bodies is not true`,
            false,
            { fileRel: rel, nodePath: area.path },
          );
        }
      }

      for (const { path, sec } of nodes) {
        const nodeType = sec.attrs.type || '';
        const nodeName = sec.attrs.name || path;
        if (usesThreadedPhysics3d && nodeType === 'SoftBody3D') {
          add('error', 'FC-SOFTBODY-THREAD-01', rel, `SoftBody3D '${nodeName}' with physics/3d/run_on_separate_thread=true triggers Godot 4 crash (godot#126053)`, false, { fileRel: rel, nodePath: path });
        }
        const { localScale, worldPos, worldScale } = resolveWorldTransform(sec);
        const worldY = worldPos[1];
        const worldScaleY = worldScale[1];

        // Voxel survival 750 mm (0.75 m) structural X/Z grid alignment check
        const isVoxelStructNode =
          sec.props['metadata/voxel_structural'] === 'true' ||
          (isVoxelSurvivalProj &&
            sec.attrs.parent === '.' &&
            ['StaticBody3D', 'CSGBox3D', 'MeshInstance3D'].includes(nodeType) &&
            sec.props['metadata/ground_surface'] !== 'true' &&
            sec.props['metadata/allow_offgrid'] !== 'true');
        if (isVoxelStructNode && (!isSnapped750mm(worldPos[0]) || !isSnapped750mm(worldPos[2]))) {
          const sx = snap750mm(worldPos[0]);
          const sz = snap750mm(worldPos[2]);
          add(
            'error',
            'FC-VOXEL-750MM-01',
            rel,
            `voxel_survival structural node '${nodeName}' X/Z (${worldPos[0]}, ${worldPos[2]}) is off the 0.75m (750mm) grid; snap750mm -> (${sx}, ${sz})`,
            true,
            { fileRel: rel, nodePath: path, x: worldPos[0], z: worldPos[2], snappedX: sx, snappedZ: sz },
          );
        }

        // Scale check (zero scale + negative determinant inverted normals/colliders)
        if (localScale.some((v) => Math.abs(v) < 0.001)) {
          add('error', 'FC-SCALE-01', rel, `node '${nodeName}' has zero/near-zero scale (${localScale.join(', ')})`, true, { fileRel: rel, nodePath: path });
        } else if (['MeshInstance3D', 'CollisionShape3D', 'StaticBody3D', 'RigidBody3D', 'CharacterBody3D'].includes(nodeType)) {
          let isNegativeDet = false;
          if (sec.props.transform) {
            const tfCheck = parseTransform3D(sec.props.transform);
            if (tfCheck && tfCheck.det < -0.001) isNegativeDet = true;
          }
          if (sec.props.scale) {
            const scVec = parseVec3(sec.props.scale);
            if (scVec && scVec[0] * scVec[1] * scVec[2] < -0.001) isNegativeDet = true;
          }
          if (isNegativeDet) {
            add('error', 'FC-SCALE-01', rel, `${nodeType} '${nodeName}' has negative scale determinant (inverted normals / broken physics hull)`, false, { fileRel: rel, nodePath: path });
          }
        }

        // Camera check (skip pivot-rotated cameras whose unrotated static Y is 0)
        if (nodeType === 'Camera3D') {
          cameraCount++;
          if (worldY < groundY - 0.1 && !hasRotatedAncestor(sec.attrs.parent)) {
            add('error', 'FC-CAM-01', rel, `Camera3D '${nodeName}' is below ground (world_y=${worldY.toFixed(2)}, ground_y=${groundY})`, true, { fileRel: rel, nodePath: path });
          }
        }

        // Physics collider check
        if (['StaticBody3D', 'CharacterBody3D', 'RigidBody3D', 'Area3D'].includes(nodeType)) {
          const hasChildCollider = nodes.some((other) => {
            if (other.sec.attrs.type !== 'CollisionShape3D') return false;
            const expectedParent = path === '.' ? '.' : path;
            return other.sec.attrs.parent === expectedParent;
          });
          if (!hasChildCollider) {
            add('error', 'FC-PHYS-01', rel, `${nodeType} '${nodeName}' has no child CollisionShape3D`, true, { fileRel: rel, nodePath: path });
          }
        }

        if (nodeType === 'CollisionShape3D') {
          const shapeStr = String(sec.props.shape || '');
          const sm = shapeStr.match(/SubResource\(\s*"([^"]+)"\s*\)/);
          const em = shapeStr.match(/ExtResource\(\s*"([^"]+)"\s*\)/);
          const hasValidSub = Boolean(sm && subResources.has(sm[1]));
          const hasValidExt = Boolean(em && extResources.has(em[1]));
          if (!hasValidSub && !hasValidExt) {
            add('error', 'FC-PHYS-01', rel, `CollisionShape3D '${nodeName}' has missing/invalid shape SubResource`, true, { fileRel: rel, nodePath: path });
          } else if (hasValidSub) {
            const sub = subResources.get(sm[1]);
            const sz = parseVec3(sub.props.size);
            if (sz && sz.some((v) => v <= 0)) {
              add('error', 'FC-SCALE-01', rel, `CollisionShape3D '${nodeName}' shape has non-positive size`, true, { fileRel: rel, nodePath: path });
            }
            const parentInfo = sec.attrs.parent ? nodeMap.get(sec.attrs.parent) : null;
            const parentType = parentInfo?.sec?.attrs?.type || '';
            if (
              sub.attrs.type === 'ConcavePolygonShape3D' &&
              (parentType === 'RigidBody3D' || parentType === 'CharacterBody3D')
            ) {
              add(
                'error',
                'FC-SHAPE-01',
                rel,
                `${parentType} '${parentInfo?.sec?.attrs?.name || sec.attrs.parent}' uses unsupported ConcavePolygonShape3D on moving body`,
                false,
                { fileRel: rel, nodePath: path },
              );
            }
          }
        }

        // Grounding check for MeshInstance3D using XZ support surfaces (main/grounded scenes only)
        if (nodeType === 'MeshInstance3D' && isMainOrGroundedScene && !hasCompositeSkipAncestor(sec.attrs.parent)) {
          const allowFloat = sec.props['metadata/allow_float'] === 'true';
          const allowBuried = sec.props['metadata/allow_buried'] === 'true';
          const isGround = sec.props['metadata/ground_surface'] === 'true';
          if (!allowFloat && !allowBuried && !isGround) {
            const sm = String(sec.props.mesh || '').match(/SubResource\(\s*"([^"]+)"\s*\)/);
            const sub = sm ? subResources.get(sm[1]) : null;
            const { halfH } = estimateMeshDims(sub);
            const bottomY = worldY - halfH * Math.abs(worldScaleY);

            const myParent = sec.attrs.parent || '.';
            const covering = supportSurfaces.filter(
              (s) =>
                s.path !== path &&
                s.parent !== path &&
                (myParent === '.' || s.parent !== myParent) &&
                worldPos[0] >= s.minX - 0.15 &&
                worldPos[0] <= s.maxX + 0.15 &&
                worldPos[2] >= s.minZ - 0.15 &&
                worldPos[2] <= s.maxZ + 0.15,
            );
            let effectiveSupportY = groundY;
            if (covering.length > 0) {
              const belowOrFlush = covering.filter((s) => s.topY <= bottomY + 0.15);
              if (belowOrFlush.length > 0) {
                effectiveSupportY = Math.max(...belowOrFlush.map((s) => s.topY));
              } else {
                effectiveSupportY = Math.min(...covering.map((s) => s.topY));
              }
            }

            if (bottomY > effectiveSupportY + 0.15) {
              const delta = effectiveSupportY - bottomY;
              add('error', 'FC-FLOAT-01', rel, `MeshInstance3D '${nodeName}' floats above support (bottom_y=${bottomY.toFixed(2)}, support_y=${effectiveSupportY.toFixed(2)}; suggest position.y=${(worldY + delta).toFixed(2)})`, true, { fileRel: rel, nodePath: path, halfH, supportY: effectiveSupportY });
            } else if (bottomY < effectiveSupportY - 0.15) {
              const delta = effectiveSupportY - bottomY;
              add('error', 'FC-FLOAT-01', rel, `MeshInstance3D '${nodeName}' sinks below support (bottom_y=${bottomY.toFixed(2)}, support_y=${effectiveSupportY.toFixed(2)}; suggest position.y=${(worldY + delta).toFixed(2)})`, true, { fileRel: rel, nodePath: path, halfH, supportY: effectiveSupportY });
            }
          }
        }
      }
    }
  }

  if (cameraCount === 0) {
    add('error', 'FC-CAM-01', 'scenes/', 'project contains no Camera3D in any scene or script', false);
  }

  // Universal PNG/WAV asset hygiene checks
  const hygiene = runAssetHygieneChecks(absDir, { engine: 'godot4', maxTexDim: 4096 });
  for (const hf of hygiene.findings) findings.push(hf);

  // v2.1 Clean-Room, Spatial & Publishing Safety Guards (voxel_survival blueprints, YouTube/Metastream safety, dist/ devleaks)
  const v21 = runV21ProjectChecks(absDir);
  for (const vf of v21.findings) findings.push(vf);

  // Godot 4.5–4.7 hardening gates (FC-SOFTBODY-THREAD, FC-NEG-COLLIDER-SCALE, FC-ALLOW-FLOAT-COLLIDER, FC-HEADLESS-VIEWPORT-GUARD, FC-GODOT47-MIGRATION)
  const g47 = runGodot47Gates(absDir);
  for (const gf of g47.findings) findings.push(gf);

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: {
      filesChecked: allFiles.length,
      cameraCount,
      groundY,
      pngsChecked: hygiene.stats.pngsChecked,
      wavsChecked: hygiene.stats.wavsChecked,
    },
  };
}
