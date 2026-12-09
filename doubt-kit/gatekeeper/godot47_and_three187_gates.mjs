#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — Godot 4.5–4.7 & Three.js r186–r187 Hardening Gates
 * (`doubt-kit/gatekeeper/godot47_and_three187_gates.mjs`)
 *
 * Enforces:
 *   1. FC-SOFTBODY-THREAD (godot#126053):
 *        Fail if SoftBody3D appears when physics/3d/run_on_separate_thread=true.
 *   2. FC-NEG-COLLIDER-SCALE (godot#126151):
 *        Fail if any CollisionObject3D / CollisionShape3D / CharacterBody3D or any
 *        ancestor in the scene tree has scale.{x,y,z} <= 0 (or non-positive basis det).
 *   3. FC-ALLOW-FLOAT-COLLIDER:
 *        Fail if allow_float or allow_buried metadata/group is attached to
 *        CollisionShape3D, Area3D, or wishsmith_entity.
 *   4. FC-HEADLESS-VIEWPORT-GUARD:
 *        Fail if a [1280, 720] viewport clamp is unguarded (must check
 *        DisplayServer.get_name() == "headless") + 960x540 HUD non-overlap helper.
 *   5. FC-GODOT47-MIGRATION (A5–A11):
 *        - Flag `.device == 0` input checks (require InputEventJoypadButton / DEVICE_ID_KEYBOARD)
 *        - Allow omitted `load_steps` in `.tscn` headers
 *        - Require explicit `skeleton = NodePath("..")` on procedural skinned MeshInstance3D
 *        - Flag `region_use_async_iterations = true` in headless RLVR projects
 *   6. THREE-R187-AUTOFIX:
 *        Deterministic autofixer rewriting:
 *          - PCFSoftShadowMap -> PCFShadowMap
 *          - PostProcessing -> RenderPipeline
 *          - new THREE.Clock() -> new THREE.Timer()
 *          - renderer.renderAsync(...) -> await renderer.init(); renderer.render(...)
 *
 * Usage:
 *   node doubt-kit/gatekeeper/godot47_and_three187_gates.mjs --self-test
 *   node doubt-kit/gatekeeper/godot47_and_three187_gates.mjs <project-dir> [--fix-three] [--json]
 */

import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SKIP_DIRS = new Set([
  '.git',
  '.godot',
  '.wishsmith-cache',
  'node_modules',
  '.vscode',
  '.github',
  '.idea',
  'dist',
]);

const VENDOR_JS_RX = /(?:^|\/)(?:vendor|vendors|lib|libs|third_party|third-party|external)\/|\.min\.js$/i;

const COLLIDER_NODE_TYPES = new Set([
  'CollisionObject3D',
  'CollisionShape3D',
  'CharacterBody3D',
  'StaticBody3D',
  'RigidBody3D',
  'AnimatableBody3D',
  'Area3D',
  'VehicleBody3D',
  'PhysicalBone3D',
]);

function walkProjectFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkProjectFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function parseVec3(str) {
  const m = String(str || '').match(
    /Vector3\(\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*,\s*([+-]?[\d.eE+-]+)\s*\)/,
  );
  if (!m) return null;
  const nums = [Number(m[1]), Number(m[2]), Number(m[3])];
  return nums.every(Number.isFinite) ? nums : null;
}

function parseTransform3D(str) {
  const m = String(str || '').match(/Transform3D\(([^)]+)\)/);
  if (!m) return null;
  const nums = m[1].split(',').map((s) => Number(s.trim()));
  if (nums.length !== 12 || nums.some((n) => !Number.isFinite(n))) return null;
  const [xx, xy, xz, yx, yy, yz, zx, zy, zz] = nums;
  const sx = Math.hypot(xx, yx, zx);
  const sy = Math.hypot(xy, yy, zy);
  const sz = Math.hypot(xz, yz, zz);
  const det =
    xx * (yy * zz - yz * zy) -
    xy * (yx * zz - yz * zx) +
    xz * (yx * zy - yy * zx);
  return { scale: [sx, sy, sz], det, diag: [xx, yy, zz] };
}

function parseTscnSections(text) {
  const sections = [];
  let cur = null;
  const lines = String(text || '').split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith(';')) continue;
    if (line.startsWith('[') && line.endsWith(']')) {
      const inner = line.slice(1, -1);
      const sp = inner.indexOf(' ');
      const kind = sp === -1 ? inner : inner.slice(0, sp);
      const rest = sp === -1 ? '' : inner.slice(sp + 1);
      const attrs = {};
      // Parse attributes including groups=["a", "b"]
      const attrRe = /([A-Za-z0-9_]+)=(\[[^\]]*\]|"[^"]*"|[^\s]+)/g;
      let match;
      while ((match = attrRe.exec(rest)) !== null) {
        let val = match[2];
        if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
        attrs[match[1]] = val;
      }
      cur = { kind, attrs, props: {}, line: i + 1, rawHeader: line };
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

function parseNodeGroups(sec) {
  const raw = sec?.attrs?.groups || '';
  if (!raw) return [];
  const matches = [...raw.matchAll(/"([^"]+)"/g)];
  return matches.map((m) => m[1]);
}

function resolveNodePath(attrs) {
  const name = attrs.name || '';
  const parent = attrs.parent;
  if (parent === undefined) return '.';
  if (parent === '.') return name;
  return `${parent}/${name}`;
}

function stripGdComment(line) {
  let inStr = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (ch === inStr) inStr = null;
    } else {
      if (ch === '"' || ch === "'") inStr = ch;
      else if (ch === '#') return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Godot 4.7+ allows omitting `load_steps` in `[gd_scene ...]` headers (A7).
 * Returns true for valid `[gd_scene ...]` headers with or without `load_steps=N`.
 */
export function isValidGodot47SceneHeader(headerLine) {
  const trimmed = String(headerLine || '').trim();
  if (!trimmed.startsWith('[gd_scene') || !trimmed.endsWith(']')) return false;
  return /\bformat\s*=\s*3\b/.test(trimmed);
}

/**
 * 960x540 HUD non-overlap and viewport bounds check helper (FC-HEADLESS-VIEWPORT-GUARD).
 * Each rect may provide `{ id, x, y, w, h }` or `{ id, left, top, right, bottom }`.
 */
export function checkHud960x540NonOverlap(rects = [], viewport = { width: 960, height: 540 }) {
  const vw = Number(viewport?.width ?? 960);
  const vh = Number(viewport?.height ?? 540);
  const normalized = (Array.isArray(rects) ? rects : []).map((r, idx) => {
    const left = r.left ?? r.x ?? 0;
    const top = r.top ?? r.y ?? 0;
    const right = r.right ?? left + (r.w ?? r.width ?? 0);
    const bottom = r.bottom ?? top + (r.h ?? r.height ?? 0);
    return {
      id: String(r.id || r.name || `hud_${idx}`),
      left: Number(left),
      top: Number(top),
      right: Number(right),
      bottom: Number(bottom),
      parentId: r.parentId ?? null,
    };
  });

  const clipped = [];
  const overlaps = [];
  const findings = [];

  for (const item of normalized) {
    if (item.left < -1 || item.top < -1 || item.right > vw + 1 || item.bottom > vh + 1) {
      clipped.push({
        id: item.id,
        rect: [item.left, item.top, item.right, item.bottom],
      });
      findings.push({
        severity: 'error',
        code: 'FC-HEADLESS-VIEWPORT-GUARD',
        file: 'hud-960x540',
        defect: 'hud_960x540_clip',
        detail: `HUD element '${item.id}' clips outside ${vw}x${vh} viewport (rect=[${item.left}, ${item.top}, ${item.right}, ${item.bottom}])`,
        autoFixable: false,
      });
    }
  }

  for (let i = 0; i < normalized.length; i++) {
    for (let j = i + 1; j < normalized.length; j++) {
      const a = normalized[i];
      const b = normalized[j];
      if (a.parentId === b.id || b.parentId === a.id) continue;
      const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      const area = ix * iy;
      if (area > 4) {
        overlaps.push({ a: a.id, b: b.id, area: Math.round(area) });
        findings.push({
          severity: 'error',
          code: 'FC-HEADLESS-VIEWPORT-GUARD',
          file: 'hud-960x540',
          defect: 'hud_960x540_overlap',
          detail: `HUD elements '${a.id}' and '${b.id}' overlap by ${Math.round(area)} px^2 at ${vw}x${vh}`,
          autoFixable: false,
        });
      }
    }
  }

  return {
    ok: findings.length === 0,
    viewport: { width: vw, height: vh },
    checkedCount: normalized.length,
    clipped,
    overlaps,
    findings,
  };
}

/**
 * Run all Godot 4.5–4.7 static gates against a Godot project directory:
 *   - FC-SOFTBODY-THREAD
 *   - FC-NEG-COLLIDER-SCALE
 *   - FC-ALLOW-FLOAT-COLLIDER
 *   - FC-HEADLESS-VIEWPORT-GUARD
 *   - FC-GODOT47-MIGRATION
 */
export function runGodot47Gates(projectDir) {
  const absDir = resolve(projectDir);
  const findings = [];
  const projPath = join(absDir, 'project.godot');
  if (!existsSync(projPath)) {
    return { ok: true, findings, stats: { tscnChecked: 0, gdChecked: 0 } };
  }

  const projText = readFileSync(projPath, 'utf8');
  const usesThreadedPhysics3d = /(?:physics\/)?3d\/run_on_separate_thread\s*=\s*true/.test(projText);
  const allFiles = walkProjectFiles(absDir);

  let tscnChecked = 0;
  let gdChecked = 0;

  // Check project.godot for region_use_async_iterations = true (A11)
  if (/region_use_async_iterations\s*=\s*true/.test(projText)) {
    findings.push({
      severity: 'error',
      code: 'FC-GODOT47-MIGRATION',
      file: 'project.godot',
      rule: 'A11',
      detail: 'region_use_async_iterations = true breaks deterministic headless RLVR navigation stepping in Godot 4.7; set to false',
      autoFixable: true,
    });
  }

  for (const full of allFiles) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    const lower = rel.toLowerCase();

    if (lower.endsWith('.tscn')) {
      tscnChecked++;
      const text = readFileSync(full, 'utf8');
      const sections = parseTscnSections(text);

      // Verify omitted load_steps is allowed on [gd_scene format=3] (A7) — never flag missing load_steps!
      const nodes = [];
      const nodeMap = new Map();

      for (const sec of sections) {
        if (sec.kind !== 'node') continue;
        const path = resolveNodePath(sec.attrs);
        const groups = parseNodeGroups(sec);
        const info = { path, sec, groups };
        nodes.push(info);
        nodeMap.set(path, info);
      }

      // Check region_use_async_iterations = true in .tscn (A11)
      if (/region_use_async_iterations\s*=\s*true/.test(text)) {
        findings.push({
          severity: 'error',
          code: 'FC-GODOT47-MIGRATION',
          file: rel,
          rule: 'A11',
          detail: 'NavigationRegion3D sets region_use_async_iterations = true, breaking deterministic headless RLVR stepping',
          autoFixable: true,
        });
      }

      const hasNegativeScaleOnSection = (sec) => {
        if (sec.props.scale) {
          const sc = parseVec3(sec.props.scale);
          if (sc && (sc[0] <= 0 || sc[1] <= 0 || sc[2] <= 0)) {
            return `scale=Vector3(${sc.join(', ')})`;
          }
        }
        if (sec.props.transform) {
          const tf = parseTransform3D(sec.props.transform);
          if (tf && (tf.det <= 1e-9 || tf.scale.some((v) => v <= 1e-9))) {
            return `transform det=${tf.det.toFixed(4)} scale=[${tf.scale.map((v) => v.toFixed(3)).join(', ')}]`;
          }
        }
        return null;
      };

      for (const { path, sec, groups } of nodes) {
        const nodeType = sec.attrs.type || '';
        const nodeName = sec.attrs.name || path;

        // 1. FC-SOFTBODY-THREAD (godot#126053)
        if (usesThreadedPhysics3d && nodeType === 'SoftBody3D') {
          findings.push({
            severity: 'error',
            code: 'FC-SOFTBODY-THREAD',
            file: `${rel}:${sec.line}`,
            detail: `SoftBody3D '${nodeName}' cannot run when physics/3d/run_on_separate_thread=true (godot#126053)`,
            autoFixable: false,
            nodePath: path,
          });
        }

        // 2. FC-NEG-COLLIDER-SCALE (godot#126151): self OR any ancestor has scale.{x,y,z} <= 0
        if (COLLIDER_NODE_TYPES.has(nodeType)) {
          const selfBad = hasNegativeScaleOnSection(sec);
          if (selfBad) {
            findings.push({
              severity: 'error',
              code: 'FC-NEG-COLLIDER-SCALE',
              file: `${rel}:${sec.line}`,
              detail: `${nodeType} '${nodeName}' has non-positive scale (${selfBad}) (godot#126151)`,
              autoFixable: false,
              nodePath: path,
            });
          } else {
            // Walk ancestor chain up to root '.'
            let ancPath = sec.attrs.parent;
            const visited = new Set();
            while (ancPath !== undefined && !visited.has(ancPath)) {
              visited.add(ancPath);
              const anc = nodeMap.get(ancPath);
              if (!anc) break;
              const ancBad = hasNegativeScaleOnSection(anc.sec);
              if (ancBad) {
                findings.push({
                  severity: 'error',
                  code: 'FC-NEG-COLLIDER-SCALE',
                  file: `${rel}:${sec.line}`,
                  detail: `${nodeType} '${nodeName}' inherits non-positive scale (${ancBad}) from ancestor '${anc.sec.attrs.name || ancPath}' (godot#126151)`,
                  autoFixable: false,
                  nodePath: path,
                  ancestorPath: ancPath,
                });
                break;
              }
              ancPath = anc.sec.attrs.parent;
            }
          }
        }

        // 3. FC-ALLOW-FLOAT-COLLIDER
        const isWishsmithEntity =
          groups.includes('wishsmith_entity') ||
          sec.props['metadata/wishsmith_entity'] === 'true' ||
          nodeName === 'wishsmith_entity' ||
          nodeType === 'wishsmith_entity';
        const isForbiddenAllowTarget =
          nodeType === 'CollisionShape3D' || nodeType === 'Area3D' || isWishsmithEntity;

        if (isForbiddenAllowTarget) {
          const badFlags = [];
          if (sec.props['metadata/allow_float'] === 'true') badFlags.push('metadata/allow_float');
          if (sec.props['metadata/allow_buried'] === 'true') badFlags.push('metadata/allow_buried');
          if (groups.includes('allow_float')) badFlags.push('group:allow_float');
          if (groups.includes('allow_buried')) badFlags.push('group:allow_buried');
          if (badFlags.length > 0) {
            findings.push({
              severity: 'error',
              code: 'FC-ALLOW-FLOAT-COLLIDER',
              file: `${rel}:${sec.line}`,
              detail: `Disallowed grounding exemption (${badFlags.join(', ')}) attached to ${isWishsmithEntity ? 'wishsmith_entity' : nodeType} '${nodeName}'`,
              autoFixable: false,
              nodePath: path,
            });
          }
        }

        // 5c. FC-GODOT47-MIGRATION: skinned MeshInstance3D must specify explicit skeleton = NodePath("..")
        if (nodeType === 'MeshInstance3D' && sec.props.skin) {
          const skelProp = String(sec.props.skeleton || '').trim();
          const hasExplicitSkeleton = /^NodePath\(\s*"[^"]+"\s*\)$/.test(skelProp);
          if (!hasExplicitSkeleton) {
            findings.push({
              severity: 'error',
              code: 'FC-GODOT47-MIGRATION',
              file: `${rel}:${sec.line}`,
              rule: 'A8',
              detail: `Skinned MeshInstance3D '${nodeName}' must set explicit skeleton = NodePath("..") for Godot 4.7 compatibility`,
              autoFixable: true,
              nodePath: path,
            });
          }
        }
      }
      continue;
    }

    if (lower.endsWith('.gd')) {
      gdChecked++;
      const text = readFileSync(full, 'utf8');
      const lines = text.split(/\r?\n/);
      const codeLines = lines.map(stripGdComment);
      const strippedFull = codeLines.join('\n');

      // 1. FC-SOFTBODY-THREAD in GDScript
      if (usesThreadedPhysics3d) {
        codeLines.forEach((line, idx) => {
          if (/\bSoftBody3D\b/.test(line) && (/\bextends\s+SoftBody3D\b/.test(line) || /\bSoftBody3D\.new\s*\(/.test(line))) {
            findings.push({
              severity: 'error',
              code: 'FC-SOFTBODY-THREAD',
              file: `${rel}:${idx + 1}`,
              detail: 'SoftBody3D instantiated/extended while physics/3d/run_on_separate_thread=true (godot#126053)',
              autoFixable: false,
            });
          }
        });
      }

      // 2. FC-NEG-COLLIDER-SCALE in GDScript (on scripts extending collider/body nodes)
      const extendsCollider = /^\s*extends\s+(CollisionObject3D|CollisionShape3D|CharacterBody3D|StaticBody3D|RigidBody3D|AnimatableBody3D|Area3D)\b/m.test(
        strippedFull,
      );
      if (extendsCollider) {
        codeLines.forEach((line, idx) => {
          const vecM = line.match(/\bscale\s*=\s*(Vector3\([^)]+\))/);
          if (vecM) {
            const sc = parseVec3(vecM[1]);
            if (sc && (sc[0] <= 0 || sc[1] <= 0 || sc[2] <= 0)) {
              findings.push({
                severity: 'error',
                code: 'FC-NEG-COLLIDER-SCALE',
                file: `${rel}:${idx + 1}`,
                detail: `Collider script assigns non-positive scale ${vecM[1]} (godot#126151)`,
                autoFixable: false,
              });
            }
          }
          const axisM = line.match(/\bscale\.[xyz]\s*=\s*([+-]?[\d.]+)/);
          if (axisM && Number(axisM[1]) <= 0) {
            findings.push({
              severity: 'error',
              code: 'FC-NEG-COLLIDER-SCALE',
              file: `${rel}:${idx + 1}`,
              detail: `Collider script assigns non-positive axis scale (${line.trim()}) (godot#126151)`,
              autoFixable: false,
            });
          }
        });
      }

      // 3. FC-ALLOW-FLOAT-COLLIDER in GDScript
      const isScriptForbiddenAllow =
        /^\s*extends\s+(CollisionShape3D|Area3D)\b/m.test(strippedFull) ||
        /\badd_to_group\(\s*["']wishsmith_entity["']\s*\)/.test(strippedFull);
      codeLines.forEach((line, idx) => {
        if (
          isScriptForbiddenAllow &&
          (/\bset_meta\(\s*["'](?:allow_float|allow_buried)["']\s*,\s*true\s*\)/.test(line) ||
            /\badd_to_group\(\s*["'](?:allow_float|allow_buried)["']\s*\)/.test(line))
        ) {
          findings.push({
            severity: 'error',
            code: 'FC-ALLOW-FLOAT-COLLIDER',
            file: `${rel}:${idx + 1}`,
            detail: `Disallowed allow_float/allow_buried attached to CollisionShape3D / Area3D / wishsmith_entity (${line.trim()})`,
            autoFixable: false,
          });
        } else if (
          /\b(?:collider|collision_shape|shape_node|area|hitbox|hurtbox|trigger|wishsmith_entity)\w*\.(?:set_meta|add_to_group)\(\s*["'](?:allow_float|allow_buried)["']/.test(
            line,
          )
        ) {
          findings.push({
            severity: 'error',
            code: 'FC-ALLOW-FLOAT-COLLIDER',
            file: `${rel}:${idx + 1}`,
            detail: `Disallowed allow_float/allow_buried attached to collider/Area3D/wishsmith_entity variable (${line.trim()})`,
            autoFixable: false,
          });
        }
      });

      // 4. FC-HEADLESS-VIEWPORT-GUARD: unguarded [1280, 720] viewport clamp
      const hasHeadlessCheckInFile = /DisplayServer\.get_name\(\)\s*(?:==|!=)\s*["']headless["']/.test(strippedFull);
      codeLines.forEach((line, idx) => {
        const has1280x720 =
          /Vector2i?\(\s*1280\s*,\s*720\s*\)/.test(line) || /\[\s*1280\s*,\s*720\s*\]/.test(line);
        const isViewportClamp =
          /\b(?:window_set_size|content_scale_size|set_content_scale_size|get_window\(\)\.size|get_viewport\(\)\.size|viewport_size|window_size)\b/.test(
            line,
          );
        if (has1280x720 && isViewportClamp) {
          // Check nearby context (up to 10 lines above) for DisplayServer.get_name() == "headless" guard
          const ctxStart = Math.max(0, idx - 10);
          const ctxWindow = codeLines.slice(ctxStart, idx + 1).join('\n');
          const guardedNearby = /DisplayServer\.get_name\(\)\s*(?:==|!=)\s*["']headless["']/.test(ctxWindow);
          if (!guardedNearby && !hasHeadlessCheckInFile) {
            findings.push({
              severity: 'error',
              code: 'FC-HEADLESS-VIEWPORT-GUARD',
              file: `${rel}:${idx + 1}`,
              detail: 'Unguarded [1280, 720] viewport clamp must check DisplayServer.get_name() == "headless" before resizing',
              autoFixable: false,
            });
          }
        }
      });

      // 5a. FC-GODOT47-MIGRATION (A5/A6): flag `.device == 0` input checks
      codeLines.forEach((line, idx) => {
        if (/\.device\s*==\s*0\b/.test(line)) {
          const ctxWindow = codeLines.slice(Math.max(0, idx - 3), idx + 1).join('\n');
          const hasExplicitInputType =
            /\bInputEventJoypadButton\b|\bInputEventJoypadMotion\b|\bDEVICE_ID_KEYBOARD\b/.test(ctxWindow);
          if (!hasExplicitInputType) {
            findings.push({
              severity: 'error',
              code: 'FC-GODOT47-MIGRATION',
              file: `${rel}:${idx + 1}`,
              rule: 'A5',
              detail: 'Bare `.device == 0` input check breaks under Godot 4.7 keyboard/joypad device separation; guard with InputEventJoypadButton or DEVICE_ID_KEYBOARD',
              autoFixable: false,
            });
          }
        }
      });

      // 5c. FC-GODOT47-MIGRATION (A8): procedural skinned MeshInstance3D must set explicit skeleton = NodePath("..")
      const createsProceduralSkin =
        /\bMeshInstance3D\.new\s*\(/.test(strippedFull) &&
        (/\.\s*skin\s*=/.test(strippedFull) || /\bSkin\.new\s*\(/.test(strippedFull));
      if (createsProceduralSkin) {
        const setsExplicitSkeleton = /\.\s*skeleton\s*=\s*NodePath\(\s*["']\.\.["']\s*\)/.test(strippedFull);
        if (!setsExplicitSkeleton) {
          findings.push({
            severity: 'error',
            code: 'FC-GODOT47-MIGRATION',
            file: rel,
            rule: 'A8',
            detail: 'Procedural skinned MeshInstance3D must explicitly assign `.skeleton = NodePath("..")` for Godot 4.7 Skin binding',
            autoFixable: true,
          });
        }
      }

      // 5d. FC-GODOT47-MIGRATION (A11): flag region_use_async_iterations = true
      codeLines.forEach((line, idx) => {
        if (/\bregion_use_async_iterations\s*=\s*true\b/.test(line)) {
          findings.push({
            severity: 'error',
            code: 'FC-GODOT47-MIGRATION',
            file: `${rel}:${idx + 1}`,
            rule: 'A11',
            detail: 'region_use_async_iterations = true breaks deterministic headless RLVR navigation stepping in Godot 4.7; set to false',
            autoFixable: true,
          });
        }
      });
    }
  }

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: { tscnChecked, gdChecked },
  };
}

/**
 * 6. THREE-R187-AUTOFIX:
 * Deterministic Three.js r186 -> r187 migration autofixer:
 *   - PCFSoftShadowMap -> PCFShadowMap
 *   - PostProcessing -> RenderPipeline
 *   - new THREE.Clock() -> new THREE.Timer()
 *   - renderer.renderAsync(...) -> await renderer.init(); renderer.render(...)
 */
export function autofixThreeR187Source(sourceText, fileRel = 'index.html') {
  let next = String(sourceText ?? '');
  const fixes = [];

  // 1. PCFSoftShadowMap -> PCFShadowMap
  if (/\bPCFSoftShadowMap\b/.test(next)) {
    let count = 0;
    next = next.replace(/\bPCFSoftShadowMap\b/g, () => {
      count++;
      return 'PCFShadowMap';
    });
    fixes.push({
      code: 'THREE-R187-AUTOFIX',
      rule: 'PCFSoftShadowMap',
      file: fileRel,
      count,
      detail: `Rewrote PCFSoftShadowMap -> PCFShadowMap (${count} occurrence${count === 1 ? '' : 's'})`,
    });
  }

  // 2. PostProcessing -> RenderPipeline
  if (/\bPostProcessing\b/.test(next)) {
    let count = 0;
    next = next.replace(/\bPostProcessing\b/g, () => {
      count++;
      return 'RenderPipeline';
    });
    fixes.push({
      code: 'THREE-R187-AUTOFIX',
      rule: 'PostProcessing',
      file: fileRel,
      count,
      detail: `Rewrote PostProcessing -> RenderPipeline (${count} occurrence${count === 1 ? '' : 's'})`,
    });
  }

  // 3. new THREE.Clock(...) -> new THREE.Timer()
  const clockRx = /\bnew\s+THREE\.Clock\s*\([^)]*\)/g;
  if (clockRx.test(next)) {
    let count = 0;
    clockRx.lastIndex = 0;
    next = next.replace(clockRx, () => {
      count++;
      return 'new THREE.Timer()';
    });
    fixes.push({
      code: 'THREE-R187-AUTOFIX',
      rule: 'THREE.Clock',
      file: fileRel,
      count,
      detail: `Rewrote new THREE.Clock() -> new THREE.Timer() (${count} occurrence${count === 1 ? '' : 's'})`,
    });
  }

  // 4. [await] <renderer>.renderAsync(args) -> await <renderer>.init(); <renderer>.render(args)
  const renderAsyncRx = /(?:\bawait\s+)?([A-Za-z_$][A-Za-z0-9_$.]*)\.renderAsync\s*\(([^)]*)\)/g;
  if (renderAsyncRx.test(next)) {
    let count = 0;
    renderAsyncRx.lastIndex = 0;
    next = next.replace(renderAsyncRx, (_full, receiver, argsStr) => {
      count++;
      return `await ${receiver}.init(); ${receiver}.render(${argsStr})`;
    });
    fixes.push({
      code: 'THREE-R187-AUTOFIX',
      rule: 'renderAsync',
      file: fileRel,
      count,
      detail: `Rewrote .renderAsync(...) -> await renderer.init(); renderer.render(...) (${count} occurrence${count === 1 ? '' : 's'})`,
    });
  }

  return {
    text: next,
    changed: fixes.length > 0,
    fixes,
  };
}

export function detectThreeR187Deprecations(sourceText, fileRel = 'index.html') {
  const res = autofixThreeR187Source(sourceText, fileRel);
  return res.fixes.map((fx) => ({
    severity: 'warn',
    code: 'THREE-R187-AUTOFIX',
    file: fileRel,
    rule: fx.rule,
    detail: `Deprecated Three.js r186 API detected (${fx.detail})`,
    autoFixable: true,
  }));
}

export function autofixThreeR187InProject(projectDir, apply = false) {
  const absDir = resolve(projectDir);
  const fixes = [];
  for (const full of walkProjectFiles(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    if (VENDOR_JS_RX.test(rel)) continue;
    if (!/\.(?:js|mjs|ts|html|htm)$/i.test(rel)) continue;
    const orig = readFileSync(full, 'utf8');
    const res = autofixThreeR187Source(orig, rel);
    if (res.changed) {
      fixes.push(...res.fixes);
      if (apply) {
        writeFileSync(full, res.text, 'utf8');
      }
    }
  }
  return fixes;
}

export function runGodot47AndThree187Gates(projectDir, opts = {}) {
  const absDir = resolve(projectDir);
  const findings = [];
  const gdRes = runGodot47Gates(absDir);
  findings.push(...gdRes.findings);

  let threeFilesChecked = 0;
  for (const full of walkProjectFiles(absDir)) {
    const rel = relative(absDir, full).replace(/\\/g, '/');
    if (VENDOR_JS_RX.test(rel)) continue;
    if (!/\.(?:js|mjs|html|htm)$/i.test(rel)) continue;
    threeFilesChecked++;
    const src = readFileSync(full, 'utf8');
    const threeFindings = detectThreeR187Deprecations(src, rel);
    if (opts.strictThreeR187) {
      for (const tf of threeFindings) tf.severity = 'error';
    }
    findings.push(...threeFindings);
  }

  return {
    ok: findings.every((f) => f.severity !== 'error'),
    findings,
    stats: {
      ...gdRes.stats,
      threeFilesChecked,
    },
  };
}

export function runSelfTest() {
  const tmp = mkdtempSync(join(tmpdir(), 'ws-dk-g47-three187-'));
  try {
    // 1. FC-SOFTBODY-THREAD
    const softBadDir = join(tmp, 'soft_bad');
    mkdirSync(join(softBadDir, 'scenes'), { recursive: true });
    writeFileSync(
      join(softBadDir, 'project.godot'),
      'config_version=5\n[physics]\n3d/run_on_separate_thread=true\n',
    );
    writeFileSync(
      join(softBadDir, 'scenes', 'main.tscn'),
      '[gd_scene format=3 uid="uid://softbad"]\n[node name="Root" type="Node3D"]\n[node name="Flag" type="SoftBody3D" parent="."]\n',
    );
    const softBad = runGodot47Gates(softBadDir);
    assert.equal(softBad.ok, false);
    assert.ok(softBad.findings.some((f) => f.code === 'FC-SOFTBODY-THREAD'));

    // 2. FC-NEG-COLLIDER-SCALE (ancestor negative scale + direct negative scale)
    const scaleBadDir = join(tmp, 'scale_bad');
    mkdirSync(join(scaleBadDir, 'scenes'), { recursive: true });
    writeFileSync(join(scaleBadDir, 'project.godot'), 'config_version=5\n');
    writeFileSync(
      join(scaleBadDir, 'scenes', 'main.tscn'),
      [
        '[gd_scene format=3 uid="uid://scalebad"]',
        '[node name="Root" type="Node3D"]',
        '[node name="MirroredPivot" type="Node3D" parent="."]',
        'scale = Vector3(-1, 1, 1)',
        '[node name="Hero" type="CharacterBody3D" parent="MirroredPivot"]',
        '[node name="BodyShape" type="CollisionShape3D" parent="MirroredPivot/Hero"]',
      ].join('\n'),
    );
    const scaleBad = runGodot47Gates(scaleBadDir);
    assert.equal(scaleBad.ok, false);
    const scaleHits = scaleBad.findings.filter((f) => f.code === 'FC-NEG-COLLIDER-SCALE');
    assert.ok(scaleHits.length >= 2, `Expected >=2 ancestor negative scale findings, got ${scaleHits.length}`);

    // 3. FC-ALLOW-FLOAT-COLLIDER
    const allowBadDir = join(tmp, 'allow_bad');
    mkdirSync(join(allowBadDir, 'scenes'), { recursive: true });
    writeFileSync(join(allowBadDir, 'project.godot'), 'config_version=5\n');
    writeFileSync(
      join(allowBadDir, 'scenes', 'main.tscn'),
      [
        '[gd_scene format=3 uid="uid://allowbad"]',
        '[node name="Root" type="Node3D"]',
        '[node name="HitShape" type="CollisionShape3D" parent="."]',
        'metadata/allow_float = true',
        '[node name="Trigger" type="Area3D" parent="." groups=["allow_buried"]]',
        '[node name="Critter" type="Node3D" parent="." groups=["wishsmith_entity"]]',
        'metadata/allow_float = true',
        '[node name="CloudDecor" type="MeshInstance3D" parent="."]',
        'metadata/allow_float = true',
      ].join('\n'),
    );
    const allowBad = runGodot47Gates(allowBadDir);
    assert.equal(allowBad.ok, false);
    assert.equal(allowBad.findings.filter((f) => f.code === 'FC-ALLOW-FLOAT-COLLIDER').length, 3);

    // 4. FC-HEADLESS-VIEWPORT-GUARD + 960x540 HUD non-overlap helper
    const vpBadDir = join(tmp, 'vp_bad');
    mkdirSync(join(vpBadDir, 'scripts'), { recursive: true });
    writeFileSync(join(vpBadDir, 'project.godot'), 'config_version=5\n');
    writeFileSync(
      join(vpBadDir, 'scripts', 'main.gd'),
      'extends Node\nfunc _ready():\n\tDisplayServer.window_set_size(Vector2i(1280, 720))\n',
    );
    const vpBad = runGodot47Gates(vpBadDir);
    assert.equal(vpBad.ok, false);
    assert.ok(vpBad.findings.some((f) => f.code === 'FC-HEADLESS-VIEWPORT-GUARD'));

    const vpGoodDir = join(tmp, 'vp_good');
    mkdirSync(join(vpGoodDir, 'scripts'), { recursive: true });
    writeFileSync(join(vpGoodDir, 'project.godot'), 'config_version=5\n');
    writeFileSync(
      join(vpGoodDir, 'scripts', 'main.gd'),
      'extends Node\nfunc _ready():\n\tif DisplayServer.get_name() == "headless":\n\t\treturn\n\tDisplayServer.window_set_size(Vector2i(1280, 720))\n',
    );
    const vpGood = runGodot47Gates(vpGoodDir);
    assert.equal(vpGood.ok, true, JSON.stringify(vpGood.findings));

    const hudGood = checkHud960x540NonOverlap([
      { id: 'score', x: 16, y: 16, w: 180, h: 40 },
      { id: 'timer', x: 760, y: 16, w: 180, h: 40 },
      { id: 'hint', x: 240, y: 488, w: 480, h: 36 },
    ]);
    assert.equal(hudGood.ok, true);

    const hudBad = checkHud960x540NonOverlap([
      { id: 'score', x: 16, y: 16, w: 200, h: 48 },
      { id: 'combo', x: 180, y: 24, w: 160, h: 48 },
      { id: 'offscreen', x: 880, y: 16, w: 140, h: 40 },
    ]);
    assert.equal(hudBad.ok, false);
    assert.equal(hudBad.overlaps.length, 1);
    assert.equal(hudBad.clipped.length, 1);

    // 5. FC-GODOT47-MIGRATION (A5–A11)
    assert.equal(isValidGodot47SceneHeader('[gd_scene format=3 uid="uid://nolsteps"]'), true);
    assert.equal(isValidGodot47SceneHeader('[gd_scene load_steps=4 format=3 uid="uid://withsteps"]'), true);

    const migBadDir = join(tmp, 'mig_bad');
    mkdirSync(join(migBadDir, 'scripts'), { recursive: true });
    mkdirSync(join(migBadDir, 'scenes'), { recursive: true });
    writeFileSync(
      join(migBadDir, 'project.godot'),
      'config_version=5\n[navigation]\n3d/region_use_async_iterations=true\n',
    );
    // Omitted load_steps must NOT trigger any error, while missing skeleton on skinned mesh MUST trigger A8
    writeFileSync(
      join(migBadDir, 'scenes', 'main.tscn'),
      [
        '[gd_scene format=3 uid="uid://g47cleanheader"]',
        '[sub_resource type="Skin" id="Skin_1"]',
        '[node name="Root" type="Node3D"]',
        '[node name="Skel" type="Skeleton3D" parent="."]',
        '[node name="CharMesh" type="MeshInstance3D" parent="Skel"]',
        'skin = SubResource("Skin_1")',
      ].join('\n'),
    );
    writeFileSync(
      join(migBadDir, 'scripts', 'input_and_skin.gd'),
      [
        'extends Node3D',
        'func _input(event):',
        '\tif event.device == 0:',
        '\t\tpass',
        'func _build_mesh(skel: Skeleton3D):',
        '\tvar mi := MeshInstance3D.new()',
        '\tmi.skin = Skin.new()',
        '\tskel.add_child(mi)',
      ].join('\n'),
    );
    const migBad = runGodot47Gates(migBadDir);
    assert.equal(migBad.ok, false);
    const migRules = new Set(migBad.findings.filter((f) => f.code === 'FC-GODOT47-MIGRATION').map((f) => f.rule));
    assert.ok(migRules.has('A5'), 'Expected A5 .device == 0 finding');
    assert.ok(migRules.has('A8'), 'Expected A8 missing skeleton = NodePath("..") finding');
    assert.ok(migRules.has('A11'), 'Expected A11 region_use_async_iterations finding');

    // Clean Godot 4.7 project passes all checks (incl. omitted load_steps, InputEventJoypadButton, skeleton=NodePath(".."), async=false)
    const migGoodDir = join(tmp, 'mig_good');
    mkdirSync(join(migGoodDir, 'scripts'), { recursive: true });
    mkdirSync(join(migGoodDir, 'scenes'), { recursive: true });
    writeFileSync(
      join(migGoodDir, 'project.godot'),
      'config_version=5\n[navigation]\n3d/region_use_async_iterations=false\n',
    );
    writeFileSync(
      join(migGoodDir, 'scenes', 'main.tscn'),
      [
        '[gd_scene format=3 uid="uid://g47goodheader"]',
        '[sub_resource type="Skin" id="Skin_1"]',
        '[node name="Root" type="Node3D"]',
        '[node name="Skel" type="Skeleton3D" parent="."]',
        '[node name="CharMesh" type="MeshInstance3D" parent="Skel"]',
        'skin = SubResource("Skin_1")',
        'skeleton = NodePath("..")',
      ].join('\n'),
    );
    writeFileSync(
      join(migGoodDir, 'scripts', 'input_and_skin.gd'),
      [
        'extends Node3D',
        'func _input(event):',
        '\tif event is InputEventJoypadButton and event.device == 0:',
        '\t\tpass',
        'func _build_mesh(skel: Skeleton3D):',
        '\tvar mi := MeshInstance3D.new()',
        '\tmi.skin = Skin.new()',
        '\tmi.skeleton = NodePath("..")',
        '\tskel.add_child(mi)',
      ].join('\n'),
    );
    const migGood = runGodot47Gates(migGoodDir);
    assert.equal(migGood.ok, true, `Clean Godot 4.7 project failed: ${JSON.stringify(migGood.findings)}`);

    // 6. THREE-R187-AUTOFIX
    const oldThree = [
      'import { PostProcessing } from "three/webgpu";',
      'renderer.shadowMap.type = THREE.PCFSoftShadowMap;',
      'const pp = new PostProcessing(renderer);',
      'const clock = new THREE.Clock();',
      'await renderer.renderAsync(scene, camera);',
    ].join('\n');
    const fixedThree = autofixThreeR187Source(oldThree, 'main.js');
    assert.equal(fixedThree.changed, true);
    assert.equal(fixedThree.fixes.length, 4);
    assert.ok(fixedThree.text.includes('THREE.PCFShadowMap'));
    assert.ok(!fixedThree.text.includes('PCFSoftShadowMap'));
    assert.ok(fixedThree.text.includes('new RenderPipeline(renderer)'));
    assert.ok(!fixedThree.text.includes('PostProcessing'));
    assert.ok(fixedThree.text.includes('new THREE.Timer()'));
    assert.ok(!fixedThree.text.includes('THREE.Clock'));
    assert.ok(fixedThree.text.includes('await renderer.init(); renderer.render(scene, camera);'));
    assert.ok(!fixedThree.text.includes('renderAsync'));
    // Idempotency check
    const secondPass = autofixThreeR187Source(fixedThree.text, 'main.js');
    assert.equal(secondPass.changed, false);

    console.log(
      JSON.stringify({
        ok: true,
        test: 'doubt_kit_godot47_and_three187_gates_selftest',
        gates_verified: [
          'FC-SOFTBODY-THREAD',
          'FC-NEG-COLLIDER-SCALE',
          'FC-ALLOW-FLOAT-COLLIDER',
          'FC-HEADLESS-VIEWPORT-GUARD',
          'HUD-960x540-NON-OVERLAP',
          'FC-GODOT47-MIGRATION',
          'THREE-R187-AUTOFIX',
        ],
        three_r187_rules_rewritten: fixedThree.fixes.map((f) => f.rule),
      }),
    );
    return true;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    runSelfTest();
    process.exit(0);
  }
  const target = args.find((a) => !a.startsWith('-'));
  if (!target) {
    console.error('Usage: node doubt-kit/gatekeeper/godot47_and_three187_gates.mjs --self-test | <project-dir> [--fix-three] [--json]');
    process.exit(2);
  }
  const fixThree = args.includes('--fix-three');
  const jsonFlag = args.includes('--json');
  const fixes = fixThree ? autofixThreeR187InProject(target, true) : [];
  const res = runGodot47AndThree187Gates(target);
  if (jsonFlag) {
    console.log(JSON.stringify({ ...res, threeFixesApplied: fixes }, null, 2));
  } else {
    for (const f of res.findings) {
      console.log(`${f.code} [${f.severity}] ${f.file} ${f.detail}`);
    }
    console.log(`GODOT47_THREE187_GATES ok=${res.ok} findings=${res.findings.length} threeFixes=${fixes.length}`);
  }
  process.exit(res.ok ? 0 : 1);
}
