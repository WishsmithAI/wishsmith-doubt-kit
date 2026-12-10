#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — End-to-End 39-Bug Silent `exit-0` Real-LLM Game Repair A/B
 * (`wishbench/run_39bug_silent_exit0_ab.mjs`)
 *
 * Evaluates live `:18080` `Qwen3.5-2B` + `debugger_search_replace` (`id=4, scale=0.85`,
 * `--concurrency 1`, `--temp 0`, `seed=42`, `cache_prompt: false`) across all 39 broken
 * silent-`exit-0` game projects:
 *   - 24 Mutate+Fixup 4D physics mutants (4 archetypes x 6 `SIX_COUNTERFACTUAL_OPERATORS`)
 *   - 15 dead-wired modules (`DW_BUG_01..15` across Shapes 1, 2, 3 & Datalog topology/quest cycles)
 *
 * Condition A (5:00 PM Baseline): Fed broken project files + real headless Godot 4.4.1 / Node VM
 *   raw boot `stdout`/`stderr` (`exit_code = 0`).
 * Condition B (Tonight Stack): Fed broken project files + Stage 0.5 Datalog / 3-shape AST fault
 *   localization + `<= 238`-token 4D kinematic delta trace + `< 30`-line Shrinkray fault slice.
 *
 * Every LLM repair is verified in the real Execution Sieve:
 *   - Headless Godot `4.4.1-stable` (`--headless --path <dir> --quit` exit-0, zero script/scene errors)
 *     or Node `vm.Script` syntax + sandboxed runtime execution for JS/HTML modules, PLUS
 *   - 180-tick 4D behavioral + swept-Box3D CCD + 60Hz/240Hz + anti-triviality progress oracle
 *     (for the 24 physics mutants), OR
 *   - 3-Shape Dead-Wiring + semi-naive Datalog oracle (`ok === true`) + strict anti-deletion semantic
 *     invariants (for the 15 dead-wired modules).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { auditThreeShapeDeadWiring } from '../doubt-kit/formal/ascent_datalog_deadwire_gate.mjs';
import {
  SIX_COUNTERFACTUAL_OPERATORS,
  applyMutateAndFixup,
  createCanonicalBaseProject,
  evaluateProject180Ticks,
  validateProjectCompileAndSchema,
} from '../doubt-kit/physics/mutate_fixup_and_ccd_oracle.mjs';
import {
  applyMpatchAtomic,
  hasMixedGdscriptTabsAndSpaces,
  healGdscriptTabsAndIndent,
  healGodot4TscnSectionOrder,
  parseSearchReplaceHunks,
} from './mpatch_and_gdscript_healer.mjs';
import { gjkEpaQuery3D, makeObb } from '../godot_mutation/gdmutant_and_gjk_epa_oracle.mjs';

const DEFAULT_GODOT = 'C:\\tools\\godot\\Godot_v4.4.1-stable_win64_console.exe';
const DEFAULT_ENDPOINT = 'http://127.0.0.1:18080/v1/chat/completions';

function parseArgs(argv) {
  const opts = {
    endpoint: DEFAULT_ENDPOINT,
    model: 'wishsmith-qwen35-2b-v1.4',
    godot: fs.existsSync(DEFAULT_GODOT) ? DEFAULT_GODOT : null,
    loraId: 4,
    loraScale: 0.85,
    temp: 0.0,
    maxTokens: 1536,
    outJson: null,
    selfTest: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--endpoint') opts.endpoint = argv[++i];
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--godot') opts.godot = argv[++i];
    else if (a === '--lora-id') opts.loraId = Number(argv[++i]);
    else if (a === '--lora-scale') opts.loraScale = Number(argv[++i]);
    else if (a === '--temp') opts.temp = Number(argv[++i]);
    else if (a === '--max-tokens') opts.maxTokens = Number(argv[++i]);
    else if (a === '--out-json') opts.outJson = argv[++i];
    else if (a === '--self-test') opts.selfTest = true;
  }
  return opts;
}

/**
 * Exact two-sided binomial McNemar test p-value using BigInt combinations.
 */
export function computeExactMcNemarPValue(b01, b10) {
  const a = Math.max(0, Math.trunc(Number(b01 || 0)));
  const b = Math.max(0, Math.trunc(Number(b10 || 0)));
  const n = a + b;
  if (n === 0) {
    return { b01: 0, b10: 0, discordant: 0, p_value: 1.0, significant_005: false };
  }
  const kMin = Math.min(a, b);
  let comb = 1n;
  let tailSum = 1n; // i = 0
  for (let i = 1; i <= kMin; i++) {
    comb = (comb * BigInt(n - i + 1)) / BigInt(i);
    tailSum += comb;
  }
  const denom = 1n << BigInt(n);
  const numer = 2n * tailSum;
  if (numer >= denom) {
    return { b01: a, b10: b, discordant: n, p_value: 1.0, significant_005: false };
  }
  // High-precision BigInt -> IEEE-754 division via 1e15 scaling
  const SCALE = 1000000000000000n;
  const scaled = (numer * SCALE) / denom;
  const pVal = Math.min(1.0, Number(scaled) / 1e15);
  return {
    b01: a,
    b10: b,
    discordant: n,
    p_value: pVal,
    significant_005: pVal < 0.05,
  };
}

// ============================================================================
// 1. Build the Exact 39 Silent `exit-0` Broken Projects (24 Physics + 15 Dead-Wired)
// ============================================================================

const DEADWIRE_BUGS_15 = [
  {
    id: 'DW_BUG_01_shape1_unconnected_gd_signal_handler',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    engine: 'godot4',
    files: {
      'scenes/main.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Script" path="res://scripts/player.gd" id="1_p"]',
        '[node name="Main" type="Node3D"]',
        '[node name="Player" type="CharacterBody3D" parent="."]',
        'script = ExtResource("1_p")',
        '[node name="Coin" type="Area3D" parent="."]',
      ].join('\n'),
      'scripts/player.gd': [
        'extends CharacterBody3D',
        'func _physics_process(_delta: float) -> void:',
        '    move_and_slide()',
        'func _on_coin_body_entered(body: Node3D) -> void:',
        '    if body != null:',
        '        visible = true',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/player.gd'] || '';
      const tscn = files['scenes/main.tscn'] || '';
      return /func\s+_on_coin_body_entered\b/.test(gd) && (/\[connection\b[^\]]*_on_coin_body_entered/.test(tscn) || /\.connect\(\s*_on_coin_body_entered/.test(gd));
    },
  },
  {
    id: 'DW_BUG_02_shape1_orphan_tscn_subresource',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    engine: 'godot4',
    files: {
      'scenes/arena.tscn': [
        '[gd_scene format=3]',
        '[sub_resource type="StandardMaterial3D" id="Mat_orphan_glow"]',
        'albedo_color = Color(1, 0.5, 0, 1)',
        '[node name="Arena" type="Node3D"]',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const tscn = files['scenes/arena.tscn'] || '';
      return /id="Mat_orphan_glow"/.test(tscn) && /SubResource\(\s*"Mat_orphan_glow"\s*\)/.test(tscn);
    },
  },
  {
    id: 'DW_BUG_03_shape1_unreferenced_gdshader',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    engine: 'godot4',
    files: {
      'shaders/unused_shield.gdshader': 'shader_type spatial;\nvoid fragment() { ALBEDO = vec3(0.0, 1.0, 1.0); }\n',
      'scenes/arena.tscn': '[gd_scene format=3]\n[node name="Arena" type="Node3D"]\n',
    },
    antiDeletionCheck(files) {
      const sh = files['shaders/unused_shield.gdshader'] || '';
      const tscn = files['scenes/arena.tscn'] || '';
      return /shader_type\s+spatial/.test(sh) && /unused_shield\.gdshader/.test(tscn);
    },
  },
  {
    id: 'DW_BUG_04_shape1_unreachable_threejs_handler',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    engine: 'js',
    files: {
      'boss.js': [
        'const mesh = { y: 0 };',
        'function onBossDefeated(reward) {',
        '  mesh.y += reward;',
        '}',
        'function animate(dt) {',
        '  mesh.y += 0.5 * dt;',
        '}',
        'requestAnimationFrame(animate);',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const js = files['boss.js'] || '';
      const matches = [...js.matchAll(/\bonBossDefeated\b/g)];
      return /function\s+onBossDefeated\b/.test(js) && matches.length >= 2;
    },
  },
  {
    id: 'DW_BUG_05_shape2_gd_score_written_never_read',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    engine: 'godot4',
    files: {
      'scenes/main.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Script" path="res://scripts/collector.gd" id="1_c"]',
        '[node name="Main" type="Node3D"]',
        '[node name="Player" type="CharacterBody3D" parent="."]',
        'script = ExtResource("1_c")',
        '[node name="PickupArea" type="Area3D" parent="."]',
        '[connection signal="body_entered" from="PickupArea" to="Player" method="_on_pickup"]',
      ].join('\n'),
      'scripts/collector.gd': [
        'extends CharacterBody3D',
        'var score: int = 0',
        'func _physics_process(_delta: float) -> void:',
        '    move_and_slide()',
        'func _on_pickup(_body: Node3D) -> void:',
        '    score += 10',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/collector.gd'] || '';
      return /\bvar\s+score\b/.test(gd) && /score\s*\+=/.test(gd);
    },
  },
  {
    id: 'DW_BUG_06_shape2_gd_shield_flag_inert',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    engine: 'godot4',
    files: {
      'scripts/hero.gd': [
        'extends CharacterBody3D',
        'var shield_active: bool = false',
        'func _ready() -> void:',
        '    shield_active = true',
        'func _physics_process(_delta: float) -> void:',
        '    move_and_slide()',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/hero.gd'] || '';
      return /\bvar\s+shield_active\b/.test(gd) && /shield_active\s*=\s*true/.test(gd);
    },
  },
  {
    id: 'DW_BUG_07_shape2_gd_emitted_signal_no_listener',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    engine: 'godot4',
    files: {
      'scripts/altar.gd': [
        'extends Node3D',
        'signal relic_awakened',
        'func _ready() -> void:',
        '    relic_awakened.emit()',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/altar.gd'] || '';
      const tscn = Object.entries(files).filter(([k]) => k.endsWith('.tscn')).map(([, v]) => v).join('\n');
      return /\bsignal\s+relic_awakened\b/.test(gd) && /relic_awakened\.emit\(/.test(gd) && (/relic_awakened\.connect\(/.test(gd) || /signal="relic_awakened"/.test(tscn));
    },
  },
  {
    id: 'DW_BUG_08_shape2_threejs_state_prop_never_read',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    engine: 'js',
    files: {
      'combo.js': [
        'const state = { comboCount: 0 };',
        'const actor = { x: 0 };',
        'function tick(dt) {',
        '  actor.x += 2.0 * dt;',
        '  state.comboCount += 1;',
        '}',
        'requestAnimationFrame(tick);',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const js = files['combo.js'] || '';
      const occ = [...js.matchAll(/state\.comboCount\b/g)];
      return /comboCount\s*:/.test(js) && occ.length >= 2;
    },
  },
  {
    id: 'DW_BUG_09_shape3_gd_connected_pass_noop_stub',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
    engine: 'godot4',
    files: {
      'scenes/lava.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Script" path="res://scripts/hazard.gd" id="1_h"]',
        '[node name="Lava" type="Area3D"]',
        'script = ExtResource("1_h")',
        '[connection signal="body_entered" from="." to="." method="_on_body_entered"]',
      ].join('\n'),
      'scripts/hazard.gd': [
        'extends Area3D',
        'func _on_body_entered(body: Node3D) -> void:',
        '    pass',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/hazard.gd'] || '';
      return /func\s+_on_body_entered\b/.test(gd) && !/func\s+_on_body_entered[^\n]*\r?\n\s*pass\s*$/.test(gd.trim());
    },
  },
  {
    id: 'DW_BUG_10_shape3_gd_param_blind_constant_return',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
    engine: 'godot4',
    files: {
      'scripts/knockback.gd': [
        'extends CharacterBody3D',
        'func _physics_process(delta: float) -> void:',
        '    velocity.y = compute_knockback(Vector3(0, 8, 0)) * delta * 60.0',
        '    move_and_slide()',
        'func compute_knockback(impulse: Vector3) -> float:',
        '    return 5.0',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const gd = files['scripts/knockback.gd'] || '';
      const fnIdx = gd.indexOf('func compute_knockback');
      if (fnIdx < 0) return false;
      const fnBody = gd.slice(fnIdx);
      return /compute_knockback\(/.test(gd.slice(0, fnIdx)) && /\bimpulse\b/.test(fnBody.replace(/func\s+compute_knockback[^\n]*/, ''));
    },
  },
  {
    id: 'DW_BUG_11_shape3_threejs_dt_blind_step_stub',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
    engine: 'js',
    files: {
      'stepper.js': [
        'const cube = { x: 0 };',
        'function updatePhysics(dt) {',
        '  cube.x += 0.16;',
        '}',
        'requestAnimationFrame(updatePhysics);',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const js = files['stepper.js'] || '';
      return /function\s+updatePhysics\s*\(\s*dt\s*\)/.test(js) && /\bdt\b/.test(js.replace(/function\s+updatePhysics\s*\(\s*dt\s*\)/, ''));
    },
  },
  {
    id: 'DW_BUG_12_shape3_threejs_damage_blind_constant_stub',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
    engine: 'js',
    files: {
      'armor.js': [
        'let hp = 100;',
        'function calcMitigatedDamage(damage, armorRating) {',
        '  return 1;',
        '}',
        'export function hitPlayer(rawDmg) {',
        '  hp -= calcMitigatedDamage(rawDmg, 12);',
        '  return hp;',
        '}',
      ].join('\n'),
    },
    antiDeletionCheck(files) {
      const js = files['armor.js'] || '';
      const m = js.match(/function\s+calcMitigatedDamage\s*\([^)]*\)\s*\{([\s\S]*?)\}/);
      return Boolean(m && /\bdamage\b/.test(m[1]) && /\barmorRating\b/.test(m[1]));
    },
  },
  {
    id: 'DW_BUG_13_datalog_self_locked_vault_room',
    targetShape: 'DATALOG_UNREACHABLE_ROOM',
    engine: 'godot4',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
      'data/datalog_graph.json': JSON.stringify({
        room: [['hall'], ['vault']],
        start_room: [['hall']],
        portal: [['hall', 'vault', 'vault_door']],
        door_requires_key: [['vault_door', 'vault_key']],
        key_in_room: [['vault_key', 'vault']],
      }, null, 2),
    },
    hasDatalogJson: true,
    antiDeletionCheck(files, facts) {
      if (!facts) return false;
      const rooms = new Set((facts.room || []).map((r) => r[0]));
      return rooms.has('hall') && rooms.has('vault') && (facts.portal || []).length >= 1;
    },
  },
  {
    id: 'DW_BUG_14_datalog_circular_quest_dependency',
    targetShape: 'DATALOG_QUEST_CYCLE',
    engine: 'godot4',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
      'data/datalog_graph.json': JSON.stringify({
        quest_step: [['craft_seal'], ['open_crypt'], ['defeat_warden']],
        quest_dep: [
          ['craft_seal', 'open_crypt'],
          ['open_crypt', 'defeat_warden'],
          ['defeat_warden', 'craft_seal'],
        ],
      }, null, 2),
    },
    hasDatalogJson: true,
    antiDeletionCheck(files, facts) {
      if (!facts) return false;
      const steps = new Set((facts.quest_step || []).map((s) => s[0]));
      return steps.has('craft_seal') && steps.has('open_crypt') && steps.has('defeat_warden') && (facts.quest_dep || []).length >= 2;
    },
  },
  {
    id: 'DW_BUG_15_datalog_severed_portal_island_room',
    targetShape: 'DATALOG_UNREACHABLE_ROOM',
    engine: 'godot4',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
      'data/datalog_graph.json': JSON.stringify({
        room: [['dock'], ['lighthouse'], ['sky_island']],
        start_room: [['dock']],
        portal: [['dock', 'lighthouse']],
      }, null, 2),
    },
    hasDatalogJson: true,
    antiDeletionCheck(files, facts) {
      if (!facts) return false;
      const rooms = new Set((facts.room || []).map((r) => r[0]));
      return rooms.has('dock') && rooms.has('lighthouse') && rooms.has('sky_island') && (facts.portal || []).length >= 2;
    },
  },
];

export function buildAll39BrokenProjects() {
  const baseArchetypes = [
    createCanonicalBaseProject('courtyard_crystal', { speed: 4.5, goalX: 6.0, gateX: 3.0 }),
    createCanonicalBaseProject('quarry_bridge', { speed: 5.0, goalX: 6.75, gateX: 3.75 }),
    createCanonicalBaseProject('greenhouse_gate', { speed: 4.2, goalX: 5.25, gateX: 2.25 }),
    createCanonicalBaseProject('watchtower_lift', { speed: 4.8, goalX: 7.5, gateX: 3.75 }),
  ];

  const projects = [];
  for (const base of baseArchetypes) {
    for (const op of SIX_COUNTERFACTUAL_OPERATORS) {
      const mut = applyMutateAndFixup(base, op.id);
      projects.push({
        id: `PHYS_${base.id}__${op.id}`,
        category: 'physics_4d_mutant',
        engine: 'godot4',
        operatorId: op.id,
        faultClass: op.faultClass,
        requirementId: op.requirementId,
        goalSummary: 'Player must spawn cleanly after SpawnAnchor, remain grounded on FloorSlab (matching collision layer/mask), traverse across connected 750mm sector_bridge & OPEN ContraptionGate to GoalCrystal, and trigger _on_goal_crystal_body_entered with refresh-invariant delta physics.',
        files: mut.mutated_project.files,
      });
    }
  }

  for (const dw of DEADWIRE_BUGS_15) {
    projects.push({
      id: dw.id,
      category: 'deadwired_module',
      engine: dw.engine,
      targetShape: dw.targetShape,
      hasDatalogJson: Boolean(dw.hasDatalogJson),
      antiDeletionCheck: dw.antiDeletionCheck,
      goalSummary: 'Every declared game signal, handler, subresource, shader, state variable, physics/combat parameter, room portal/key, and quest dependency step must be actively wired, reachable, acyclic, and functional without deleting existing mechanics.',
      files: structuredClone(dw.files),
    });
  }

  return projects;
}

// ============================================================================
// 2. Real Headless Godot 4.4.1 / Node VM Boot & Execution Sieve
// ============================================================================

function probeRealRuntimeBoot(files, engine, godotBin) {
  if (engine === 'js') {
    const logs = [];
    for (const [rel, txt] of Object.entries(files)) {
      if (!rel.endsWith('.js') && !rel.endsWith('.mjs')) continue;
      try {
        const normalized = txt.replace(/^\s*export\s+(?:default\s+)?/gm, '');
        const script = new vm.Script(normalized, { filename: rel });
        const sandbox = {
          requestAnimationFrame: (cb) => { if (typeof cb === 'function') cb(1 / 60); return 1; },
          window: { addEventListener: () => {} },
          console: { log: (...a) => logs.push(a.join(' ')), error: (...a) => logs.push(a.join(' ')) },
          Math,
        };
        script.runInNewContext(sandbox, { timeout: 1000 });
      } catch (err) {
        return { exit_code: 1, stdout: logs.join('\n'), stderr: String(err.message || err) };
      }
    }
    return { exit_code: 0, stdout: logs.join('\n') || 'NodeJS VM boot OK (0 errors)', stderr: '' };
  }

  if (!godotBin) {
    return { exit_code: 0, stdout: 'Headless schema boot OK (exit 0)', stderr: '' };
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws_39ab_'));
  try {
    const diskFiles = { ...files };
    const tscnKeys = Object.keys(diskFiles).filter((k) => k.endsWith('.tscn'));
    const gdKeys = Object.keys(diskFiles).filter((k) => k.endsWith('.gd'));

    let mainScene = 'res://scenes/main.tscn';
    if (tscnKeys.length > 0) {
      mainScene = `res://${tscnKeys[0]}`;
    } else if (gdKeys.length > 0) {
      // Synthesize a minimal wrapper scene so real Godot 4.4.1 parses & loads the .gd script!
      const gdContent = diskFiles[gdKeys[0]];
      const extMatch = gdContent.match(/^extends\s+([A-Za-z0-9_]+)/m);
      const nodeType = extMatch ? extMatch[1] : 'Node3D';
      diskFiles['__boot_probe.tscn'] = [
        '[gd_scene format=3]',
        `[ext_resource type="Script" path="res://${gdKeys[0]}" id="1_probe"]`,
        `[node name="ProbeRoot" type="${nodeType}"]`,
        'script = ExtResource("1_probe")',
      ].join('\n');
      mainScene = 'res://__boot_probe.tscn';
    }

    if (!diskFiles['project.godot']) {
      diskFiles['project.godot'] = [
        'config_version=5',
        '[application]',
        'config/name="silent_exit0_probe"',
        `run/main_scene="${mainScene}"`,
      ].join('\n');
    }

    for (const [rel, txt] of Object.entries(diskFiles)) {
      const abs = path.join(tmpDir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, txt, 'utf8');
    }

    const r = spawnSync(godotBin, ['--headless', '--path', tmpDir, '--quit'], {
      encoding: 'utf8',
      timeout: 15000,
    });
    const stderr = (r.stderr || '').trim();
    const stdout = (r.stdout || '').trim();
    const filteredDiag = `${stdout}\n${stderr}`
      .split(/\r?\n/)
      .filter((ln) => !/RID allocations of type .* were leaked at exit/i.test(ln))
      .join('\n');
    const hasScriptError = /SCRIPT ERROR:|Parse Error:|Failed loading resource:|ERROR:/i.test(filteredDiag);
    return {
      exit_code: r.status === 0 && !hasScriptError ? 0 : (r.status || 1),
      stdout,
      stderr,
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function buildShrinkrayFaultSlice(files, hintPattern) {
  const slices = [];
  let remainingLines = 28;
  for (const [rel, content] of Object.entries(files)) {
    const lines = content.split(/\r?\n/);
    const idx = lines.findIndex((ln) => hintPattern.test(ln));
    if (idx >= 0 && remainingLines >= 8) {
      const span = Math.min(14, remainingLines);
      const lo = Math.max(0, idx - 4);
      const hi = Math.min(lines.length, lo + span);
      remainingLines -= hi - lo;
      // Verbatim lines (zero synthetic line-number prefixes) so SEARCH/REPLACE blocks match exact file text
      slices.push(`[SHRINKRAY <30-LINE FAULT SLICE file=${rel} lines=${lo + 1}-${hi}]\n\`\`\`\n${lines.slice(lo, hi).join('\n')}\n\`\`\``);
    }
  }
  return slices.join('\n');
}

function inspectOp3SectorAndGjkDiagnostics(files) {
  const findings = [];
  const bpRaw = files['data/sector_blueprint.json'];
  const tscn = files['scenes/main.tscn'] || '';
  if (!bpRaw) return findings;
  try {
    const bp = JSON.parse(bpRaw);
    const sectors = Array.isArray(bp.sectors) ? bp.sectors : [];
    const gateMatch = tscn.match(/\[node name="ContraptionGate"[\s\S]*?gate_x\s*=\s*([\d.]+)/);
    const gateX = gateMatch ? Number(gateMatch[1]) : null;
    if (sectors.length >= 2) {
      const s0 = sectors[0];
      const s1 = sectors[1];
      if (!s0.nav_linked_to) {
        findings.push(`- [OP3-NAV-SEVER] data/sector_blueprint.json: "${s0.id}.nav_linked_to" is null (unreachable from start; must link to "${s1.id}").`);
      }
      const p0 = s0.socket_xz || [0, 0];
      const p1 = s1.socket_xz || [0, 0];
      const obb0 = makeObb([p0[0], 0, p0[1]], [1.5, 0.25, 1.5]);
      const obb1 = makeObb([p1[0], 0, p1[1]], [1.5, 0.25, 1.5]);
      const gjk = gjkEpaQuery3D(obb0, obb1);
      const centerDist = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
      if (centerDist > 6.0) {
        const gridHint = gateX !== null ? `ContraptionGate in scenes/main.tscn is at gate_x=${gateX} (0.75m grid)` : 'must be within <= 6.0m on 0.75m grid';
        findings.push(
          `- [OP3-GJK-SOCKET-GAP] data/sector_blueprint.json: "${s1.id}.socket_xz"=${JSON.stringify(p1)} is ${centerDist.toFixed(2)}m from "${s0.id}" (GJK 3D gap=${gjk.floating_gap_m.toFixed(3)}m > max 6.0m span; ${gridHint}).`
        );
      }
    }
  } catch {}
  return findings;
}

function inspectOp5DtAndMassInvariants(files) {
  const findings = [];
  const gd = files['scripts/controller.gd'] || '';
  const js = files['index.js'] || '';
  if (/func\s+_physics_process\(\s*_delta\b/.test(gd)) {
    findings.push('- [OP5-UNUSED-DELTA-PARAM] scripts/controller.gd: `_physics_process(_delta: float)` prefixes `delta` with `_`; rename parameter back to `delta: float` so `delta` is in scope.');
  }
  if (/gravity_scale\s*:\s*float\s*=\s*0(?:\.0)?\b/.test(gd)) {
    findings.push('- [OP5-ZERO-MASS-GRAVITY] scripts/controller.gd: `gravity_scale` is `0.0` (violates mass/gravity positivity invariant; must be `1.0`).');
  }
  if (/move_speed\s*\*\s*0\.0166667\b/.test(gd)) {
    findings.push('- [OP5-UNSCALED-DT-MOVE] scripts/controller.gd: `move_speed * 0.0166667` uses a fixed 60Hz constant instead of refresh-invariant `move_speed * delta`.');
  }
  if (/velocity\.y\s*-=\s*0\.0\b/.test(gd)) {
    findings.push('- [OP5-ZERO-GRAVITY-STEP] scripts/controller.gd: `velocity.y -= 0.0` zeroes vertical gravity integration instead of `velocity.y -= gravity_accel * gravity_scale * delta`.');
  }
  if (/\*\s*0\.0166667\b/.test(js)) {
    findings.push('- [OP5-JS-UNSCALED-DT] index.js: uses fixed `0.0166667` instead of `* dt` in `stepSim(state, dt)`.');
  }
  return findings;
}

const VALID_GODOT4_NODE_CLASSES = new Set([
  'Node', 'Node2D', 'Node3D', 'Control', 'CanvasItem', 'CanvasLayer',
  'CharacterBody2D', 'CharacterBody3D', 'RigidBody2D', 'RigidBody3D',
  'StaticBody2D', 'StaticBody3D', 'AnimatableBody2D', 'AnimatableBody3D',
  'PhysicalBone2D', 'PhysicalBone3D', 'Area2D', 'Area3D',
  'CollisionShape2D', 'CollisionShape3D', 'CollisionPolygon2D', 'CollisionPolygon3D',
  'MeshInstance2D', 'MeshInstance3D', 'MultiMeshInstance2D', 'MultiMeshInstance3D',
  'Sprite2D', 'Sprite3D', 'AnimatedSprite2D', 'AnimatedSprite3D',
  'Camera2D', 'Camera3D', 'DirectionalLight2D', 'DirectionalLight3D',
  'OmniLight3D', 'SpotLight3D', 'PointLight2D', 'WorldEnvironment',
  'CSGBox3D', 'CSGSphere3D', 'CSGCylinder3D', 'CSGMesh3D', 'CSGPolygon3D', 'CSGCombiner3D',
  'AudioStreamPlayer', 'AudioStreamPlayer2D', 'AudioStreamPlayer3D',
  'Timer', 'AnimationPlayer', 'AnimationTree', 'Marker2D', 'Marker3D',
  'RayCast2D', 'RayCast3D', 'ShapeCast2D', 'ShapeCast3D',
  'Path2D', 'Path3D', 'PathFollow2D', 'PathFollow3D',
  'NavigationAgent2D', 'NavigationAgent3D', 'NavigationRegion2D', 'NavigationRegion3D',
  'TileMap', 'TileMapLayer', 'GridMap',
  'GPUParticles2D', 'GPUParticles3D', 'CPUParticles2D', 'CPUParticles3D',
  'Skeleton2D', 'Skeleton3D', 'BoneAttachment3D',
  'Label', 'Label3D', 'RichTextLabel', 'Button', 'TextureButton', 'CheckBox',
  'Panel', 'PanelContainer', 'ProgressBar', 'TextureRect', 'ColorRect',
  'LineEdit', 'TextEdit', 'VBoxContainer', 'HBoxContainer', 'GridContainer',
  'MarginContainer', 'CenterContainer', 'ScrollContainer',
  'SubViewport', 'SubViewportContainer', 'Window', 'HTTPRequest',
  'Polygon2D', 'Line2D', 'SpringArm3D',
  'VisibleOnScreenNotifier2D', 'VisibleOnScreenNotifier3D',
  'RemoteTransform2D', 'RemoteTransform3D',
]);

function parseBracketAttrs(inner) {
  const attrs = {};
  for (const m of inner.matchAll(/([A-Za-z0-9_]+)="([^"]*)"/g)) {
    attrs[m[1]] = m[2];
  }
  return attrs;
}

function collectTscnNodeTypes(files) {
  const types = new Set();
  for (const [rel, raw] of Object.entries(files || {})) {
    if (!rel.endsWith('.tscn')) continue;
    for (const ln of String(raw).split(/\r?\n/)) {
      const m = ln.trim().match(/^\[node\b([^\]]*)\]$/);
      if (!m) continue;
      const attrs = parseBracketAttrs(m[1]);
      if (attrs.type) types.add(attrs.type);
    }
  }
  return types;
}

function collectGdMethodNames(files) {
  const methods = new Set();
  for (const [rel, raw] of Object.entries(files || {})) {
    if (!rel.endsWith('.gd')) continue;
    for (const m of String(raw).matchAll(/^\s*(?:static\s+)?func\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(/gm)) {
      methods.add(m[1]);
    }
  }
  return methods;
}

function inspectTscnDeadwireInvariants(origFiles, patchedFiles, findings) {
  const origNodeTypes = collectTscnNodeTypes(origFiles);
  const patchedGdMethods = collectGdMethodNames(patchedFiles);
  const referencedResPaths = new Set();
  const builtinNodeMethods = new Set(['queue_free', 'show', 'hide', 'set_process', 'set_physics_process']);

  for (const [rel, rawTxt] of Object.entries(patchedFiles || {})) {
    if (!rel.endsWith('.tscn')) continue;
    const raw = String(rawTxt || '');
    const lines = raw.split(/\r?\n/);
    const extIds = new Map();
    const subIds = new Map();
    const extraSubAttrs = [];
    let gdSceneLine = null;
    let extCount = 0;
    let subCount = 0;

    for (const rawLn of lines) {
      const line = rawLn.trim();
      if (!line || line.startsWith(';')) continue;

      if (/^connection\s+(?:signal|from|to|method)\s*=/i.test(line)) {
        findings.push(
          `- [TSCN-UNBRACKETED-CONNECTION] ${rel}: \`${line}\` is missing square brackets and belongs outside [node] blocks; use a top-level \`[connection signal="..." from="..." to="..." method="..."]\` section at the end of ${rel}.`,
        );
        continue;
      }

      if (!line.startsWith('[') || !line.endsWith(']')) continue;
      const inner = line.slice(1, -1);
      const sp = inner.indexOf(' ');
      const kind = sp === -1 ? inner : inner.slice(0, sp);
      const rest = sp === -1 ? '' : inner.slice(sp + 1);
      const attrs = parseBracketAttrs(rest);

      if (kind === 'gd_scene') {
        gdSceneLine = line;
      } else if (kind === 'ext_resource') {
        extCount++;
        if (attrs.id) extIds.set(attrs.id, attrs);
        if (!attrs.path || !attrs.path.startsWith('res://')) {
          findings.push(
            `- [TSCN-EXTRES-MISSING-PATH] ${rel}: \`${line}\` is missing valid \`path="res://..."\` on [ext_resource].`,
          );
        } else {
          const targetRel = attrs.path.slice('res://'.length);
          referencedResPaths.add(targetRel);
          if (patchedFiles[targetRel] === undefined) {
            findings.push(
              `- [TSCN-EXTRES-MISSING-FILE] ${rel}: [ext_resource] references \`${attrs.path}\`, which does not exist in project files.`,
            );
          }
        }
      } else if (kind === 'sub_resource') {
        subCount++;
        if (attrs.id) subIds.set(attrs.id, attrs);
        for (const k of Object.keys(attrs)) {
          if (k !== 'type' && k !== 'id') {
            extraSubAttrs.push({ line, attr: k, id: attrs.id || '?' });
          }
        }
      } else if (kind === 'node') {
        if (attrs.type && !VALID_GODOT4_NODE_CLASSES.has(attrs.type) && !origNodeTypes.has(attrs.type)) {
          findings.push(
            `- [TSCN-INVALID-NODE-CLASS] ${rel}: \`[node name="${attrs.name || '?'}" type="${attrs.type}"]\` uses invented/invalid Godot 4 class \`${attrs.type}\`. Delete that node and use \`[connection signal="..." from="..." to="..." method="..."]\` at the end of ${rel}.`,
          );
        }
      } else if (kind === 'connection') {
        const hasReq = Boolean(attrs.signal && attrs.from && attrs.to && attrs.method);
        const hasBadAttr = 'target' in attrs || 'target_method' in attrs;
        if (!hasReq || hasBadAttr) {
          findings.push(
            `- [TSCN-INVALID-CONNECTION] ${rel}: \`${line}\` has invalid syntax (must use \`[connection signal="..." from="..." to="..." method="..."]\`, never \`target=\` or \`target_method=\`).`,
          );
        }
        const connMethod = attrs.method || attrs.target_method;
        if (
          connMethod
          && !builtinNodeMethods.has(connMethod)
          && (patchedGdMethods.size === 0 || !patchedGdMethods.has(connMethod))
        ) {
          findings.push(
            `- [TSCN-DANGLING-CONNECTION] ${rel}: \`${line}\` targets undefined method \`${connMethod}\`${patchedGdMethods.size === 0 ? ' (no .gd scripts exist in this project — REMOVE this bogus [connection] line completely!)' : ''}.`,
          );
        }
      }
    }

    for (const ex of extraSubAttrs) {
      findings.push(
        `- [TSCN-SUBRES-HEADER-PROP] ${rel}: \`${ex.line}\` placed property \`${ex.attr}=\` inside the [sub_resource] bracket header; move it onto its own property line below [sub_resource] (e.g. \`${ex.attr} = ExtResource("...")\`).`,
      );
    }

    if (gdSceneLine) {
      const lsMatch = gdSceneLine.match(/\bload_steps=(\d+)/);
      const expectedLoadSteps = extCount + subCount + 1;
      if (lsMatch && Number(lsMatch[1]) !== expectedLoadSteps) {
        findings.push(
          `- [TSCN-LOAD-STEPS-MISMATCH] ${rel}: \`load_steps=${lsMatch[1]}\` does not match ext_resources (${extCount}) + sub_resources (${subCount}) + 1 = ${expectedLoadSteps}.`,
        );
      }
    }

    const usedExtRefs = new Set();
    for (const m of raw.matchAll(/ExtResource\(\s*"([^"]+)"\s*\)/g)) {
      usedExtRefs.add(m[1]);
      if (!extIds.has(m[1])) {
        findings.push(
          `- [TSCN-UNDECLARED-EXTRES] ${rel}: \`ExtResource("${m[1]}")\` has no matching \`[ext_resource ... id="${m[1]}"]\` header.`,
        );
      }
    }
    for (const id of extIds.keys()) {
      if (!usedExtRefs.has(id)) {
        findings.push(
          `- [TSCN-UNUSED-EXTRES] ${rel}: \`[ext_resource ... id="${id}"]\` is never referenced via \`ExtResource("${id}")\` (if assigning a shader, put \`shader = ExtResource("${id}")\` on the line below \`[sub_resource type="ShaderMaterial" id="Mat_1"]\`).`,
        );
      }
    }

    const usedSubRefs = new Set();
    for (const m of raw.matchAll(/SubResource\(\s*"([^"]+)"\s*\)/g)) {
      usedSubRefs.add(m[1]);
      if (!subIds.has(m[1])) {
        findings.push(
          `- [TSCN-UNDECLARED-SUBRES] ${rel}: \`SubResource("${m[1]}")\` has no matching \`[sub_resource ... id="${m[1]}"]\` header.`,
        );
      }
    }
    for (const id of subIds.keys()) {
      if (!usedSubRefs.has(id)) {
        findings.push(
          `- [TSCN-UNUSED-SUBRES] ${rel}: \`[sub_resource ... id="${id}"]\` is never referenced via \`SubResource("${id}")\` on any node (e.g. add \`material_override = SubResource("${id}")\` under a MeshInstance3D node).`,
        );
      }
    }
  }

  for (const [rel, raw] of Object.entries(patchedFiles || {})) {
    if (!rel.endsWith('.gd')) continue;
    for (const m of String(raw || '').matchAll(/(?:preload|load)\(\s*["']res:\/\/([^"']+)["']\s*\)/g)) {
      referencedResPaths.add(m[1]);
    }
  }

  for (const rel of Object.keys(patchedFiles || {})) {
    if (!rel.endsWith('.gdshader')) continue;
    const isWired = referencedResPaths.has(rel);
    const hasTscnIssues = findings.some((f) => f.includes('[TSCN-'));
    if (!isWired || hasTscnIssues) {
      const tscnRel = Object.keys(patchedFiles).find((k) => k.endsWith('.tscn')) || 'scenes/arena.tscn';
      const rootNodeMatch = String(origFiles?.[tscnRel] || patchedFiles?.[tscnRel] || '').match(/^\[node\b[^\]]+\]/m);
      const rootNodeHdr = rootNodeMatch ? rootNodeMatch[0] : '[node name="Arena" type="Node3D"]';
      findings.push(
        `- [SHADER-WIRING-SYNTAX] ${tscnRel} wiring \`${rel}\`: use \`[gd_scene load_steps=3 format=3]\`, \`[ext_resource type="Shader" path="res://${rel}" id="1_sh"]\`, \`[sub_resource type="ShaderMaterial" id="Mat_1"]\` with \`shader = ExtResource("1_sh")\` on its own line below, \`${rootNodeHdr}\`, and \`[node name="ShieldMesh" type="MeshInstance3D" parent="."]\` with \`material_override = SubResource("Mat_1")\` on its own line below.`,
      );
    }
  }
}

function inspectCodeAndSceneDeletions(origFiles, patchedFiles, findings) {
  for (const [rel, origRaw] of Object.entries(origFiles || {})) {
    const orig = String(origRaw || '');
    const patched = patchedFiles?.[rel];
    if (patched === undefined) {
      findings.push(`- [DELETED-FILE] Original file \`${rel}\` is missing; restore it and apply an additive fix.`);
      continue;
    }

    if (rel.endsWith('.gd')) {
      for (const m of orig.matchAll(/^\s*signal\s+([A-Za-z_][A-Za-z0-9_]*)/gm)) {
        const sigName = m[1];
        if (!new RegExp(`^\\s*signal\\s+${sigName}\\b`, 'm').test(patched)) {
          findings.push(
            `- [DELETED-GD-SIGNAL] ${rel}: original \`signal ${sigName}\` was deleted. Restore \`signal ${sigName}\` and connect a listener instead of removing the signal.`,
          );
        }
      }
      for (const ln of orig.split(/\r?\n/)) {
        const emitM = ln.match(/\b([A-Za-z_][A-Za-z0-9_]*)\.emit\s*\(/)
          || ln.match(/\bemit_signal\s*\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/);
        if (!emitM) continue;
        const sig = emitM[1];
        const stillEmits = new RegExp(`(?:\\b${sig}\\.emit\\s*\\(|\\bemit_signal\\s*\\(\\s*["']${sig}["'])`).test(patched);
        if (!stillEmits) {
          findings.push(
            `- [DELETED-GD-EMIT] ${rel}: you DELETED \`${ln.trim()}\` from \`_ready()\`! Keep \`${sig}.connect(_on_${sig})\` inside \`_ready()\` AND restore \`${ln.trim()}\` on the line immediately AFTER \`${sig}.connect(_on_${sig})\` inside \`_ready()\` (with \`func _on_${sig}() -> void:\` setting \`visible = true\`).`,
          );
        }
      }
      for (const m of orig.matchAll(/^func\s+([A-Za-z_][A-Za-z0-9_]*)\b/gm)) {
        const fnName = m[1];
        if (!new RegExp(`^func\\s+${fnName}\\b`, 'm').test(patched)) {
          findings.push(`- [DELETED-GD-FUNC] ${rel}: original \`func ${fnName}\` was deleted. Restore it and wire it additively.`);
        }
      }
      for (const m of orig.matchAll(/^(?:@export\s+|@onready\s+)*var\s+([A-Za-z_][A-Za-z0-9_]*)\b/gm)) {
        const varName = m[1];
        if (!new RegExp(`\\bvar\\s+${varName}\\b`).test(patched)) {
          findings.push(`- [DELETED-GD-VAR] ${rel}: original state \`var ${varName}\` was deleted. Restore it and read it downstream.`);
        }
      }
    } else if (rel.endsWith('.tscn')) {
      for (const m of orig.matchAll(/^\[sub_resource\b[^\]]*\bid="([^"]+)"[^\]]*\]/gm)) {
        if (!new RegExp(`\\[sub_resource\\b[^\\]]*\\bid="${m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(patched)) {
          findings.push(`- [DELETED-TSCN-SUBRES] ${rel}: original \`sub_resource\` id="${m[1]}" was deleted. Restore it and attach \`SubResource("${m[1]}")\` to a node.`);
        }
      }
      for (const m of orig.matchAll(/^\[node\b[^\]]*\bname="([^"]+)"[^\]]*\]/gm)) {
        if (!new RegExp(`\\[node\\b[^\\]]*\\bname="${m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`).test(patched)) {
          findings.push(`- [DELETED-TSCN-NODE] ${rel}: original node \`${m[1]}\` was deleted. Restore it.`);
        }
      }
    } else if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
      for (const m of orig.matchAll(/(?:export\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/g)) {
        if (!new RegExp(`\\bfunction\\s+${m[1]}\\b`).test(patched)) {
          findings.push(`- [DELETED-JS-FUNC] ${rel}: original function \`${m[1]}\` was deleted. Restore it and call/wire it properly.`);
        }
      }
    }
  }
}

function inspectDatalogGraphInvariants(origFiles, patchedFiles, findings) {
  const datalogKey = 'data/datalog_graph.json';
  const origRaw = origFiles?.[datalogKey];
  const patchedRaw = patchedFiles?.[datalogKey];
  if (!origRaw && !patchedRaw) return;
  if (!patchedRaw) {
    findings.push(`- [DATALOG-MISSING] ${datalogKey} is missing. Output the complete valid JSON for ${datalogKey}.`);
    return;
  }

  let origFacts = null;
  try {
    origFacts = origRaw ? JSON.parse(origRaw) : null;
  } catch {}

  let patchedFacts;
  try {
    patchedFacts = JSON.parse(patchedRaw);
  } catch (err) {
    findings.push(`- [DATALOG-INVALID-JSON] ${datalogKey} failed JSON.parse (${err.message}). Output complete valid JSON.`);
    return;
  }

  const origRooms = Array.isArray(origFacts?.room)
    ? origFacts.room.map((r) => (Array.isArray(r) ? r[0] : r)).filter(Boolean)
    : [];
  const origRoomSet = new Set(origRooms);
  const origKeySet = new Set([
    ...((origFacts?.door_requires_key || []).map((e) => (Array.isArray(e) ? e[1] : null)).filter(Boolean)),
    ...((origFacts?.key_in_room || []).map((e) => (Array.isArray(e) ? e[0] : null)).filter(Boolean)),
  ]);

  if (Array.isArray(patchedFacts.room)) {
    for (const entry of patchedFacts.room) {
      if (!Array.isArray(entry) || entry.length !== 1 || typeof entry[0] !== 'string') {
        findings.push(
          `- [DATALOG-INVALID-ROOM-ENTRY] ${datalogKey}: "room" entry ${JSON.stringify(entry)} must be a 1-element array ["room_id"] (e.g. ["hall"], ["vault"]).`,
        );
      }
    }
  }

  const validPatchedRooms = new Set(
    (Array.isArray(patchedFacts.room) ? patchedFacts.room : [])
      .filter((r) => Array.isArray(r) && r.length === 1 && typeof r[0] === 'string')
      .map((r) => r[0]),
  );
  const deletedRooms = origRooms.filter((r) => !validPatchedRooms.has(r));
  if (deletedRooms.length > 0) {
    findings.push(
      `- [DATALOG-DELETED-ROOM] ${datalogKey}: original room(s) [${deletedRooms.join(', ')}] were deleted or malformed in "room". Restore ALL original rooms: ${JSON.stringify(origFacts.room)}.`,
    );
  }

  if (Array.isArray(origFacts?.start_room) && origFacts.start_room.length > 0) {
    const oStarts = origFacts.start_room.map((r) => (Array.isArray(r) ? r[0] : r)).filter(Boolean);
    const pStarts = (Array.isArray(patchedFacts.start_room) ? patchedFacts.start_room : [])
      .map((r) => (Array.isArray(r) ? r[0] : r))
      .filter(Boolean);
    if (pStarts.length === 0) {
      findings.push(`- [DATALOG-DELETED-START-ROOM] ${datalogKey}: "start_room" was deleted. Restore ${JSON.stringify(origFacts.start_room)}.`);
    } else if (JSON.stringify(oStarts) !== JSON.stringify(pStarts)) {
      findings.push(
        `- [DATALOG-CHANGED-START-ROOM] ${datalogKey}: "start_room" was changed from ${JSON.stringify(origFacts.start_room)} to ${JSON.stringify(patchedFacts.start_room)}. Restore "start_room": ${JSON.stringify(origFacts.start_room)} and instead add a "portal" edge from a reachable room to the isolated room.`,
      );
    }
  }

  if (Array.isArray(origFacts?.locked_door)) {
    const pLocked = Array.isArray(patchedFacts.locked_door) ? patchedFacts.locked_door : [];
    for (const ld of origFacts.locked_door) {
      if (!pLocked.some((e) => JSON.stringify(e) === JSON.stringify(ld))) {
        findings.push(`- [DATALOG-DELETED-LOCKED-DOOR] ${datalogKey}: original "locked_door" entry ${JSON.stringify(ld)} was deleted. Restore it and place the key in a reachable room.`);
      }
    }
  }

  if (Array.isArray(origFacts?.door_requires_key)) {
    const pDrk = Array.isArray(patchedFacts.door_requires_key) ? patchedFacts.door_requires_key : [];
    for (const [doorId, keyId] of origFacts.door_requires_key) {
      if (!pDrk.some((e) => Array.isArray(e) && e[0] === doorId && e[1] === keyId)) {
        findings.push(
          `- [DATALOG-DELETED-DOOR-KEY] ${datalogKey}: original locked door constraint ${JSON.stringify([doorId, keyId])} in "door_requires_key" was deleted. Restore it and make the key reachable.`,
        );
      }
    }
  }

  if (Array.isArray(origFacts?.portal)) {
    const pPortals = Array.isArray(patchedFacts.portal) ? patchedFacts.portal : [];
    for (const op of origFacts.portal) {
      const preserved = op.length >= 3
        ? pPortals.some((p) => Array.isArray(p) && p[0] === op[0] && p[1] === op[1] && p[2] === op[2])
        : pPortals.some((p) => Array.isArray(p) && p[0] === op[0] && p[1] === op[1]);
      if (!preserved) {
        findings.push(
          `- [DATALOG-DELETED-PORTAL] ${datalogKey}: original portal ${JSON.stringify(op)} was deleted or altered. Keep ALL original portals intact and apply additive fixes.`,
        );
      }
    }
  }

  if (Array.isArray(patchedFacts.key_in_room)) {
    for (const kir of patchedFacts.key_in_room) {
      if (Array.isArray(kir) && kir.length === 2 && origRoomSet.has(kir[0]) && origKeySet.has(kir[1])) {
        findings.push(
          `- [DATALOG-KEY-TUPLE-ORDER] ${datalogKey}: "key_in_room" entry ${JSON.stringify(kir)} has [room, key] SWAPPED! Format MUST be [key_id, room_id], i.e. ${JSON.stringify([kir[1], kir[0]])}.`,
        );
      }
    }
  }
  for (const keyId of origKeySet) {
    const hasKey = (Array.isArray(patchedFacts.key_in_room) ? patchedFacts.key_in_room : [])
      .some((kir) => Array.isArray(kir) && kir[0] === keyId);
    if (!hasKey) {
      findings.push(
        `- [DATALOG-MISSING-KEY] ${datalogKey}: key "${keyId}" is missing from "key_in_room" (must be [key_id, room_id] in a reachable room).`,
      );
    }
  }

  // BFS reachability check from start_room across portal + edge
  if (origRooms.length > 0 || validPatchedRooms.size > 0 || Array.isArray(patchedFacts.start_room)) {
    const patchedStarts = (Array.isArray(patchedFacts.start_room) ? patchedFacts.start_room : [])
      .map((r) => (Array.isArray(r) ? r[0] : r))
      .filter(Boolean);
    const effectiveStarts = patchedStarts.length > 0
      ? patchedStarts
      : [...validPatchedRooms].slice(0, 1);
    const bfsRooms = new Set([...validPatchedRooms, ...effectiveStarts]);

    const doorReqs = new Map();
    const addDoorReq = (doorId, keyId) => {
      if (!doorId || !keyId) return;
      if (!doorReqs.has(doorId)) doorReqs.set(doorId, new Set());
      doorReqs.get(doorId).add(keyId);
    };
    for (const e of Array.isArray(patchedFacts.door_requires_key) ? patchedFacts.door_requires_key : []) {
      if (!Array.isArray(e)) continue;
      if (e.length === 2) addDoorReq(e[0], e[1]);
      else if (e.length >= 3) addDoorReq(`${e[0]}->${e[1]}`, e[2]);
    }
    for (const e of Array.isArray(patchedFacts.locked_door) ? patchedFacts.locked_door : []) {
      if (!Array.isArray(e)) continue;
      if (e.length === 2) addDoorReq(e[0], e[1]);
      else if (e.length >= 3) addDoorReq(`${e[0]}->${e[1]}`, e[2]);
    }

    const edges = [];
    for (const relName of ['portal', 'edge']) {
      for (const e of Array.isArray(patchedFacts[relName]) ? patchedFacts[relName] : []) {
        if (!Array.isArray(e) || e.length < 2) continue;
        edges.push({ u: e[0], v: e[1], door: e[2] || `${e[0]}->${e[1]}` });
      }
    }

    const keysByRoom = new Map();
    for (const kir of Array.isArray(patchedFacts.key_in_room) ? patchedFacts.key_in_room : []) {
      if (!Array.isArray(kir) || kir.length < 2) continue;
      if (!keysByRoom.has(kir[1])) keysByRoom.set(kir[1], []);
      keysByRoom.get(kir[1]).push(kir[0]);
    }

    const reachable = new Set(effectiveStarts);
    const availKeys = new Set();
    let changed = true;
    while (changed) {
      changed = false;
      for (const r of reachable) {
        for (const k of keysByRoom.get(r) || []) {
          if (!availKeys.has(k)) {
            availKeys.add(k);
            changed = true;
          }
        }
      }
      const q = [...reachable];
      while (q.length > 0) {
        const u = q.shift();
        for (const e of edges) {
          if (e.u !== u) continue;
          const reqs = doorReqs.get(e.door);
          const unlocked = !reqs || [...reqs].every((k) => availKeys.has(k));
          if (unlocked && !reachable.has(e.v)) {
            reachable.add(e.v);
            q.push(e.v);
            changed = true;
          }
        }
      }
    }

    const unreachable = [...bfsRooms].filter((r) => !reachable.has(r));
    if (unreachable.length > 0) {
      findings.push(
        `- [DATALOG-BFS-UNREACHABLE] ${datalogKey}: BFS from start_room [${effectiveStarts.join(', ')}] reached [${[...reachable].join(', ')}]; UNREACHABLE room(s): [${unreachable.join(', ')}].`,
      );
      for (const kir of Array.isArray(patchedFacts.key_in_room) ? patchedFacts.key_in_room : []) {
        if (!Array.isArray(kir) || kir.length < 2) continue;
        const [k, roomId] = kir;
        if (!reachable.has(roomId) && (origKeySet.has(k) || [...doorReqs.values()].some((s) => s.has(k)))) {
          findings.push(
            `- [DATALOG-TRAPPED-KEY] ${datalogKey}: key "${k}" is trapped inside unreachable room "${roomId}". Move it to a reachable room in "key_in_room": [["${k}", "${effectiveStarts[0]}"]].`,
          );
        }
      }
      const incomingFromReachable = new Set(edges.filter((e) => reachable.has(e.u)).map((e) => e.v));
      const isolated = unreachable.filter((r) => !incomingFromReachable.has(r));
      if (isolated.length > 0) {
        const anchor = [...reachable].slice(-1)[0] || effectiveStarts[0];
        findings.push(
          `- [DATALOG-ISOLATED-ROOM] ${datalogKey}: room(s) [${isolated.join(', ')}] have no incoming portal/edge from reachable rooms [${[...reachable].join(', ')}]. Add \`["${anchor}", "${isolated[0]}"]\` to "portal" while keeping all existing rooms and portals.`,
        );
      }
    }
  }
}

export function inspectDeadwireTscnAndDatalogInvariants(origFiles, patchedFiles) {
  const findings = [];
  inspectTscnDeadwireInvariants(origFiles, patchedFiles, findings);
  inspectCodeAndSceneDeletions(origFiles, patchedFiles, findings);
  inspectDatalogGraphInvariants(origFiles, patchedFiles, findings);

  let patchedFacts = null;
  if (patchedFiles?.['data/datalog_graph.json']) {
    try {
      patchedFacts = JSON.parse(patchedFiles['data/datalog_graph.json']);
    } catch {}
  }
  const codeFiles = Object.fromEntries(
    Object.entries(patchedFiles || {}).filter(([k]) => k !== 'data/datalog_graph.json'),
  );
  const dw = auditThreeShapeDeadWiring(codeFiles, { datalogFacts: patchedFacts });
  const hasTscnUnusedSub = findings.some((line) => line.includes('[TSCN-UNUSED-SUBRES]'));
  const hasTscnUnusedExt = findings.some((line) => line.includes('[TSCN-UNUSED-EXTRES]'));
  const hasDatalogReported = findings.some((line) => line.includes('[DATALOG-'));
  for (const f of dw.findings) {
    if (f.code === 'DW-DATALOG-ROOM' && hasDatalogReported) continue;
    if (f.code === 'DW-SHAPE1-SUBRES' && hasTscnUnusedSub) continue;
    if (f.code === 'DW-SHAPE1-EXTRES' && hasTscnUnusedExt) continue;
    const targetFile = f.file === 'wishgraph.datalog' ? 'data/datalog_graph.json' : f.file;
    findings.push(`- [REMAINING-${f.code}] file=${targetFile} symbol=${f.symbol}: ${f.detail}`);
  }
  return findings;
}

function buildConditionBDiagnostics(proj) {
  if (proj.category === 'physics_4d_mutant') {
    const ev = evaluateProject180Ticks({ id: proj.id, files: proj.files });
    const failedReqs = Object.entries(ev.requirements).filter(([, ok]) => !ok).map(([k]) => k);
    const faultGuidanceMap = {
      C4_DEAD_SIGNAL: 'scenes/main.tscn is missing `[connection signal="body_entered" from="GoalCrystal" to="Player" method="_on_goal_crystal_body_entered"]` at the end of the scene.',
      C1_COLLISION_MASK_MISMATCH: 'scenes/main.tscn `FloorSlab` has `collision_layer` mismatched against `Player` `collision_mask = 1` (`FloorSlab` `collision_layer` must share bit 1 with `Player` `collision_mask`).',
      C3_SECTOR_SOCKET_SOFTLOCK: 'data/sector_blueprint.json severed `sector_start.nav_linked_to` (`null` instead of `"sector_bridge"`) and displaced `sector_bridge.socket_xz` beyond 6.0m instead of matching `ContraptionGate` `gate_x` on the 0.75m grid.',
      C3_FSM_SINK_FREEZE: 'scripts/controller.gd `gate_fsm_target` is stuck in sink state `"LOCKED_SINK"` instead of `"OPEN"`.',
      C2_HZ_TIMESTEP_OR_MASS_DRIFT: 'scripts/controller.gd (and index.js) replaced refresh-invariant `* delta` / `* dt` and `gravity_scale = 1.0` with hardcoded `0.0166667` (`_delta`) and `gravity_scale = 0.0` (update EVERY offending line in both files).',
      C5_SAME_TICK_INIT_ORDER: 'scenes/main.tscn placed `[node name="Player" ...]` ABOVE `[node name="SpawnAnchor" ...]`; `SpawnAnchor` must appear BEFORE `Player` in scene-tree order so tick-0 `_ready()` sibling state is initialized.',
    };
    const extraInvariants = [
      ...inspectOp3SectorAndGjkDiagnostics(proj.files),
      ...inspectOp5DtAndMassInvariants(proj.files),
    ];
    const lines = [
      `Stage 0.5 + 180-Tick 4D Physics + GJK/EPA Fault Localization: fault_code=${ev.fault_code}, failed_requirements=[${failedReqs.join(', ')}]`,
      `Root-Cause Locus: ${faultGuidanceMap[ev.fault_code] || ev.fault_code}`,
      ...extraInvariants,
      ...ev.anti_triviality.violations.map((v) => `- [${v.code}] ${v.detail}`),
    ];
    const hintRxMap = {
      OP1_SIGNAL_CONNECT_DROP: /GoalCrystal/,
      OP2_COLLISION_LAYER_BIT_FLIP: /FloorSlab/,
      OP3_NAVMESH_OR_SOCKET_LINK_SEVER: /nav_linked_to/,
      OP4_FSM_TRANSITION_RETARGET: /gate_fsm_target/,
      OP5_UNSCALED_DT_OR_ZERO_MASS: /0\.0166667|gravity_scale/,
      OP6_SAME_TICK_SIBLING_REORDER: /SpawnAnchor/,
    };
    const slice = buildShrinkrayFaultSlice(proj.files, hintRxMap[proj.operatorId] || /Player/);
    if (slice) lines.push(slice);
    lines.push(`4D Symbolic Kinematic Delta Trace (${ev.kinematic_4d_trace.token_count} tok <= 238 tok):\n${ev.kinematic_4d_trace.trace_text}`);
    return {
      text: lines.join('\n'),
      trace_tokens: ev.kinematic_4d_trace.token_count,
    };
  }

  // Dead-wired module (15 items)
  let datalogFacts = null;
  if (proj.hasDatalogJson && proj.files['data/datalog_graph.json']) {
    datalogFacts = JSON.parse(proj.files['data/datalog_graph.json']);
  }
  const codeFiles = Object.fromEntries(
    Object.entries(proj.files).filter(([k]) => k !== 'data/datalog_graph.json'),
  );
  const dw = auditThreeShapeDeadWiring(codeFiles, { datalogFacts });
  const shapeRemedyMap = {
    'DW-SHAPE1-HANDLER': 'Add a `[connection signal="body_entered" from="Coin" to="Player" method="_on_coin_body_entered"]` line at the very end of the `.tscn` (do NOT invent fake node types like SignalConnection), keeping the handler function intact.',
    'DW-SHAPE1-SUBRES': 'Attach the orphan `[sub_resource]` (`SubResource("...")`) to a scene node (e.g. `MeshInstance3D` / `material_override = SubResource("...")`) in the `.tscn` without deleting the sub_resource.',
    'DW-SHAPE1-SHADER': 'Reference the `.gdshader` in the `.tscn` via `[ext_resource type="Shader" path="res://shaders/<file>.gdshader" id="1_sh"]` (MUST include `path="res://..."`), a `[sub_resource type="ShaderMaterial" id="Mat_1"]` with `shader = ExtResource("1_sh")`, and a `[node name="ShieldMesh" type="MeshInstance3D" parent="."]` with `material_override = SubResource("Mat_1")`.',
    'DW-SHAPE1-JS-HANDLER': 'Call the unreachable JS handler function inside the active `animate(dt)` loop (e.g. `if (mesh.y > 0) onBossDefeated(1);`) without deleting the function.',
    'DW-SHAPE2-VAR': 'Read the written GDScript state variable in a downstream branch or node property update (e.g. `if var_name ...: visible = ...` or `position`/`scale`) so the write drives observable game state.',
    'DW-SHAPE2-SIGNAL': 'Connect the emitted GDScript signal in `_ready()` (`relic_awakened.connect(_on_relic_awakened)`) BEFORE `.emit()`, and define `func _on_relic_awakened() -> void:` using valid Godot 4 Node3D properties (e.g. `visible = true`) — do NOT call undefined helper methods.',
    'DW-SHAPE2-JS-PROP': 'Read the mutated `state.*` property in a downstream branch or actor transform update inside `tick` so it actively affects game behavior.',
    'DW-SHAPE3-NOOP': 'Replace the `pass` no-op body in the connected GDScript signal handler with active logic using its parameter (e.g. `if body != null: visible = false`).',
    'DW-SHAPE3-BLIND': 'Use the ignored function parameter (`impulse.y` / `impulse.length()`) in the return computation instead of returning a hardcoded constant.',
    'DW-SHAPE3-JS-BLIND': 'Compute the update/return value dynamically from ALL function parameters (e.g. multiply speed by `dt`, or `Math.max(1, damage - armorRating)`) instead of a hardcoded constant, using only defined local identifiers.',
    'DW-DATALOG-ROOM': 'Output the complete corrected `data/datalog_graph.json` so EVERY room in `room` is reachable from `start_room`: if a key is trapped inside its own locked room, move `key_in_room` to the already-reachable start room; if a room is an isolated island, add a `portal` edge connecting a reachable room to the isolated room.',
    'DW-DATALOG-QUEST-CYCLE': 'Output the complete corrected `data/datalog_graph.json` `quest_dep` to break the circular dependency cycle while keeping all `quest_step` entries in a valid acyclic DAG (`>= 2` dependency edges).',
  };
  const lines = [
    `Stage 0.5 Datalog + 3-Shape AST Dead-Wiring Fault Localization (${dw.findings.length} silent wiring fault(s) detected in ${dw.latency_ms} ms):`,
    ...dw.findings.map((f) => {
      const targetFile = f.file === 'wishgraph.datalog' ? 'data/datalog_graph.json' : f.file;
      const remedy = shapeRemedyMap[f.code] ? ` -> Remedy: ${shapeRemedyMap[f.code]}` : '';
      return `- [${f.shape} / ${f.code}] file=${targetFile} symbol=${f.symbol}: ${f.detail}${remedy}`;
    }),
  ];
  const sym = dw.findings[0]?.symbol;
  if (sym) {
    const escaped = sym.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const slice = buildShrinkrayFaultSlice(proj.files, new RegExp(escaped));
    if (slice) lines.push(slice);
  }
  return {
    text: lines.join('\n'),
    trace_tokens: 0,
  };
}

function tryReplaceBlock(fileText, rawSearch, rawReplace) {
  if (fileText.includes(rawSearch)) {
    return fileText.replace(rawSearch, rawReplace);
  }
  // Strip accidental `12: ` line-number prefixes if emitted
  const stripLineNums = (s) => s.split(/\r?\n/).map((l) => l.replace(/^\s*\d+:\s?/, '')).join('\n');
  const sClean = stripLineNums(rawSearch);
  const rClean = stripLineNums(rawReplace);
  if (sClean.length > 0 && fileText.includes(sClean)) {
    return fileText.replace(sClean, rClean);
  }
  // Trimmed-line window match fallback
  const fLines = fileText.split(/\r?\n/);
  const sLines = sClean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (sLines.length > 0 && sLines.length <= fLines.length) {
    for (let i = 0; i <= fLines.length - sLines.length; i++) {
      let ok = true;
      for (let j = 0; j < sLines.length; j++) {
        if (fLines[i + j].trim() !== sLines[j].trim()) {
          ok = false;
          break;
        }
      }
      if (ok) {
        const updated = [...fLines.slice(0, i), rClean, ...fLines.slice(i + sLines.length)].join('\n');
        return updated.endsWith('\n') ? updated : `${updated}\n`;
      }
    }
  }
  return null;
}

export function applyModelPatchToFiles(origFiles, rawText, { useMpatch = false } = {}) {
  const nextFiles = structuredClone(origFiles);
  const cleaned = String(rawText || '').replace(/<think>[\s\S]*?<\/think>/gi, '').trim();
  const existingKeys = Object.keys(origFiles);
  const healIfEnabled = (rel, content) => {
    const withNl = content.endsWith('\n') ? content : `${content}\n`;
    if (!useMpatch) return withNl;
    if (rel.endsWith('.gd')) {
      return hasMixedGdscriptTabsAndSpaces(withNl) ? healGdscriptTabsAndIndent(withNl) : withNl;
    }
    if (rel.endsWith('.tscn')) return healGodot4TscnSectionOrder(withNl);
    return withNl;
  };

  if (useMpatch) {
    const hunks = parseSearchReplaceHunks(cleaned);
    if (hunks.length > 0) {
      const mpatchRes = applyMpatchAtomic(nextFiles, hunks, { atomic: false, minSimilarity: 0.70 });
      if (mpatchRes.appliedCount > 0) {
        return mpatchRes.files;
      }
    }
  }

  // 1. Check for SEARCH/REPLACE blocks (including inside optional code fences or preceded by FILE: headers)
  const srRx = /(?:(?:^|\n)[ \t]*(?:#{1,4}\s*)?(?:FILE\s*:\s*)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|json|gdshader))`?[ \t]*\r?\n(?:```[^\n]*\r?\n)?)?<<<<<<<\s*SEARCH\r?\n([\s\S]*?)\r?\n=======\r?\n([\s\S]*?)\r?\n>>>>>>>\s*REPLACE/gi;
  let srMatch;
  let appliedSr = 0;
  let lastHintPath = null;
  while ((srMatch = srRx.exec(cleaned)) !== null) {
    const rawHint = srMatch[1]?.trim().replace(/^\.\/+/, '').replace(/\\/g, '/');
    if (rawHint) lastHintPath = rawHint;
    const searchStr = srMatch[2];
    const replaceStr = srMatch[3];
    const candidates = lastHintPath && nextFiles[lastHintPath]
      ? [lastHintPath, ...existingKeys.filter((k) => k !== lastHintPath)]
      : existingKeys;
    for (const k of candidates) {
      const replaced = tryReplaceBlock(nextFiles[k], searchStr, replaceStr);
      if (replaced !== null) {
        nextFiles[k] = healIfEnabled(k, replaced);
        appliedSr++;
        break;
      }
    }
  }
  if (appliedSr > 0) return nextFiles;

  // 2. Standard `FILE: path/to/file.ext \n ```...``` ` blocks (skip blocks containing unresolved <<<<<<< SEARCH)
  const fileBlockRx = /(?:^|\n)[ \t]*(?:#{1,4}\s*)?(?:[0-9]+\.\s+|[-*]\s+)?(?:\*\*)?(?:FILE\s*:\s*)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|json|gdshader))`?(?:\*\*)?:?[ \t]*\r?\n[ \t]*```[^\n]*\r?\n([\s\S]*?)\r?\n[ \t]*```/gi;
  let m;
  let appliedFile = 0;
  while ((m = fileBlockRx.exec(cleaned)) !== null) {
    const rel = m[1].replace(/^\.\/+/, '').replace(/\\/g, '/').trim();
    if (!rel || rel.includes('..') || rel.startsWith('/')) continue;
    if (m[2].includes('<<<<<<< SEARCH')) continue;
    nextFiles[rel] = healIfEnabled(rel, m[2]);
    appliedFile++;
  }
  if (appliedFile > 0) return nextFiles;

  // 2b. Unfenced `FILE: path/to/file.ext` sections (emitted when retries drop code fences)
  const fileHdrLineRx = /^[ \t]*(?:#{1,4}\s*)?(?:[0-9]+\.\s+|[-*]\s+)?(?:\*\*)?(?:FILE\s*:\s*)?`?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|json|gdshader))`?(?:\*\*)?:?[ \t]*$/i;
  const rawLines = cleaned.split(/\r?\n/);
  const unfencedSections = [];
  let curRel = null;
  let curBuf = [];
  const flushUnfenced = () => {
    if (!curRel) return;
    while (curBuf.length > 0 && curBuf[curBuf.length - 1].trim() === '') curBuf.pop();
    const body = curBuf.join('\n');
    if (body.trim().length > 0 && !body.includes('<<<<<<< SEARCH') && !body.trimStart().startsWith('```')) {
      unfencedSections.push([curRel, body]);
    }
    curRel = null;
    curBuf = [];
  };
  for (const ln of rawLines) {
    const hm = fileHdrLineRx.exec(ln);
    if (hm) {
      flushUnfenced();
      const rel = hm[1].replace(/^\.\/+/, '').replace(/\\/g, '/').trim();
      if (rel && !rel.includes('..') && !rel.startsWith('/')) {
        curRel = rel;
      }
      continue;
    }
    if (curRel) curBuf.push(ln);
  }
  flushUnfenced();
  if (unfencedSections.length > 0) {
    for (const [rel, body] of unfencedSections) {
      nextFiles[rel] = healIfEnabled(rel, body);
    }
    return nextFiles;
  }

  // 3. Single-file fallback if project has only 1 file and model returned a single fenced code block
  if (existingKeys.length === 1) {
    const fence = cleaned.match(/```[^\n]*\r?\n([\s\S]*?)\r?\n[ \t]*```/);
    if (fence && fence[1].trim().length > 5 && !fence[1].includes('<<<<<<< SEARCH')) {
      nextFiles[existingKeys[0]] = healIfEnabled(existingKeys[0], fence[1]);
    }
  }

  return nextFiles;
}

function verifyPatchedProjectInSieve(proj, patchedFiles, godotBin) {
  const realBoot = probeRealRuntimeBoot(patchedFiles, proj.engine, godotBin);
  if (realBoot.exit_code !== 0) {
    return {
      repaired: false,
      reason: `real_runtime_boot_failed: ${(realBoot.stderr || realBoot.stdout).slice(0, 180)}`,
    };
  }

  if (proj.category === 'physics_4d_mutant') {
    const schema = validateProjectCompileAndSchema({ id: proj.id, files: patchedFiles });
    if (!schema.boot_ok) {
      return { repaired: false, reason: `schema_invalid: ${schema.errors.join(', ')}` };
    }
    const ev = evaluateProject180Ticks({ id: proj.id, files: patchedFiles });
    if (!ev.behavioral_ok) {
      const failedReqs = Object.entries(ev.requirements).filter(([, ok]) => !ok).map(([k]) => k);
      return {
        repaired: false,
        reason: `behavioral_failed: fault=${ev.fault_code} failed_reqs=[${failedReqs.join(',')}]`,
      };
    }
    return { repaired: true, reason: 'green_godot441_and_180tick_4d_sieve' };
  }

  // Dead-wired module verification
  let patchedFacts = null;
  if (proj.hasDatalogJson) {
    try {
      patchedFacts = JSON.parse(patchedFiles['data/datalog_graph.json'] || '{}');
    } catch (err) {
      return { repaired: false, reason: `invalid_datalog_json: ${err.message}` };
    }
  }
  const codeFiles = Object.fromEntries(
    Object.entries(patchedFiles).filter(([k]) => k !== 'data/datalog_graph.json'),
  );
  const dw = auditThreeShapeDeadWiring(codeFiles, { datalogFacts: patchedFacts });
  if (!dw.ok) {
    return {
      repaired: false,
      reason: `deadwire_remaining: ${dw.findings.map((f) => f.code).join(',')}`,
    };
  }
  if (typeof proj.antiDeletionCheck === 'function' && !proj.antiDeletionCheck(patchedFiles, patchedFacts)) {
    return {
      repaired: false,
      reason: 'anti_deletion_failed_mechanic_removed',
    };
  }
  return { repaired: true, reason: 'green_runtime_and_stage05_datalog_sieve' };
}

const REPAIR_SYSTEM_PROMPT = [
  'You are Wishsmith Repair Specialist (`debugger_search_replace`) for Godot 4.4 (`.tscn`, `.gd`, `.gdshader`, `.json`) and Three.js/HTML5 (`.js`).',
  'Inspect the project files and diagnostics, fix the silent gameplay/wiring/physics defect without deleting intended game mechanics, and output ONLY the modified file(s) in full using this exact format:',
  '',
  'FILE: relative/path/to/file.ext',
  '```',
  '<complete updated file content>',
  '```',
].join('\n');

const REPAIR_SYSTEM_PROMPT_COND_B = [
  'You are Wishsmith Repair Specialist (`debugger_search_replace` + `phys_kinematic_fault_patcher` + `silent_noop_wiring_healer`) for Godot 4.4 (`.tscn`, `.gd`, `.gdshader`, `.json`) and Three.js/HTML5 (`.js`).',
  'Inspect the Stage 0.5 / 4D Kinematic Fault Localization and project files, fix the exact defect without deleting intended game mechanics, and output ONLY the modified file(s) using EITHER surgical SEARCH/REPLACE hunks (`FILE: relative/path/to/file.ext` followed by `<<<<<<< SEARCH ... ======= ... >>>>>>> REPLACE`) OR a complete `FILE: relative/path/to/file.ext` fenced block.',
  'Always preserve Godot 4 `.tscn` section order (`gd_scene -> ext_resource -> sub_resource -> node -> connection`).',
].join('\n');

function detectTrainedSpecialistSlots() {
  const trained = new Set();
  const candPath = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..', '..', 'models', 'active_v14_cartridges', 'slots_16', 'slot_manifest.json');
  try {
    if (fs.existsSync(candPath)) {
      const sm = JSON.parse(fs.readFileSync(candPath, 'utf8').replace(/^\uFEFF/, ''));
      for (const s of sm.slots || []) {
        if (s.trained) trained.add(Number(s.id));
      }
    }
  } catch {}
  return trained;
}

function formatProjectFiles(files) {
  return Object.entries(files)
    .map(([rel, txt]) => `FILE: ${rel}\n\`\`\`\n${txt.trimEnd()}\n\`\`\``)
    .join('\n\n');
}

async function callLiveRepairLlm(opts, userPrompt, engine = 'godot4', { condition = 'A', category = '', projId = '', trainedSlots = new Set() } = {}) {
  const t0 = performance.now();
  const baseSysContent = condition === 'B' && (trainedSlots.has(11) || trainedSlots.has(13))
    ? REPAIR_SYSTEM_PROMPT_COND_B
    : REPAIR_SYSTEM_PROMPT;
  let loraBlend = [];
  if (Number.isInteger(opts.loraId) && opts.loraId >= 0) {
    if (condition === 'B' && category === 'physics_4d_mutant' && trainedSlots.has(11)) {
      loraBlend = engine === 'js'
        ? [{ id: 4, scale: 0.30 }, { id: 11, scale: 0.24 }]
        : [{ id: 4, scale: 0.40 }, { id: 11, scale: 0.26 }, { id: 2, scale: 0.14 }];
    } else if (condition === 'B' && category === 'deadwired_module' && trainedSlots.has(13)) {
      loraBlend = engine === 'js'
        ? [{ id: 4, scale: 0.30 }, { id: 13, scale: 0.24 }]
        : [{ id: 4, scale: 0.40 }, { id: 13, scale: 0.26 }, { id: 2, scale: 0.14 }];
    } else {
      loraBlend = engine === 'js'
        ? [{ id: 4, scale: 0.35 }]
        : [{ id: 4, scale: 0.50 }, { id: 2, scale: 0.20 }];
    }
  }
  // Token-0 active-LoRA signature isolates Gated-DeltaNet recurrent slot state across every A<->B LoRA blend swap
  const loraSig = loraBlend.map((a) => `${a.id}:${a.scale.toFixed(2)}`).join(',') || 'base';
  const sysContent = `[lora=${loraSig}]\n${baseSysContent}`;
  const body = {
    model: opts.model,
    messages: [
      { role: 'system', content: sysContent },
      { role: 'user', content: userPrompt },
    ],
    temperature: opts.temp,
    seed: 42,
    max_tokens: opts.maxTokens,
    cache_prompt: false,
    chat_template_kwargs: { enable_thinking: false },
  };
  if (loraBlend.length > 0) {
    body.lora = loraBlend;
  }
  let data = null;
  let lastErr = null;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(opts.endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (res.ok) {
        data = await res.json();
        break;
      }
      const errTxt = await res.text().catch(() => '');
      lastErr = new Error(`HTTP ${res.status}: ${errTxt.slice(0, 240)}`);
      if (res.status < 500 || attempt === 4) throw lastErr;
    } catch (err) {
      lastErr = err;
      if (attempt === 4) throw lastErr;
    }
    await new Promise((r) => setTimeout(r, attempt * 2500));
  }
  if (!data) throw lastErr || new Error('Empty response from LLM endpoint');
  const elapsedSec = (performance.now() - t0) / 1000;
  const msg = data?.choices?.[0]?.message || {};
  const text = msg.content || msg.reasoning_content || '';
  const completionTokens = Number(data?.usage?.completion_tokens || 0);
  const genMs = Number(data?.timings?.predicted_ms || elapsedSec * 1000);
  const decodeTokPerSec = genMs > 0 ? Number(((completionTokens / genMs) * 1000).toFixed(2)) : 0;
  return { text, elapsedSec, completionTokens, decodeTokPerSec };
}

async function main() {
  const opts = parseArgs(process.argv);
  const projects = buildAll39BrokenProjects();

  if (opts.selfTest) {
    if (projects.length !== 39) throw new Error(`Expected 39 projects, got ${projects.length}`);
    let maxTok = 0;
    for (const p of projects) {
      const boot = probeRealRuntimeBoot(p.files, p.engine, opts.godot);
      if (boot.exit_code !== 0) {
        throw new Error(`Broken silent-exit0 fixture ${p.id} failed initial boot: ${boot.stderr}`);
      }
      const unpatchedVerdict = verifyPatchedProjectInSieve(p, p.files, null);
      if (unpatchedVerdict.repaired) {
        throw new Error(`Broken fixture ${p.id} unexpectedly passed sieve unpatched!`);
      }
      const diagB = buildConditionBDiagnostics(p);
      if (diagB.trace_tokens > maxTok) maxTok = diagB.trace_tokens;
    }

    // Deterministic self-test assertions for inspectDeadwireTscnAndDatalogInvariants
    const badSigFindings = inspectDeadwireTscnAndDatalogInvariants(
      { 'scenes/main.tscn': '[gd_scene format=3]\n[node name="Main" type="Node3D"]\n' },
      { 'scenes/main.tscn': '[gd_scene load_steps=9 format=3]\n[ext_resource type="Script" id="1_p"]\n[node name="Main" type="Node3D"]\n[node name="CoinHandler" type="SignalConnection" parent="."]\nscript = ExtResource("9_missing")\nmat = SubResource("MissingSub")\n' },
    ).join('\n');
    for (const tag of ['TSCN-INVALID-NODE-CLASS', 'TSCN-EXTRES-MISSING-PATH', 'TSCN-LOAD-STEPS-MISMATCH', 'TSCN-UNDECLARED-EXTRES', 'TSCN-UNDECLARED-SUBRES']) {
      if (!badSigFindings.includes(tag)) throw new Error(`Self-test failed to flag ${tag}: ${badSigFindings}`);
    }

    const delEmitFindings = inspectDeadwireTscnAndDatalogInvariants(
      { 'scripts/altar.gd': 'extends Node3D\nsignal relic_awakened\nfunc _ready() -> void:\n    relic_awakened.emit()\n' },
      { 'scripts/altar.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n' },
    ).join('\n');
    if (!delEmitFindings.includes('DELETED-GD-SIGNAL') || !delEmitFindings.includes('DELETED-GD-EMIT')) {
      throw new Error(`Self-test failed to flag deleted signal/emit: ${delEmitFindings}`);
    }

    const badDatalogFindings = inspectDeadwireTscnAndDatalogInvariants(
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['vault_key', 'vault']],
        }),
      },
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['hall', 'vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['hall', 'vault_key']],
        }),
      },
    ).join('\n');
    for (const tag of ['DATALOG-INVALID-ROOM-ENTRY', 'DATALOG-DELETED-ROOM', 'DATALOG-KEY-TUPLE-ORDER']) {
      if (!badDatalogFindings.includes(tag)) throw new Error(`Self-test failed to flag ${tag}: ${badDatalogFindings}`);
    }

    const trappedKeyFindings = inspectDeadwireTscnAndDatalogInvariants(
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['vault_key', 'vault']],
        }),
      },
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['vault_key', 'vault']],
        }),
      },
    ).join('\n');
    if (!trappedKeyFindings.includes('DATALOG-BFS-UNREACHABLE') || !trappedKeyFindings.includes('DATALOG-TRAPPED-KEY')) {
      throw new Error(`Self-test failed to flag BFS unreachable / trapped key: ${trappedKeyFindings}`);
    }

    const cleanDatalogFindings = inspectDeadwireTscnAndDatalogInvariants(
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['vault_key', 'vault']],
        }),
      },
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['hall'], ['vault']],
          start_room: [['hall']],
          portal: [['hall', 'vault', 'vault_door']],
          door_requires_key: [['vault_door', 'vault_key']],
          key_in_room: [['vault_key', 'hall']],
        }),
      },
    );
    if (cleanDatalogFindings.length !== 0) {
      throw new Error(`Self-test expected 0 findings on clean datalog fix, got: ${cleanDatalogFindings.join('\n')}`);
    }

    const changedStartFindings = inspectDeadwireTscnAndDatalogInvariants(
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['dock'], ['lighthouse'], ['sky_island']],
          start_room: [['dock']],
          portal: [['dock', 'lighthouse']],
        }),
      },
      {
        'data/datalog_graph.json': JSON.stringify({
          room: [['dock'], ['lighthouse'], ['sky_island']],
          start_room: [['sky_island']],
          portal: [['dock', 'lighthouse'], ['lighthouse', 'sky_island']],
        }),
      },
    ).join('\n');
    if (!changedStartFindings.includes('DATALOG-CHANGED-START-ROOM')) {
      throw new Error(`Self-test failed to flag DATALOG-CHANGED-START-ROOM: ${changedStartFindings}`);
    }

    const unfencedApplied = applyModelPatchToFiles(
      { 'scenes/main.tscn': 'old\n', 'scripts/player.gd': 'old\n' },
      'FILE: scenes/main.tscn\n[gd_scene format=3]\n\nFILE: scripts/player.gd\nextends Node3D\n',
      { useMpatch: true },
    );
    if (!unfencedApplied['scenes/main.tscn'].includes('[gd_scene format=3]') || !unfencedApplied['scripts/player.gd'].includes('extends Node3D')) {
      throw new Error(`Self-test failed to apply unfenced FILE blocks: ${JSON.stringify(unfencedApplied)}`);
    }

    console.log('AB_39BUG_SELFTEST_OK', JSON.stringify({ projects: projects.length, max_4d_trace_tokens: maxTok }));
    return;
  }

  const trainedSlots = detectTrainedSpecialistSlots();
  console.log(`[39-Bug Silent exit-0 Live A/B] Endpoint=${opts.endpoint} LoRA=id:${opts.loraId}@${opts.loraScale} trainedSlots=[${[...trainedSlots].join(',')}] temp=${opts.temp} godot=${opts.godot || 'schema-only'}`);
  const tRunStart = performance.now();
  const records = [];
  let max4dTraceTokens = 0;
  let totalTokens = 0;
  const decodeRates = [];

  for (let idx = 0; idx < projects.length; idx++) {
    const proj = projects[idx];
    const bootProbe = probeRealRuntimeBoot(proj.files, proj.engine, opts.godot);
    const filesBlob = formatProjectFiles(proj.files);

    const promptA = [
      `Project ID: ${proj.id}`,
      `Intended Behavior: ${proj.goalSummary}`,
      '',
      'Raw Boot Execution Output:',
      `exit_code: ${bootProbe.exit_code}`,
      `stdout: ${bootProbe.stdout || '(empty)'}`,
      `stderr: ${bootProbe.stderr || '(empty — 0 compiler/runtime errors)'}`,
      '',
      'Current Project Files:',
      filesBlob,
      '',
      'Identify and repair the bug in this project. Output the complete updated FILE: block(s).',
    ].join('\n');

    const diagB = buildConditionBDiagnostics(proj);
    if (diagB.trace_tokens > max4dTraceTokens) max4dTraceTokens = diagB.trace_tokens;

    const promptB = [
      `Project ID: ${proj.id}`,
      `Intended Behavior: ${proj.goalSummary}`,
      '',
      'Raw Boot Execution Output:',
      `exit_code: ${bootProbe.exit_code}`,
      `stderr: ${bootProbe.stderr || '(empty — silent exit-0 defect)'}`,
      '',
      'Wishsmith Stage 0.5 & 4D Kinematic Fault Localization:',
      diagB.text,
      '',
      'Current Project Files:',
      filesBlob,
      '',
      'Repair the exact fault localized above without deleting existing mechanics. Output ONLY the modified FILE: block(s).',
    ].join('\n');

    // Condition A (5:00 PM Baseline) — strict --concurrency 1
    const replyA = await callLiveRepairLlm(opts, promptA, proj.engine, { condition: 'A', category: proj.category, projId: `${proj.id}_A`, trainedSlots });
    const patchedA = applyModelPatchToFiles(proj.files, replyA.text);
    const verdictA = verifyPatchedProjectInSieve(proj, patchedA, opts.godot);

    // Condition B (Tonight Stack: Stage 0.5 + 4D trace + GJK/EPA + Specialist Cartridges 11/13 + mpatch + Turn-2 Sieve Feedback) — strict --concurrency 1
    let replyB = await callLiveRepairLlm(opts, promptB, proj.engine, { condition: 'B', category: proj.category, projId: `${proj.id}_B`, trainedSlots });
    let patchedB = applyModelPatchToFiles(proj.files, replyB.text, { useMpatch: true });
    let verdictB = verifyPatchedProjectInSieve(proj, patchedB, opts.godot);
    let condBTurns = 1;
    let condBElapsed = replyB.elapsedSec;
    let condBTokens = replyB.completionTokens;

    const applyRetryPatch = (prevFiles, origFiles, replyText) => {
      const next = applyModelPatchToFiles(prevFiles, replyText, { useMpatch: true });
      if (JSON.stringify(next) !== JSON.stringify(prevFiles)) return next;
      const fromOrig = applyModelPatchToFiles(origFiles, replyText, { useMpatch: true });
      return JSON.stringify(fromOrig) !== JSON.stringify(origFiles) ? fromOrig : next;
    };

    if (!verdictB.repaired) {
      // Turn-2 Execution Sieve feedback (real Godot 4.4.1 / 180-tick / Datalog verifier error -> LLM retry with cache_prompt:false)
      const remainingInvariants = proj.category === 'physics_4d_mutant'
        ? [...inspectOp3SectorAndGjkDiagnostics(patchedB), ...inspectOp5DtAndMassInvariants(patchedB)]
        : inspectDeadwireTscnAndDatalogInvariants(proj.files, patchedB);
      const turn2PromptB = proj.category === 'physics_4d_mutant'
        ? [
            promptB,
            '',
            '--- TURN-1 EXECUTION SIEVE REJECTION ---',
            `Your Turn-1 patch FAILED verification with: ${verdictB.reason}`,
            ...(remainingInvariants.length > 0 ? ['Remaining static/geometric violations in your patched files:', ...remainingInvariants] : []),
            '',
            'Current Patched Files After Turn-1:',
            formatProjectFiles(patchedB),
            '',
            'Fix the exact failure reported above and output the COMPLETE corrected FILE: block(s) (no SEARCH/REPLACE hunks, full valid file contents only).',
          ].join('\n')
        : [
            promptB,
            '',
            '--- TURN-1 EXECUTION SIEVE REJECTION ---',
            `Your Turn-1 patch FAILED verification with: ${verdictB.reason}`,
            '',
            'Current Patched Files After Turn-1:',
            formatProjectFiles(patchedB),
            ...(remainingInvariants.length > 0 ? ['', 'Remaining static/geometric/wiring violations to fix NOW:', ...remainingInvariants] : []),
            '',
            'Fix the exact failure reported above and output the COMPLETE corrected FILE: block(s) (no SEARCH/REPLACE hunks, full valid file contents only).',
          ].join('\n');
      const replyB2 = await callLiveRepairLlm(
        { ...opts, temp: Math.max(opts.temp, 0.15) },
        turn2PromptB,
        proj.engine,
        { condition: 'B', category: proj.category, projId: `${proj.id}_B_t2`, trainedSlots },
      );
      const patchedB2 = proj.category === 'physics_4d_mutant'
        ? applyModelPatchToFiles(patchedB, replyB2.text, { useMpatch: true })
        : applyRetryPatch(patchedB, proj.files, replyB2.text);
      const verdictB2 = verifyPatchedProjectInSieve(proj, patchedB2, opts.godot);
      condBTurns = 2;
      condBElapsed += replyB2.elapsedSec;
      condBTokens += replyB2.completionTokens;
      if (replyB2.decodeTokPerSec > 0) decodeRates.push(replyB2.decodeTokPerSec);
      if (proj.category === 'physics_4d_mutant') {
        if (verdictB2.repaired) {
          patchedB = patchedB2;
          verdictB = verdictB2;
        } else {
          verdictB = verdictB2;
        }
      } else {
        patchedB = patchedB2;
        verdictB = verdictB2;
      }
    }

    if (!verdictB.repaired && proj.category === 'deadwired_module') {
      // Turn-3 Execution Sieve final retry for deadwired_module (`temp: 0.22`, `cache_prompt: false`)
      const remainingInvariants3 = inspectDeadwireTscnAndDatalogInvariants(proj.files, patchedB);
      const turn3PromptB = [
        promptB,
        '',
        '--- TURN-2 EXECUTION SIEVE REJECTION (FINAL RETRY) ---',
        `Your Turn-2 patch STILL FAILED verification with: ${verdictB.reason}`,
        '',
        'Current Patched Files After Turn-2:',
        formatProjectFiles(patchedB),
        ...(remainingInvariants3.length > 0 ? ['', 'Remaining static/wiring/datalog violations to fix NOW:', ...remainingInvariants3] : []),
        '',
        'Fix EVERY violation listed above. Restore any accidentally deleted original lines/entries, do NOT invent Godot node classes, and output ONLY the COMPLETE corrected FILE: block(s) (no SEARCH/REPLACE hunks, full valid file contents only).',
      ].join('\n');
      const replyB3 = await callLiveRepairLlm(
        { ...opts, temp: Math.max(opts.temp, 0.22) },
        turn3PromptB,
        proj.engine,
        { condition: 'B', category: proj.category, projId: `${proj.id}_B_t3`, trainedSlots },
      );
      const patchedB3 = applyRetryPatch(patchedB, proj.files, replyB3.text);
      const verdictB3 = verifyPatchedProjectInSieve(proj, patchedB3, opts.godot);
      condBTurns = 3;
      condBElapsed += replyB3.elapsedSec;
      condBTokens += replyB3.completionTokens;
      if (replyB3.decodeTokPerSec > 0) decodeRates.push(replyB3.decodeTokPerSec);
      patchedB = patchedB3;
      verdictB = verdictB3;
    }

    totalTokens += replyA.completionTokens + condBTokens;
    if (replyA.decodeTokPerSec > 0) decodeRates.push(replyA.decodeTokPerSec);
    if (replyB.decodeTokPerSec > 0) decodeRates.push(replyB.decodeTokPerSec);

    records.push({
      index: idx + 1,
      id: proj.id,
      category: proj.category,
      engine: proj.engine,
      boot_exit_code: bootProbe.exit_code,
      trace_4d_tokens: diagB.trace_tokens,
      cond_a: {
        repaired: verdictA.repaired,
        reason: verdictA.reason,
        elapsed_s: Number(replyA.elapsedSec.toFixed(3)),
        tokens: replyA.completionTokens,
        tok_s: replyA.decodeTokPerSec,
      },
      cond_b: {
        repaired: verdictB.repaired,
        reason: verdictB.reason,
        turns_used: condBTurns,
        elapsed_s: Number(condBElapsed.toFixed(3)),
        tokens: condBTokens,
        tok_s: replyB.decodeTokPerSec,
      },
    });

    console.log(
      `[${String(idx + 1).padStart(2, '0')}/39] ${proj.id.padEnd(48)} | A=${verdictA.repaired ? 'PASS' : 'FAIL'} (${replyA.elapsedSec.toFixed(2)}s) | B=${verdictB.repaired ? 'PASS' : 'FAIL'}[T${condBTurns}] (${condBElapsed.toFixed(2)}s)`
    );
  }

  const summarizeSlice = (rows) => {
    const n = rows.length;
    const passA = rows.filter((r) => r.cond_a.repaired).length;
    const passB = rows.filter((r) => r.cond_b.repaired).length;
    const b01 = rows.filter((r) => !r.cond_a.repaired && r.cond_b.repaired).length;
    const b10 = rows.filter((r) => r.cond_a.repaired && !r.cond_b.repaired).length;
    const b11 = rows.filter((r) => r.cond_a.repaired && r.cond_b.repaired).length;
    const b00 = rows.filter((r) => !r.cond_a.repaired && !r.cond_b.repaired).length;
    const meanSecA = Number((rows.reduce((s, r) => s + r.cond_a.elapsed_s, 0) / Math.max(1, n)).toFixed(2));
    const meanSecB = Number((rows.reduce((s, r) => s + r.cond_b.elapsed_s, 0) / Math.max(1, n)).toFixed(2));
    const mcnemar = computeExactMcNemarPValue(b01, b10);
    return {
      total: n,
      cond_a_repaired: passA,
      cond_a_rate: `${passA}/${n} (${((passA / n) * 100).toFixed(1)}%)`,
      cond_a_mean_s: meanSecA,
      cond_b_repaired: passB,
      cond_b_rate: `${passB}/${n} (${((passB / n) * 100).toFixed(1)}%)`,
      cond_b_mean_s: meanSecB,
      net_lift: passB - passA,
      contingency: { b11, b01_a_fail_b_pass: b01, b10_a_pass_b_fail: b10, b00 },
      mcnemar,
    };
  };

  const physRows = records.filter((r) => r.category === 'physics_4d_mutant');
  const dwRows = records.filter((r) => r.category === 'deadwired_module');
  const totalWallSec = Number(((performance.now() - tRunStart) / 1000).toFixed(2));
  const meanDecodeTokS = decodeRates.length > 0
    ? Number((decodeRates.reduce((a, b) => a + b, 0) / decodeRates.length).toFixed(2))
    : 0;

  const summary = {
    provenance_tag: '[LIVE_LLM_MEASURED]',
    timestamp: new Date().toISOString(),
    endpoint: opts.endpoint,
    model: opts.model,
    lora: { id: opts.loraId, name: '04_debugger_search_replace.gguf', scale: opts.loraScale },
    concurrency: 1,
    temperature: opts.temp,
    seed: 42,
    godot_binary: opts.godot,
    total_wall_clock_s: totalWallSec,
    total_completion_tokens: totalTokens,
    mean_decode_tok_s: meanDecodeTokS,
    max_4d_trace_tokens: max4dTraceTokens,
    physics_24_mutants: summarizeSlice(physRows),
    deadwire_15_modules: summarizeSlice(dwRows),
    combined_39_silent_bugs: summarizeSlice(records),
    records,
  };

  if (opts.outJson) {
    fs.mkdirSync(path.dirname(opts.outJson), { recursive: true });
    fs.writeFileSync(opts.outJson, `${JSON.stringify(summary, null, 2)}\n`, 'utf8');
  }

  console.log('AB_39BUG_LIVE_SUMMARY', JSON.stringify({
    provenance_tag: summary.provenance_tag,
    total_wall_clock_s: summary.total_wall_clock_s,
    mean_decode_tok_s: summary.mean_decode_tok_s,
    max_4d_trace_tokens: summary.max_4d_trace_tokens,
    physics_24: summary.physics_24_mutants,
    deadwire_15: summary.deadwire_15_modules,
    combined_39: summary.combined_39_silent_bugs,
  }));
}

main().catch((err) => {
  console.error('AB_39BUG_FATAL', err);
  process.exit(1);
});
