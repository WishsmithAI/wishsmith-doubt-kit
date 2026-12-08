// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { parseProjectInputActions, resolveClosestInputAction, walkFiles } from '../../float-check/checks/static_checks.mjs';

export function fixGdscriptsInProject(absDir, apply = false) {
  const fixes = [];
  const files = walkFiles(absDir).filter((f) => f.endsWith('.gd'));
  const projPath = join(absDir, 'project.godot');
  const definedInputActions = existsSync(projPath) ? parseProjectInputActions(readFileSync(projPath, 'utf8')) : new Set();
  for (const fp of files) {
    const t = readFileSync(fp, 'utf8');
    for (const m of t.matchAll(/InputMap\.add_action\(\s*["']([^"']+)["']\s*\)/g)) {
      definedInputActions.add(m[1]);
    }
  }
  const hasProjectInputMap = definedInputActions.size > 0;

  for (const fullPath of files) {
    const rel = relative(absDir, fullPath).replace(/\\/g, '/');
    const orig = readFileSync(fullPath, 'utf8');
    const lines = orig.split(/\r?\n/);
    const extendsCharBody = /^\s*extends\s+CharacterBody(?:2D|3D)\b/m.test(orig);
    let changed = false;
    const outLines = [];

    lines.forEach((line, idx) => {
      let next = line;
      const ln = idx + 1;

      if (extendsCharBody && /^(\s*)(?:@export\s+)?var\s+velocity\b/.test(next)) {
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'removed duplicate var velocity declaration on CharacterBody (built-in in Godot 4)' });
        changed = true;
        return;
      }

      if (/^(\s*)extends\s+Spatial\b/.test(next)) {
        next = next.replace(/^(\s*)extends\s+Spatial\b/, '$1extends Node3D');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded extends Spatial -> extends Node3D' });
        changed = true;
      } else if (/^(\s*)extends\s+KinematicBody2D\b/.test(next)) {
        next = next.replace(/^(\s*)extends\s+KinematicBody2D\b/, '$1extends CharacterBody2D');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded extends KinematicBody2D -> extends CharacterBody2D' });
        changed = true;
      } else if (/^(\s*)extends\s+KinematicBody\b/.test(next)) {
        next = next.replace(/^(\s*)extends\s+KinematicBody\b/, '$1extends CharacterBody3D');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded extends KinematicBody -> extends CharacterBody3D' });
        changed = true;
      } else if (/^(\s*)extends\s+RigidBody\b/.test(next)) {
        next = next.replace(/^(\s*)extends\s+RigidBody\b/, '$1extends RigidBody3D');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded extends RigidBody -> extends RigidBody3D' });
        changed = true;
      }

      if (/^(\s*)export\s+var\b/.test(next)) {
        next = next.replace(/^(\s*)export\s+var\b/, '$1@export var');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded export var -> @export var' });
        changed = true;
      }
      if (/^(\s*)onready\s+var\b/.test(next)) {
        next = next.replace(/^(\s*)onready\s+var\b/, '$1@onready var');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded onready var -> @onready var' });
        changed = true;
      }

      const masSnapMatch = next.match(/^(\s*)(?:[A-Za-z0-9_]+\s*=\s*)?move_and_slide_with_snap\(\s*([^,)]+)[^)]*\)/);
      if (masSnapMatch) {
        const indent = masSnapMatch[1];
        const velExpr = masSnapMatch[2].trim();
        if (velExpr !== 'velocity') outLines.push(`${indent}velocity = ${velExpr}`);
        outLines.push(`${indent}move_and_slide()`);
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded Godot 3 move_and_slide_with_snap(...) -> move_and_slide()' });
        changed = true;
        return;
      }

      const masMatch = next.match(/^(\s*)(?:[A-Za-z0-9_]+\s*=\s*)?move_and_slide\(\s*([^,)]+)(?:\s*,\s*[^)]+)?\)/);
      if (masMatch) {
        const indent = masMatch[1];
        const velExpr = masMatch[2].trim();
        if (velExpr !== 'velocity') outLines.push(`${indent}velocity = ${velExpr}`);
        outLines.push(`${indent}move_and_slide()`);
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded Godot 3 move_and_slide(args) -> velocity + move_and_slide()' });
        changed = true;
        return;
      }

      if (/\b(BUTTON_LEFT|BUTTON_RIGHT|BUTTON_MIDDLE)\b/.test(next)) {
        next = next.replace(/\b(BUTTON_LEFT|BUTTON_RIGHT|BUTTON_MIDDLE)\b/g, 'MOUSE_$1');
        fixes.push({ code: 'FIX-GD-01', file: `${rel}:${ln}`, detail: 'upgraded Godot 3 BUTTON_* constant -> MOUSE_BUTTON_*' });
        changed = true;
      }

      // FIX-GD-INPUT-01: Repair undefined InputMap action typos (e.g. move_backward -> move_back) when project.godot defines the real action
      if (hasProjectInputMap && !next.trim().startsWith('#') && /\bInput\.(?:is_action_pressed|is_action_just_pressed|is_action_just_released|get_action_strength|get_axis|get_vector)\(/.test(next)) {
        next = next.replace(/(["'])([A-Za-z0-9_.-]+)\1/g, (full, q, actName) => {
          if (actName.startsWith('ui_') || definedInputActions.has(actName)) return full;
          const suggestion = resolveClosestInputAction(actName, definedInputActions);
          if (!suggestion) return full;
          fixes.push({ code: 'FIX-GD-INPUT-01', file: `${rel}:${ln}`, detail: `repaired undefined InputMap action '${actName}' -> '${suggestion}'` });
          changed = true;
          return `${q}${suggestion}${q}`;
        });
      }

      // FIX-ANIM-01: Guard bare `$AnimationPlayer.play("...")` against missing node / missing animation crash!
      const animMatch = next.match(/^(\s*)\$AnimationPlayer\.play\(\s*(["'])([^"']+)\2\s*\)\s*$/);
      if (animMatch) {
        const [, indent, q, animName] = animMatch;
        outLines.push(`${indent}var _ws_ap := get_node_or_null("AnimationPlayer") as AnimationPlayer`);
        outLines.push(`${indent}if _ws_ap != null and _ws_ap.has_animation(${q}${animName}${q}):`);
        outLines.push(`${indent}\t_ws_ap.play(${q}${animName}${q})`);
        fixes.push({ code: 'FIX-ANIM-01', file: `${rel}:${ln}`, detail: `guarded bare $AnimationPlayer.play(${q}${animName}${q}) with null + has_animation() check` });
        changed = true;
        return;
      }

      outLines.push(next);
    });

    // FIX-GD-CACHE-01: Append _exit_tree() cleanup when a script uses a static GLB/GLTF cache dictionary without freeing cached nodes
    const staticCacheMatch = orig.match(/^\s*static\s+var\s+([A-Za-z0-9_]*cache[A-Za-z0-9_]*)\b[^\n]*(?:Dictionary|\{\s*\})/mi);
    if (staticCacheMatch && /\b(?:GLTFDocument|GLTFState|\.glb)\b/i.test(orig) && !/^\s*func\s+_exit_tree\s*\(/m.test(orig)) {
      const cvar = staticCacheMatch[1];
      outLines.push('');
      outLines.push('func _exit_tree() -> void:');
      outLines.push(`\tfor _ws_cached in ${cvar}.values():`);
      outLines.push('\t\tif _ws_cached is Node and is_instance_valid(_ws_cached):');
      outLines.push('\t\t\t_ws_cached.free()');
      outLines.push(`\t${cvar}.clear()`);
      fixes.push({ code: 'FIX-GD-CACHE-01', file: rel, detail: `added _exit_tree() cleanup for static GLB cache '${cvar}'` });
      changed = true;
    }

    if (changed && apply) {
      writeFileSync(fullPath, outLines.join('\n'), 'utf8');
    }
  }

  return fixes;
}
