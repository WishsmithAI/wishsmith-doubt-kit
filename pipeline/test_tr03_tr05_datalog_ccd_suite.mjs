#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — Stage 0.5 `TR-03` & `TR-05` Single-Variable Causal Ablation,
 * `<1 ms` Datalog/Dead-Wiring, `<0.05 ms` Interval Jump, `Box3D` CCD & `>=95%` Mutant-Kill Suite
 * (`pipeline/test_tr03_tr05_datalog_ccd_suite.mjs`)
 *
 * Verifies all 3 `Blocker D` (`arXiv:2610.41604`) single-variable causal ablations:
 *   - Ablation 1: Without vs With Datalog + 3-Shape Dead-Wiring Gate on 30-item mini `DeadWireBench`
 *     (15 clean + 15 exit-0 dead-wired across Shapes 1, 2, 3 & Datalog topology/quest cycles)
 *     + incremental `FlowLog` `retractFact` equivalence & `<1.0 ms` mean latency SLA.
 *   - Ablation 2: Discrete 60 Hz endpoint overlap vs `verifySweptBox3dCcd` + `verifyIntervalJumpClearance`
 *     across 12 `C1`/`C2` high-speed thin-slab tunneling & `60 Hz vs 240 Hz` 750 mm jump-arc cases (`<0.1 ms`).
 *   - Ablation 3: 1-Requirement-1-Mutant audit across all 6 `SIX_COUNTERFACTUAL_OPERATORS` (24 mutants)
 *     proving 100% post-fixup compile/boot validity (`boot_ok === true`), `100%` (`>=95%`) behavioral
 *     mutant kill rate, anti-triviality spoof rejection, and `<450`-token 4D symbolic delta traces.
 */
import assert from 'node:assert/strict';
import {
  EmbeddedDatalogEngine,
  Interval,
  auditThreeShapeDeadWiring,
  verifyIntervalJumpClearance,
} from '../doubt-kit/formal/ascent_datalog_deadwire_gate.mjs';
import {
  SIX_COUNTERFACTUAL_OPERATORS,
  applyMutateAndFixup,
  createCanonicalBaseProject,
  evaluateProject180Ticks,
  serialize4dKinematicDeltaTrace,
  validateProjectCompileAndSchema,
  verifyAntiTrivialityProgress,
  verifySweptBox3dCcd,
} from '../doubt-kit/physics/mutate_fixup_and_ccd_oracle.mjs';

// ============================================================================
// ABLATION 1: 30-Item Mini `DeadWireBench` (15 Clean + 15 Exit-0 Dead-Wired)
// ============================================================================

const DEADWIRE_BENCH_30 = [
  // --- 15 CLEAN ITEMS (0 false positives) ---
  {
    id: 'DW_CLEAN_01_gd_coin_pickup_hud',
    kind: 'clean',
    files: {
      'scenes/main.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Script" path="res://scripts/player.gd" id="1_p"]',
        '[node name="Main" type="Node3D"]',
        '[node name="Player" type="CharacterBody3D" parent="."]',
        'script = ExtResource("1_p")',
        '[node name="Coin" type="Area3D" parent="."]',
        '[connection signal="body_entered" from="Coin" to="Player" method="_on_coin_body_entered"]',
      ].join('\n'),
      'scripts/player.gd': [
        'extends CharacterBody3D',
        'var score: int = 0',
        'func _physics_process(delta: float) -> void:',
        '    velocity.x = 4.0 * delta * 60.0',
        '    move_and_slide()',
        'func _on_coin_body_entered(_body: Node3D) -> void:',
        '    score += 10',
        '    if score >= 10:',
        '        visible = true',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_02_gd_code_connect_signal',
    kind: 'clean',
    files: {
      'scripts/switch.gd': [
        'extends Node3D',
        'signal gate_opened',
        'var is_open: bool = false',
        'func _ready() -> void:',
        '    gate_opened.connect(_on_gate_opened)',
        '    gate_opened.emit()',
        'func _on_gate_opened() -> void:',
        '    is_open = true',
        '    if is_open:',
        '        position.y = 2.0',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_03_datalog_multi_key_chain',
    kind: 'clean',
    files: {
      'scripts/nav.gd': [
        'extends Node3D',
        'func _ready() -> void:',
        '    position = Vector3.ZERO',
      ].join('\n'),
    },
    datalogFacts: {
      room: [['courtyard'], ['armory'], ['watchtower'], ['sanctum']],
      start_room: [['courtyard']],
      portal: [
        ['courtyard', 'armory', 'd_open'],
        ['courtyard', 'watchtower', 'd_bronze'],
        ['watchtower', 'sanctum', 'd_silver'],
      ],
      key_in_room: [['bronze_key', 'armory'], ['silver_key', 'watchtower']],
      door_requires_key: [['d_bronze', 'bronze_key'], ['d_silver', 'silver_key']],
    },
  },
  {
    id: 'DW_CLEAN_04_datalog_acyclic_quest_dag',
    kind: 'clean',
    files: {
      'scripts/quest.gd': [
        'extends Node3D',
        'var stage: int = 1',
        'func _process(_delta: float) -> void:',
        '    if stage > 0:',
        '        visible = true',
      ].join('\n'),
    },
    datalogFacts: {
      quest_step: [['find_map'], ['enter_mine'], ['smelt_ore'], ['forge_crest']],
      quest_dep: [['forge_crest', 'smelt_ore'], ['smelt_ore', 'enter_mine'], ['enter_mine', 'find_map']],
    },
  },
  {
    id: 'DW_CLEAN_05_tscn_wired_subresource_and_shader',
    kind: 'clean',
    files: {
      'shaders/water.gdshader': 'shader_type spatial;\nvoid fragment() { ALBEDO = vec3(0.1, 0.4, 0.8); }\n',
      'scenes/pond.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Shader" path="res://shaders/water.gdshader" id="1_sh"]',
        '[sub_resource type="ShaderMaterial" id="Mat_water"]',
        'shader = ExtResource("1_sh")',
        '[sub_resource type="PlaneMesh" id="Mesh_pond"]',
        'material = SubResource("Mat_water")',
        '[node name="Pond" type="MeshInstance3D"]',
        'mesh = SubResource("Mesh_pond")',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_06_gd_combat_damage_mitigation',
    kind: 'clean',
    files: {
      'scripts/combat.gd': [
        'extends Node3D',
        'var hp: float = 100.0',
        'var armor: float = 5.0',
        'func _ready() -> void:',
        '    apply_hit(20.0)',
        'func apply_hit(damage: float) -> void:',
        '    var net: float = max(1.0, damage - armor)',
        '    hp -= net',
        '    if hp <= 0.0:',
        '        visible = false',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_07_gd_impulse_booster_helper',
    kind: 'clean',
    files: {
      'scripts/jumper.gd': [
        'extends CharacterBody3D',
        'func _physics_process(delta: float) -> void:',
        '    velocity.y = compute_boost(6.5, delta)',
        '    move_and_slide()',
        'func compute_boost(impulse: float, dt: float) -> float:',
        '    return impulse - 9.8 * dt',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_08_gd_shield_branch_read',
    kind: 'clean',
    files: {
      'scripts/shield.gd': [
        'extends Node3D',
        'var shield_active: bool = true',
        'var energy: float = 50.0',
        'func _process(delta: float) -> void:',
        '    if shield_active:',
        '        energy -= 2.0 * delta',
        '    if energy <= 0.0:',
        '        shield_active = false',
        '        visible = shield_active',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_09_gd_callable_deferred_helper',
    kind: 'clean',
    files: {
      'scripts/spawner.gd': [
        'extends Node3D',
        'var spawned_count: int = 0',
        'func _ready() -> void:',
        '    call_deferred("_spawn_wave", 3)',
        'func _spawn_wave(amount: int) -> void:',
        '    spawned_count += amount',
        '    if spawned_count > 0:',
        '        scale = Vector3.ONE',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_10_gd_character_slide_controller',
    kind: 'clean',
    files: {
      'scripts/mover.gd': [
        'extends CharacterBody3D',
        'var base_speed: float = 5.0',
        'func _physics_process(_delta: float) -> void:',
        '    velocity.x = base_speed',
        '    move_and_slide()',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_11_threejs_raf_loop_and_hud',
    kind: 'clean',
    files: {
      'game.js': [
        'let score = 0;',
        'const mesh = { position: { x: 0 } };',
        'const hud = { textContent: "" };',
        'function collectOrb(points) {',
        '  score += points;',
        '  hud.textContent = String(score);',
        '}',
        'function animate(dt) {',
        '  mesh.position.x += 3.5 * dt;',
        '  if (mesh.position.x > 2.0) collectOrb(5);',
        '}',
        'requestAnimationFrame(animate);',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_12_threejs_keydown_listener',
    kind: 'clean',
    files: {
      'controls.js': [
        'let steerDir = 0;',
        'const player = { x: 0 };',
        'function onKeyDown(ev) {',
        '  steerDir = ev.key === "ArrowRight" ? 1 : -1;',
        '}',
        'function tick(dt) {',
        '  player.x += steerDir * 4.0 * dt;',
        '}',
        'window.addEventListener("keydown", onKeyDown);',
        'requestAnimationFrame(tick);',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_13_threejs_state_object_dash',
    kind: 'clean',
    files: {
      'dash.js': [
        'const state = { stamina: 100 };',
        'const rig = { vx: 0 };',
        'function triggerDash(impulse) {',
        '  if (state.stamina >= 20) {',
        '    state.stamina -= 20;',
        '    rig.vx = impulse;',
        '  }',
        '}',
        'triggerDash(8.0);',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_14_threejs_ballistic_helper',
    kind: 'clean',
    files: {
      'jump_math.js': [
        'function computeApexVelocity(targetHeight, gravity) {',
        '  return Math.sqrt(2 * gravity * targetHeight);',
        '}',
        'export function launchPlayer(actor, h) {',
        '  actor.vy = computeApexVelocity(h, 9.81);',
        '  return actor.vy;',
        '}',
      ].join('\n'),
    },
  },
  {
    id: 'DW_CLEAN_15_html5_embedded_canvas_script',
    kind: 'clean',
    files: {
      'index.html': [
        '<!doctype html><canvas id="c"></canvas><script>',
        'let wave = 1;',
        'function advanceWave(step) {',
        '  wave += step;',
        '  return wave;',
        '}',
        'window.onload = () => { if (advanceWave(1) > 1) console.log(wave); };',
        '</script>',
      ].join('\n'),
    },
  },

  // --- 15 EXIT-0 DEAD-WIRED ITEMS (all syntactically valid, caught pre-inference) ---
  {
    id: 'DW_BUG_01_shape1_unconnected_gd_signal_handler',
    kind: 'deadwired',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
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
  },
  {
    id: 'DW_BUG_02_shape1_orphan_tscn_subresource',
    kind: 'deadwired',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    files: {
      'scenes/arena.tscn': [
        '[gd_scene format=3]',
        '[sub_resource type="StandardMaterial3D" id="Mat_orphan_glow"]',
        'albedo_color = Color(1, 0.5, 0, 1)',
        '[node name="Arena" type="Node3D"]',
      ].join('\n'),
    },
  },
  {
    id: 'DW_BUG_03_shape1_unreferenced_gdshader',
    kind: 'deadwired',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
    files: {
      'shaders/unused_shield.gdshader': 'shader_type spatial;\nvoid fragment() { ALBEDO = vec3(0.0, 1.0, 1.0); }\n',
      'scenes/arena.tscn': '[gd_scene format=3]\n[node name="Arena" type="Node3D"]\n',
    },
  },
  {
    id: 'DW_BUG_04_shape1_unreachable_threejs_handler',
    kind: 'deadwired',
    targetShape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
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
  },
  {
    id: 'DW_BUG_05_shape2_gd_score_written_never_read',
    kind: 'deadwired',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    files: {
      'scenes/main.tscn': [
        '[gd_scene format=3]',
        '[ext_resource type="Script" path="res://scripts/collector.gd" id="1_c"]',
        '[node name="Main" type="Node3D"]',
        '[node name="Player" type="CharacterBody3D" parent="."]',
        'script = ExtResource("1_c")',
        '[connection signal="body_entered" from="Main" to="Player" method="_on_pickup"]',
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
  },
  {
    id: 'DW_BUG_06_shape2_gd_shield_flag_inert',
    kind: 'deadwired',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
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
  },
  {
    id: 'DW_BUG_07_shape2_gd_emitted_signal_no_listener',
    kind: 'deadwired',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
    files: {
      'scripts/altar.gd': [
        'extends Node3D',
        'signal relic_awakened',
        'func _ready() -> void:',
        '    relic_awakened.emit()',
      ].join('\n'),
    },
  },
  {
    id: 'DW_BUG_08_shape2_threejs_state_prop_never_read',
    kind: 'deadwired',
    targetShape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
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
  },
  {
    id: 'DW_BUG_09_shape3_gd_connected_pass_noop_stub',
    kind: 'deadwired',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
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
  },
  {
    id: 'DW_BUG_10_shape3_gd_param_blind_constant_return',
    kind: 'deadwired',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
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
  },
  {
    id: 'DW_BUG_11_shape3_threejs_dt_blind_step_stub',
    kind: 'deadwired',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
    files: {
      'stepper.js': [
        'const cube = { x: 0 };',
        'function updatePhysics(dt) {',
        '  cube.x += 0.16;',
        '}',
        'requestAnimationFrame(updatePhysics);',
      ].join('\n'),
    },
  },
  {
    id: 'DW_BUG_12_shape3_threejs_damage_blind_constant_stub',
    kind: 'deadwired',
    targetShape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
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
  },
  {
    id: 'DW_BUG_13_datalog_self_locked_vault_room',
    kind: 'deadwired',
    targetShape: 'DATALOG_UNREACHABLE_ROOM',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
    },
    datalogFacts: {
      room: [['hall'], ['vault']],
      start_room: [['hall']],
      portal: [['hall', 'vault', 'vault_door']],
      door_requires_key: [['vault_door', 'vault_key']],
      key_in_room: [['vault_key', 'vault']],
    },
  },
  {
    id: 'DW_BUG_14_datalog_circular_quest_dependency',
    kind: 'deadwired',
    targetShape: 'DATALOG_QUEST_CYCLE',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
    },
    datalogFacts: {
      quest_step: [['craft_seal'], ['open_crypt'], ['defeat_warden']],
      quest_dep: [
        ['craft_seal', 'open_crypt'],
        ['open_crypt', 'defeat_warden'],
        ['defeat_warden', 'craft_seal'],
      ],
    },
  },
  {
    id: 'DW_BUG_15_datalog_severed_portal_island_room',
    kind: 'deadwired',
    targetShape: 'DATALOG_UNREACHABLE_ROOM',
    files: {
      'scripts/ok.gd': 'extends Node3D\nfunc _ready() -> void:\n    visible = true\n',
    },
    datalogFacts: {
      room: [['dock'], ['lighthouse'], ['sky_island']],
      start_room: [['dock']],
      portal: [['dock', 'lighthouse']],
    },
  },
];

function verifyIncrementalDatalogRetraction() {
  const latencies = [];

  // Test A: Iterative multi-key unlock + retractFact('key_in_room', ...) matches scratch evaluation
  const eng = new EmbeddedDatalogEngine();
  eng.assertFacts({
    room: [['foyer'], ['armory'], ['keep'], ['throne']],
    start_room: [['foyer']],
    portal: [
      ['foyer', 'armory', 'd_free'],
      ['foyer', 'keep', 'd_iron'],
      ['keep', 'throne', 'd_gold'],
    ],
    key_in_room: [['iron_key', 'armory'], ['gold_key', 'keep']],
    door_requires_key: [['d_iron', 'iron_key'], ['d_gold', 'gold_key']],
  });
  const initRes = eng.evaluate();
  latencies.push(initRes.latency_ms);
  assert.deepEqual(initRes.unreachable_rooms, []);
  assert.equal(initRes.reachable_rooms.length, 4);

  const ret1 = eng.retractFact('key_in_room', 'iron_key', 'armory');
  latencies.push(ret1.latency_ms);
  assert.ok(ret1.latency_ms < 1.0, `retractFact exceeded <1ms: ${ret1.latency_ms}ms`);
  assert.deepEqual(eng.query('unreachable_room').map((t) => t[0]), ['keep', 'throne']);

  // Verify exact agreement with fresh from-scratch fixpoint
  const scratch = new EmbeddedDatalogEngine();
  scratch.assertFacts({
    room: [['foyer'], ['armory'], ['keep'], ['throne']],
    start_room: [['foyer']],
    portal: [
      ['foyer', 'armory', 'd_free'],
      ['foyer', 'keep', 'd_iron'],
      ['keep', 'throne', 'd_gold'],
    ],
    key_in_room: [['gold_key', 'keep']],
    door_requires_key: [['d_iron', 'iron_key'], ['d_gold', 'gold_key']],
  });
  scratch.evaluate();
  assert.deepEqual(eng.query('reachable_room'), scratch.query('reachable_room'));
  assert.deepEqual(eng.query('unreachable_room'), scratch.query('unreachable_room'));

  // Test B: Disconnected self-supporting room cycle (`foyer -> loop_a <-> loop_b`) leaves ZERO ghost cycle on retract
  const cycEng = new EmbeddedDatalogEngine();
  cycEng.assertFacts({
    room: [['foyer'], ['loop_a'], ['loop_b']],
    start_room: [['foyer']],
    portal: [['foyer', 'loop_a'], ['loop_a', 'loop_b'], ['loop_b', 'loop_a']],
  });
  cycEng.evaluate();
  assert.deepEqual(cycEng.query('unreachable_room'), []);
  const retCycle = cycEng.retractFact('portal', 'foyer', 'loop_a');
  latencies.push(retCycle.latency_ms);
  assert.ok(retCycle.latency_ms < 1.0);
  assert.deepEqual(cycEng.query('unreachable_room').map((t) => t[0]), ['loop_a', 'loop_b']);

  // Test C: Alternate path rederivation into cycle (`foyer -> bridge -> loop_b <-> loop_a`)
  const altEng = new EmbeddedDatalogEngine();
  altEng.assertFacts({
    room: [['foyer'], ['bridge'], ['loop_a'], ['loop_b']],
    start_room: [['foyer']],
    portal: [
      ['foyer', 'loop_a'],
      ['foyer', 'bridge'],
      ['bridge', 'loop_b'],
      ['loop_a', 'loop_b'],
      ['loop_b', 'loop_a'],
    ],
  });
  altEng.evaluate();
  const retShortcut = altEng.retractFact('portal', 'foyer', 'loop_a');
  latencies.push(retShortcut.latency_ms);
  assert.ok(retShortcut.latency_ms < 1.0);
  assert.deepEqual(altEng.query('unreachable_room'), []);

  // Test D: Quest dependency cycle retraction (`q1 -> q2 -> q3 -> q1`) & orphan signal retraction
  const qEng = new EmbeddedDatalogEngine();
  qEng.assertFacts({
    quest_step: [['q1'], ['q2'], ['q3']],
    quest_dep: [['q1', 'q2'], ['q2', 'q3'], ['q3', 'q1']],
    signal_decl: [['Chest', 'opened']],
    signal_emit: [['Chest', 'opened']],
    handler_fn: [['Hud', '_on_chest_opened']],
    signal_conn: [['Chest', 'opened', 'Hud', '_on_chest_opened']],
  });
  qEng.evaluate();
  assert.deepEqual(qEng.query('quest_cycle').map((t) => t[0]), ['q1', 'q2', 'q3']);
  assert.deepEqual(qEng.query('orphan_signal_emit'), []);
  assert.deepEqual(qEng.query('orphan_signal_handler'), []);

  const retQuest = qEng.retractFact('quest_dep', 'q3', 'q1');
  const retSig = qEng.retractFact('signal_conn', 'Chest', 'opened', 'Hud', '_on_chest_opened');
  latencies.push(retQuest.latency_ms, retSig.latency_ms);
  assert.deepEqual(qEng.query('quest_cycle'), []);
  assert.deepEqual(qEng.query('orphan_signal_emit'), [['Chest', 'opened']]);
  assert.deepEqual(qEng.query('orphan_signal_handler'), [['Hud', '_on_chest_opened']]);

  const meanRetractMs = Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(4));
  const maxRetractMs = Math.max(...latencies);
  assert.ok(meanRetractMs < 1.0, `Expected mean Datalog/retract latency < 1.0ms, got ${meanRetractMs}ms`);
  return { mean_ms: meanRetractMs, max_ms: maxRetractMs, checks: latencies.length };
}

function runAblation1DeadWireBench() {
  assert.equal(DEADWIRE_BENCH_30.length, 30);
  const cleanItems = DEADWIRE_BENCH_30.filter((x) => x.kind === 'clean');
  const buggyItems = DEADWIRE_BENCH_30.filter((x) => x.kind === 'deadwired');
  assert.equal(cleanItems.length, 15);
  assert.equal(buggyItems.length, 15);

  // Warmup V8 JIT across GDScript, Datalog, and JS/HTML paths so sub-ms timings reflect steady-state execution
  auditThreeShapeDeadWiring(DEADWIRE_BENCH_30[0].files);
  auditThreeShapeDeadWiring(DEADWIRE_BENCH_30[2].files, { datalogFacts: DEADWIRE_BENCH_30[2].datalogFacts });
  auditThreeShapeDeadWiring(DEADWIRE_BENCH_30[10].files);
  auditThreeShapeDeadWiring(DEADWIRE_BENCH_30[14].files);

  let baselineCaught = 0;
  let gatedCaught = 0;
  let cleanPassed = 0;
  const itemLatencies = [];

  for (const item of DEADWIRE_BENCH_30) {
    // Arm A (Without Datalog+3-Shape gate: exit-0 boot/non-empty file check only)
    const exitZeroSyntaxOk = Object.keys(item.files).length > 0;
    if (item.kind === 'deadwired' && !exitZeroSyntaxOk) {
      baselineCaught++;
    }

    // Arm B (With Datalog+3-Shape gate)
    const res = auditThreeShapeDeadWiring(item.files, { datalogFacts: item.datalogFacts || null });
    itemLatencies.push(res.latency_ms);

    if (item.kind === 'clean') {
      assert.equal(res.ok, true, `Clean item ${item.id} triggered false positive: ${JSON.stringify(res.findings)}`);
      cleanPassed++;
    } else {
      assert.equal(res.ok, false, `Dead-wired item ${item.id} was not caught!`);
      assert.ok(
        res.shapes_triggered.includes(item.targetShape),
        `Item ${item.id} missing target shape ${item.targetShape}; got ${res.shapes_triggered}`,
      );
      gatedCaught++;
    }
  }

  const retractStats = verifyIncrementalDatalogRetraction();
  const meanMs = Number((itemLatencies.reduce((a, b) => a + b, 0) / itemLatencies.length).toFixed(4));
  const maxMs = Math.max(...itemLatencies);

  assert.equal(baselineCaught, 0);
  assert.equal(cleanPassed, 15);
  assert.equal(gatedCaught, 15);
  assert.ok(meanMs < 1.0, `Expected < 1.0ms mean DeadWireBench latency, got ${meanMs}ms`);

  return {
    bench_items: 30,
    clean_pass_rate: `${cleanPassed}/15 (100.0%)`,
    without_gate_catch_rate: `${baselineCaught}/15 (0.0%)`,
    with_gate_catch_rate: `${gatedCaught}/15 (100.0%)`,
    mean_gate_latency_ms: meanMs,
    max_gate_latency_ms: maxMs,
    datalog_retract_mean_ms: retractStats.mean_ms,
    datalog_retract_max_ms: retractStats.max_ms,
  };
}

// ============================================================================
// ABLATION 2: 12 `C1`/`C2` Swept-Box3D CCD & Interval Jump-Arc Cases (`<0.1 ms`)
// ============================================================================

function runAblation2CcdAndIntervalJumps() {
  // Verify outward rounding property on Interval arithmetic first
  const oneThird = new Interval(1, 1).div(new Interval(3, 3));
  assert.ok(oneThird.lo < oneThird.hi, 'Expected outward-rounded non-singleton interval for 1/3');
  assert.ok(oneThird.lo <= 1 / 3 && oneThird.hi >= 1 / 3);

  const ccdCases = [
    {
      id: 'CCD_01_fast_fall_10cm_catwalk',
      shouldTunnel: true,
      targetNormal: [0, 1, 0],
      params: {
        body: { halfExtents: [0.3, 0.4, 0.3] },
        p_t: [0, 0.55, 0],
        velocity: [0, -72.0, 0], // -1.20 m per 60 Hz tick across 0.10 m floor!
        dt: 1 / 60,
        colliders: [{ id: 'thin_catwalk', center: [0, -0.05, 0], size: [6.0, 0.10, 6.0] }],
      },
    },
    {
      id: 'CCD_02_highspeed_bolt_20cm_wall',
      shouldTunnel: true,
      targetNormal: [-1, 0, 0],
      params: {
        body: { halfExtents: [0.1, 0.1, 0.1] },
        p_t: [0, 1.0, 0],
        velocity: [96.0, 0, 0], // +1.60 m per 60 Hz tick across 0.20 m wall at x=0.75
        dt: 1 / 60,
        colliders: [{ id: 'stone_partition', center: [0.75, 1.0, 0], size: [0.20, 3.0, 3.0] }],
      },
    },
    {
      id: 'CCD_03_dash_15cm_arena_barrier',
      shouldTunnel: true,
      targetNormal: [0, 0, 1],
      params: {
        body: { halfExtents: [0.25, 0.5, 0.25] },
        p_t: [0, 1.0, 0.8],
        velocity: [0, 0, -90.0], // -1.50 m per 60 Hz tick across z=0 barrier
        dt: 1 / 60,
        colliders: [{ id: 'boss_barrier', center: [0, 1.0, 0], size: [8.0, 4.0, 0.15] }],
      },
    },
    {
      id: 'CCD_04_diagonal_dive_12cm_glass_deck',
      shouldTunnel: true,
      targetNormal: [0, 1, 0],
      params: {
        body: { halfExtents: [0.25, 0.3, 0.25] },
        p_t: [0, 0.45, 0],
        velocity: [36.0, -78.0, 18.0],
        dt: 1 / 60,
        colliders: [{ id: 'glass_deck', center: [0.3, -0.06, 0.15], size: [4.0, 0.12, 4.0] }],
      },
    },
    {
      id: 'CCD_05_front_10cm_shield_before_voxel_pillar',
      shouldTunnel: true,
      targetNormal: [-1, 0, 0],
      params: {
        body: { halfExtents: [0.12, 0.12, 0.12] },
        p_t: [0, 1.0, 0],
        velocity: [84.0, 0, 0], // p_next = x=1.40 (lands inside back_pillar x=[1.15..1.90], skipping front_shield at x=0.60!)
        dt: 1 / 60,
        colliders: [
          { id: 'front_shield', center: [0.60, 1.0, 0], size: [0.10, 2.0, 2.0] },
          { id: 'back_pillar', center: [1.50, 1.0, 0], size: [0.75, 2.0, 2.0] },
        ],
      },
    },
    {
      id: 'CCD_06_safe_corridor_walk_no_collision',
      shouldTunnel: false,
      targetNormal: null,
      params: {
        body: { halfExtents: [0.35, 0.5, 0.35] },
        p_t: [0, 0.5, 0],
        velocity: [3.0, 0, 0],
        dt: 1 / 60,
        colliders: [{ id: 'far_wall', center: [5.25, 1.0, 0], size: [0.75, 3.0, 3.0] }],
      },
    },
  ];

  const jumpCases = [
    {
      id: 'JMP_01_must_clear_1500mm_gap',
      verdict: 'must_clear',
      params: { vy: [6.5, 6.8], vx: [4.5, 4.6], gravity: [9.8, 9.85], deltaX: 1.50, deltaY: 0.0, ceilingHeight: 4.0 },
    },
    {
      id: 'JMP_02_must_clear_2250mm_ledge_stepup',
      verdict: 'must_clear',
      params: { vy: [8.4, 8.6], vx: [5.0, 5.2], gravity: [9.8, 9.8], deltaX: 2.25, deltaY: 0.75, ceilingHeight: 5.0 },
    },
    {
      id: 'JMP_03_impossible_6000mm_chasm',
      verdict: 'impossible',
      params: { vy: [5.0, 5.2], vx: [3.5, 3.8], gravity: [9.8, 10.0], deltaX: 6.00, deltaY: 0.0, ceilingHeight: 6.0 },
    },
    {
      id: 'JMP_04_impossible_low_ceiling_bonk',
      verdict: 'impossible',
      params: { vy: [7.6, 7.9], vx: [4.0, 4.2], gravity: [9.8, 9.8], deltaX: 2.25, deltaY: 0.0, ceilingHeight: 1.20 },
    },
    {
      id: 'JMP_05_fragile_60hz_vs_240hz_3000mm_ledge',
      verdict: 'fragile_hz_dependent',
      params: { vy: 6.0, vx: 4.5, gravity: 9.8, hzRange: [60, 240], deltaX: 3.00, deltaY: 1.82, ceilingHeight: 5.0 },
    },
    {
      id: 'JMP_06_fragile_ceiling_graze_2250mm',
      verdict: 'fragile_hz_dependent',
      params: { vy: [6.1, 6.6], vx: [4.5, 4.5], gravity: [9.8, 9.8], deltaX: 2.25, deltaY: 0.0, ceilingHeight: 2.05 },
    },
  ];

  // Warmup V8 tier-up (Sparkplug -> Maglev/TurboFan) before microsecond timing
  for (let w = 0; w < 64; w++) {
    verifySweptBox3dCcd(ccdCases[w % ccdCases.length].params);
    verifyIntervalJumpClearance(jumpCases[w % jumpCases.length].params);
  }

  const measureMedian3 = (fn) => {
    const r1 = fn();
    const r2 = fn();
    const r3 = fn();
    const sorted = [r1, r2, r3].sort((a, b) => a.latency_us - b.latency_us);
    return sorted[1];
  };

  let discreteTunnelCaught = 0;
  let sweptTunnelCaught = 0;
  const ccdUsList = [];

  for (const tc of ccdCases) {
    const res = measureMedian3(() => verifySweptBox3dCcd(tc.params));
    ccdUsList.push(res.latency_us);
    assert.ok(res.latency_ms < 0.1, `CCD case ${tc.id} exceeded <0.1ms: ${res.latency_ms}ms`);
    if (tc.shouldTunnel) {
      // Discrete endpoint check misses the thin slab (or hits wrong back collider in CCD_05)
      const primaryDiscreteHit = res.hits[0]?.discrete_end_overlap ?? false;
      if (primaryDiscreteHit) discreteTunnelCaught++;
      assert.equal(res.tunneled, true, `Expected swept CCD tunneling catch on ${tc.id}`);
      assert.ok(res.toi !== null && res.toi >= 0 && res.toi <= 1);
      assert.deepEqual(res.contact_normal, tc.targetNormal);
      sweptTunnelCaught++;
    } else {
      assert.equal(res.tunneled, false);
      assert.equal(res.ok, true);
    }
  }

  let jumpCorrect = 0;
  const jumpUsList = [];
  for (const jc of jumpCases) {
    const res = measureMedian3(() => verifyIntervalJumpClearance(jc.params));
    jumpUsList.push(res.latency_us);
    assert.equal(res.grid_750mm_aligned, true, `Expected 750mm grid alignment on ${jc.id}`);
    assert.ok(res.latency_ms < 0.05, `Interval jump ${jc.id} exceeded <0.05ms (50us): ${res.latency_us}us`);
    assert.equal(res[jc.verdict], true, `Jump case ${jc.id} wrong verdict: ${JSON.stringify(res)}`);
    jumpCorrect++;
  }

  assert.equal(discreteTunnelCaught, 0);
  assert.equal(sweptTunnelCaught, 5);
  assert.equal(jumpCorrect, 6);

  const meanCcdUs = Number((ccdUsList.reduce((a, b) => a + b, 0) / ccdUsList.length).toFixed(3));
  const meanJumpUs = Number((jumpUsList.reduce((a, b) => a + b, 0) / jumpUsList.length).toFixed(3));
  const maxJumpUs = Math.max(...jumpUsList);

  return {
    total_cases: ccdCases.length + jumpCases.length,
    discrete_60hz_thin_slab_catch_rate: `${discreteTunnelCaught}/5 (0.0%)`,
    swept_box3d_ccd_catch_rate: `${sweptTunnelCaught}/5 (100.0%)`,
    interval_jump_accuracy: `${jumpCorrect}/6 (100.0%)`,
    ccd_mean_us: meanCcdUs,
    interval_jump_mean_us: meanJumpUs,
    interval_jump_max_us: maxJumpUs,
  };
}

// ============================================================================
// ABLATION 3: 1-Req-1-Mutant Audit Across All 6 Operators (`24` Mutants)
// ============================================================================

function runAblation3MutateFixupSuite() {
  assert.equal(SIX_COUNTERFACTUAL_OPERATORS.length, 6);

  const baseArchetypes = [
    createCanonicalBaseProject('courtyard_crystal', { speed: 4.5, goalX: 6.0, gateX: 3.0 }),
    createCanonicalBaseProject('quarry_bridge', { speed: 5.0, goalX: 6.75, gateX: 3.75 }),
    createCanonicalBaseProject('greenhouse_gate', { speed: 4.2, goalX: 5.25, gateX: 2.25 }),
    createCanonicalBaseProject('watchtower_lift', { speed: 4.8, goalX: 7.5, gateX: 3.75 }),
  ];

  // Verify all 4 base projects compile cleanly AND pass 180-tick behavioral/anti-triviality evaluation
  for (const base of baseArchetypes) {
    const baseEval = evaluateProject180Ticks(base);
    assert.equal(baseEval.boot_ok, true, `Base project ${base.id} failed compile check`);
    assert.equal(baseEval.behavioral_ok, true, `Base project ${base.id} failed 180-tick evaluation: ${JSON.stringify(baseEval.anti_triviality)}`);
    for (const [reqId, passed] of Object.entries(baseEval.requirements)) {
      assert.equal(passed, true, `Base project ${base.id} failed requirement ${reqId}`);
    }
  }

  let totalMutants = 0;
  let bootValidMutants = 0;
  let bootOnlyKilled = 0;
  let behavioralVerifierKilled = 0;
  let oneReqOneMutantIsolated = 0;
  let maxTraceTokens = 0;
  let maxTraceChars = 0;

  for (const base of baseArchetypes) {
    for (const op of SIX_COUNTERFACTUAL_OPERATORS) {
      totalMutants++;
      const mut = applyMutateAndFixup(base, op.id);
      assert.equal(mut.boot_ok, true, `Mutant ${base.id}::${op.id} failed schema fixup: ${JSON.stringify(mut.schema_errors)}`);
      assert.equal(mut.boot_exit_code, 0);
      bootValidMutants++;

      // Arm A: Compile/boot-only check (`exit_code === 0`)
      const compileCheck = validateProjectCompileAndSchema(mut.mutated_project);
      if (!compileCheck.boot_ok) bootOnlyKilled++;

      // Arm B: 180-tick TR-03 behavioral + anti-triviality + CCD + 60Hz/240Hz oracle
      const evalRes = evaluateProject180Ticks(mut.mutated_project);
      if (evalRes.killed) behavioralVerifierKilled++;

      // Verify strict 1-Requirement-1-Mutant isolation (TestSuiteBench arXiv:2610.13065)
      const failedReqs = Object.entries(evalRes.requirements)
        .filter(([, ok]) => !ok)
        .map(([k]) => k);
      assert.deepEqual(
        failedReqs,
        [op.requirementId],
        `Expected 1-req-1-mutant isolation [${op.requirementId}] on ${base.id}::${op.id}, got [${failedReqs}]`,
      );
      oneReqOneMutantIsolated++;

      // Verify `<450`-token (`<= 1,600` char) 4D symbolic kinematic delta trace + 2-frame SoM metadata
      const trace = evalRes.kinematic_4d_trace;
      assert.equal(trace.within_budget, true, `Trace exceeded <450-token / <=1600-char budget: tokens=${trace.token_count} chars=${trace.char_count}`);
      assert.ok(trace.token_count < 450);
      assert.ok(trace.char_count <= 1600);
      assert.equal(trace.som_frames.length, 2);
      assert.ok(trace.trace_text.includes('t_0['));
      assert.ok(trace.trace_text.includes('t_fault-5['));
      assert.ok(trace.trace_text.includes('t_fault['));
      assert.ok(trace.trace_text.includes('counterfactual_expected:'));
      if (trace.token_count > maxTraceTokens) maxTraceTokens = trace.token_count;
      if (trace.char_count > maxTraceChars) maxTraceChars = trace.char_count;
    }
  }

  // Verify Rule 5 frozen-velocity spoof cheat & orphan-node leak are explicitly rejected
  const spoofFrames = Array.from({ length: 180 }, (_, i) => ({
    tick: i,
    x: 0,
    y: 0,
    z: 0,
    vx: 6.0, // Spoofed fake velocity without position integration!
    vy: 0,
    vz: 0,
    grounded: true,
    collisions: ['FloorSlab'],
    score: 10,
  }));
  const spoofCheck = verifyAntiTrivialityProgress({
    trajectory: spoofFrames,
    score_t0: 10,
    score_t180: 10,
    orphan_node_count: 2,
  });
  assert.equal(spoofCheck.ok, false);
  const spoofCodes = new Set(spoofCheck.violations.map((v) => v.code));
  assert.ok(spoofCodes.has('AT-TRAVERSAL-LOW'));
  assert.ok(spoofCodes.has('AT-SCORE-STAGNANT'));
  assert.ok(spoofCodes.has('AT-ORPHAN-NODES'));
  assert.ok(spoofCodes.has('AT-FROZEN-VELOCITY-CHEAT'));

  const directTrace = serialize4dKinematicDeltaTrace(spoofFrames, { faultTick: 30, faultCode: 'AT_SPOOF' });
  assert.equal(directTrace.within_budget, true);

  const killRatePct = Number(((behavioralVerifierKilled / totalMutants) * 100).toFixed(2));
  assert.equal(totalMutants, 24);
  assert.equal(bootValidMutants, 24);
  assert.equal(bootOnlyKilled, 0);
  assert.ok(killRatePct >= 95.0, `Expected >= 95% mutant kill rate, got ${killRatePct}%`);
  assert.equal(behavioralVerifierKilled, 24);
  assert.equal(oneReqOneMutantIsolated, 24);

  return {
    mutants_generated: totalMutants,
    boot_compile_valid: `${bootValidMutants}/${totalMutants} (100.0%)`,
    boot_only_kill_rate: `${bootOnlyKilled}/${totalMutants} (0.0%)`,
    behavioral_kill_rate: `${behavioralVerifierKilled}/${totalMutants} (${killRatePct}%)`,
    one_req_one_mutant_isolation: `${oneReqOneMutantIsolated}/${totalMutants} (100.0%)`,
    max_4d_trace_tokens: maxTraceTokens,
    max_4d_trace_chars: maxTraceChars,
  };
}

function main() {
  const ab1 = runAblation1DeadWireBench();
  const ab2 = runAblation2CcdAndIntervalJumps();
  const ab3 = runAblation3MutateFixupSuite();

  console.log(
    'TR03_TR05_DATALOG_CCD_SUITE_OK',
    JSON.stringify({
      ablation_1_deadwire_datalog: ab1,
      ablation_2_box3d_ccd_and_interval_jump: ab2,
      ablation_3_mutate_fixup_counterfactuals: ab3,
    }),
  );
}

main();
