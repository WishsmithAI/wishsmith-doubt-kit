#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — 20-Spec `<10 ms` Stage 0.5 Formal Verification Bake-Off (`pipeline/test_stage05_formal_verifiers.mjs`)
 *
 * Verifies 10 valid + 10 buggy/exploitable formal specifications across:
 *   - TLA+ WishGraph v2 temporal liveness (`NoDeadlock`, `ModalAlwaysYields`, `[]<>CanReachGoal`, 2P asymmetric co-op)
 *   - Petri-net resource/crafting/shop Karp-Miller boundedness & starvation deadlock verification
 *   - `ggrs` `SyncTest` 4-frame rollback determinism checksums & shallow-mutation leak detection
 *   - `fast-check` / Zeller `ddmin` input-tape shrinking (`65+` ticks -> `<= 4`-tick 1-minimal counterexample)
 *   - `ePlanSys` epistemic PDDL 60 Hz Behavior Tree compiler (`<0.2 ms` tick, spoiler-guard firewall)
 *   - `keithclark/ZzFXM` 442-byte procedural stereo tracker array & `< 0 dBFS` headroom validator
 *
 * Asserts every single spec completes in `< 10.0 ms` and mean latency is `< 2.0 ms`.
 */
import assert from 'node:assert/strict';
import {
  compileSymbolicChecked60HzBt,
  runGgrsSyncTestRollback,
  shrinkFaultInputTapeDdmin,
  validateZzfxmStereoSong,
  verifyEconomyPetriNet,
  verifyWishGraphTlaLiveness,
} from '../doubt-kit/formal/stage05_formal_verifiers.mjs';

function mulberry32Step(seed) {
  let a = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  const nextSeed = a >>> 0;
  const float01 = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { nextSeed, float01 };
}

function hashDeterministicState(st) {
  const s = JSON.stringify(st);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const SPECS = [
  // =========================================================================
  // 10 VALID SPECS
  // =========================================================================
  {
    id: 'V01_tla_solo_lock_key_switch_quest',
    kind: 'valid',
    run() {
      const res = verifyWishGraphTlaLiveness({
        coop_asymmetric: false,
        rooms: ['courtyard', 'armory', 'watchtower', 'gatehouse', 'sanctum'],
        p1_start: 'courtyard',
        keys: [{ id: 'bronze_key', room: 'armory' }],
        switches: [{ id: 'gate_winch', room: 'watchtower' }],
        modals: [{ id: 'shrine_tablet', trigger_room: 'courtyard', can_dismiss: true }],
        doors: [
          { from: 'courtyard', to: 'armory' },
          { from: 'courtyard', to: 'watchtower', requires_key: 'bronze_key' },
          { from: 'courtyard', to: 'gatehouse', requires_switch: 'gate_winch' },
          { from: 'gatehouse', to: 'sanctum', requires_key: 'bronze_key' },
        ],
        goal: { room: 'sanctum' },
      });
      assert.equal(res.ok, true);
      assert.equal(res.reward, 1);
      assert.ok(res.tla_lines < 40, `Expected <40 TLA+ lines, got ${res.tla_lines}`);
      assert.equal(res.properties.AlwaysEventuallyCanReachGoal, true);
      return res.latency_ms;
    },
  },
  {
    id: 'V02_tla_asymmetric_2p_pressure_plate_vault',
    kind: 'valid',
    run() {
      const res = verifyWishGraphTlaLiveness({
        coop_asymmetric: true,
        rooms: ['atrium', 'plate_chamber', 'airlock', 'relic_vault'],
        p1_start: 'atrium',
        p2_start: 'atrium',
        pressure_plates: [{ id: 'airlock_plate', room: 'plate_chamber' }],
        doors: [
          { from: 'atrium', to: 'plate_chamber' },
          { from: 'atrium', to: 'airlock', requires_plate: 'airlock_plate' },
          { from: 'airlock', to: 'relic_vault', requires_plate: 'airlock_plate' },
        ],
        goal: { room: 'relic_vault' },
      });
      assert.equal(res.ok, true);
      assert.equal(res.reward, 1);
      assert.equal(res.properties.SoloCannotReachGoal, true);
      assert.equal(res.properties.CoopCanReachGoal, true);
      assert.equal(res.properties.AlwaysEventuallyCanReachGoal, true);
      return res.latency_ms;
    },
  },
  {
    id: 'V03_tla_asymmetric_2p_role_capabilities_relay',
    kind: 'valid',
    run() {
      const res = verifyWishGraphTlaLiveness({
        coop_asymmetric: true,
        rooms: ['dock', 'vent_duct', 'control_loft', 'cargo_gate', 'summit'],
        p1_start: 'dock',
        p2_start: 'dock',
        p1_capabilities: ['heavy_lift'],
        p2_capabilities: ['small_vent'],
        switches: [
          { id: 'bridge_power', room: 'control_loft', latch_only: true },
          { id: 'heavy_bar', room: 'cargo_gate', requires_capability: 'heavy_lift', latch_only: true },
        ],
        doors: [
          { from: 'dock', to: 'vent_duct', requires_capability: 'small_vent' },
          { from: 'vent_duct', to: 'control_loft', requires_capability: 'small_vent' },
          { from: 'dock', to: 'cargo_gate', requires_switch: 'bridge_power' },
          { from: 'cargo_gate', to: 'summit', requires_switch: 'heavy_bar' },
        ],
        goal: { room: 'summit', require_both_players: true },
      });
      assert.equal(res.ok, true);
      assert.equal(res.properties.SoloCannotReachGoal, true);
      assert.equal(res.properties.AlwaysEventuallyCanReachGoal, true);
      return res.latency_ms;
    },
  },
  {
    id: 'V04_petri_bounded_forest_forge_quest',
    kind: 'valid',
    run() {
      const res = verifyEconomyPetriNet({
        places: { timber_nodes: 2, iron_veins: 2, wood: 0, ore: 0, ingot: 0, guardian_blade: 0 },
        generators: [
          { id: 'chop_timber', consumes: { timber_nodes: 1 }, produces: { wood: 1 } },
          { id: 'mine_iron', consumes: { iron_veins: 1 }, produces: { ore: 1 } },
        ],
        recipes: [
          { id: 'smelt_ingot', inputs: { ore: 1, wood: 1 }, outputs: { ingot: 1 } },
          { id: 'forge_guardian_blade', inputs: { ingot: 2 }, outputs: { guardian_blade: 1 } },
        ],
        goal: { guardian_blade: 1 },
      });
      assert.equal(res.ok, true);
      assert.equal(res.unbounded, false);
      assert.equal(res.deadlock, false);
      assert.equal(res.uncraftable_goal, false);
      return res.latency_ms;
    },
  },
  {
    id: 'V05_petri_conservative_stamina_cycle',
    kind: 'valid',
    run() {
      const res = verifyEconomyPetriNet({
        places: { stamina: 2, raw_berry: 0, cooked_meal: 0 },
        recipes: [
          { id: 'forage_berry', inputs: { stamina: 1 }, outputs: { raw_berry: 1 } },
          { id: 'cook_meal', inputs: { raw_berry: 1 }, outputs: { cooked_meal: 1 } },
          { id: 'eat_meal', inputs: { cooked_meal: 1 }, outputs: { stamina: 1 } },
        ],
      });
      assert.equal(res.ok, true);
      assert.equal(res.unbounded, false);
      assert.equal(res.deadlock, false);
      return res.latency_ms;
    },
  },
  {
    id: 'V06_ggrs_synctest_seeded_mulberry32_physics',
    kind: 'valid',
    run() {
      const tape = Array.from({ length: 36 }, (_, i) => ({
        ax: (i % 3) - 1,
        jump: i % 7 === 0,
        dash: i % 11 === 0,
      }));
      const initState = { tick: 0, x: 0, y: 0, vx: 0, vy: 0, rng: 0x1234abcd };
      const cloneFn = (s = initState) => ({ ...s });
      const stepFn = (st, inp) => {
        const { nextSeed, float01 } = mulberry32Step(st.rng);
        const crit = inp.dash && float01 > 0.5 ? 2 : 1;
        const vx = inp.ax * 4 * crit;
        const vy = inp.jump ? 6 : Math.max(-8, st.vy - 1);
        return {
          tick: st.tick + 1,
          x: st.x + vx,
          y: Math.max(0, st.y + vy),
          vx,
          vy,
          rng: nextSeed,
        };
      };
      const res = runGgrsSyncTestRollback(stepFn, cloneFn, hashDeterministicState, tape, {
        initialState: initState,
        rollbackFrames: 4,
      });
      assert.equal(res.ok, true);
      assert.equal(res.frames_verified, 36);
      return res.latency_ms;
    },
  },
  {
    id: 'V07_ddmin_65tick_to_3tick_combo_crash_shrink',
    kind: 'valid',
    run() {
      const noisyTape = Array.from({ length: 65 }, (_, i) => `IDLE_MOVE_${i % 5}`);
      noisyTape[14] = 'DASH_START';
      noisyTape[37] = 'WALL_CLIMB';
      noisyTape[58] = 'GRAPPLE_CANCEL';

      const failsPred = (candidate) => {
        let stage = 0;
        for (const cmd of candidate) {
          if (stage === 0 && cmd === 'DASH_START') stage = 1;
          else if (stage === 1 && cmd === 'WALL_CLIMB') stage = 2;
          else if (stage === 2 && cmd === 'GRAPPLE_CANCEL') return true;
        }
        return false;
      };

      const res = shrinkFaultInputTapeDdmin(noisyTape, failsPred);
      assert.equal(res.ok, true);
      assert.equal(res.shrunk_length, 3);
      assert.deepEqual(res.minimal_tape, ['DASH_START', 'WALL_CLIMB', 'GRAPPLE_CANCEL']);
      assert.ok(res.reduction_ratio >= 20);
      return res.latency_ms;
    },
  },
  {
    id: 'V08_ddmin_72tick_to_4tick_inventory_dup_shrink',
    kind: 'valid',
    run() {
      const noisyTape = Array.from({ length: 72 }, (_, i) => `CAMERA_PAN_${i % 4}`);
      noisyTape[9] = 'OPEN_CHEST';
      noisyTape[28] = 'SPLIT_STACK';
      noisyTape[49] = 'DROP_HALF';
      noisyTape[67] = 'CONFIRM_SWAP';

      const failsPred = (candidate) => {
        const needed = ['OPEN_CHEST', 'SPLIT_STACK', 'DROP_HALF', 'CONFIRM_SWAP'];
        let cursor = 0;
        for (const item of candidate) {
          if (item === needed[cursor]) {
            cursor++;
            if (cursor === needed.length) return true;
          }
        }
        return false;
      };

      const res = shrinkFaultInputTapeDdmin(noisyTape, failsPred);
      assert.equal(res.ok, true);
      assert.ok(res.shrunk_length <= 4);
      assert.deepEqual(res.minimal_tape, ['OPEN_CHEST', 'SPLIT_STACK', 'DROP_HALF', 'CONFIRM_SWAP']);
      return res.latency_ms;
    },
  },
  {
    id: 'V09_epistemic_bt_60hz_spoiler_safe_detective',
    kind: 'valid',
    run() {
      const t0 = performance.now();
      const bt = compileSymbolicChecked60HzBt({
        secrets: ['cellar_cipher_7741'],
        initial_facts: ['at_study', 'has_magnifying_glass'],
        goal_facts: ['vault_unlocked'],
        actions: [
          {
            id: 'unlock_cellar_vault',
            priority: 30,
            preconditions: ['at_study'],
            epistemic_guards: ['knows(player, cellar_cipher_7741) == true'],
            mentions_secrets: ['cellar_cipher_7741'],
            effects: ['vault_unlocked'],
            dialogue: 'Entered cellar_cipher_7741 on the brass dial.',
          },
          {
            id: 'inspect_desk_ledger',
            priority: 20,
            authorized_discovery: true,
            preconditions: ['at_study', 'has_magnifying_glass'],
            epistemic_guards: ['knows(player, cellar_cipher_7741) == false'],
            effects: ['knows(player, cellar_cipher_7741) == true'],
            dialogue: 'You uncover the hidden ledger inscription.',
          },
          {
            id: 'butler_vague_hint',
            priority: 10,
            preconditions: ['at_study'],
            epistemic_guards: ['knows(player, cellar_cipher_7741) == false'],
            effects: ['heard_hint'],
            dialogue: 'Perhaps check the study desk with a lens.',
          },
        ],
      });
      assert.equal(bt.ok, true);
      const step1 = bt.tick(['at_study']);
      assert.equal(step1.selected_action, 'butler_vague_hint');
      assert.ok(step1.tick_ms < 0.2, `Expected 60Hz BT tick < 0.2ms, got ${step1.tick_ms}ms`);
      const step2 = bt.tick(['at_study', 'has_magnifying_glass']);
      assert.equal(step2.selected_action, 'inspect_desk_ledger');
      const step3 = bt.tick(step2.next_facts);
      assert.equal(step3.selected_action, 'unlock_cellar_vault');
      return Number((performance.now() - t0).toFixed(4));
    },
  },
  {
    id: 'V10_zzfxm_stereo_3ch_procedural_chiptune',
    kind: 'valid',
    run() {
      const song = [
        [
          [0.32, 0, 220, 0.02, 0.12, 0.18, 1, 1.4],
          [0.28, 0, 110, 0.01, 0.16, 0.2, 0, 1.0],
          [0.24, 0, 440, 0.01, 0.08, 0.1, 2, 1.2],
        ],
        [
          [
            [0, -0.6, 60, 0, 64, 0, 67, 0, 72, -1],
            [1, 0.0, 36, 0, 0, 0, 43, 0, 0, -1],
            [2, 0.6, 72, 76, 79, 76, 84, 79, 76, -1],
          ],
        ],
        [0, 0],
        132,
      ];
      const res = validateZzfxmStereoSong(song);
      assert.equal(res.ok, true);
      assert.ok(res.peak_dbfs < 0, `Expected < 0 dBFS headroom, got ${res.peak_dbfs}`);
      assert.equal(res.external_audio_files, 0);
      return res.latency_ms;
    },
  },

  // =========================================================================
  // 10 BUGGY / EXPLOITABLE SPECS
  // =========================================================================
  {
    id: 'B01_tla_oneway_pit_softlock_sink',
    kind: 'buggy',
    run() {
      const res = verifyWishGraphTlaLiveness({
        rooms: ['entry', 'key_alcove', 'pit_bottom', 'pit_tunnel', 'exit_shrine'],
        p1_start: 'entry',
        keys: [{ id: 'climb_hook', room: 'key_alcove' }],
        doors: [
          { from: 'entry', to: 'key_alcove' },
          { from: 'entry', to: 'pit_bottom', one_way: true },
          { from: 'pit_bottom', to: 'pit_tunnel' },
          { from: 'pit_bottom', to: 'exit_shrine', requires_key: 'climb_hook' },
        ],
        goal: { room: 'exit_shrine' },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.properties.NoDeadlock, true);
      assert.equal(res.properties.AlwaysEventuallyCanReachGoal, false);
      assert.equal(res.status, 'INESCAPABLE_SINK_SOFTLOCK');
      assert.ok(Array.isArray(res.counterexample) && res.counterexample.length >= 2);
      return res.latency_ms;
    },
  },
  {
    id: 'B02_tla_consumable_key_wrong_door_trap',
    kind: 'buggy',
    run() {
      const res = verifyWishGraphTlaLiveness({
        rooms: ['hall', 'bonus_closet', 'throne_room'],
        p1_start: 'hall',
        keys: [{ id: 'single_silver_key', room: 'hall', consumable: true }],
        doors: [
          { from: 'hall', to: 'bonus_closet', requires_key: 'single_silver_key' },
          { from: 'hall', to: 'throne_room', requires_key: 'single_silver_key' },
        ],
        goal: { room: 'throne_room' },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'INESCAPABLE_SINK_SOFTLOCK');
      return res.latency_ms;
    },
  },
  {
    id: 'B03_tla_modal_infinite_loop_never_yields',
    kind: 'buggy',
    run() {
      const res = verifyWishGraphTlaLiveness({
        rooms: ['lobby', 'arena'],
        p1_start: 'lobby',
        modals: [
          { id: 'cutscene_a', trigger_room: 'lobby', mandatory: true, transitions: ['cutscene_b'] },
          { id: 'cutscene_b', transitions: ['cutscene_a'] },
        ],
        doors: [{ from: 'lobby', to: 'arena' }],
        goal: { room: 'arena' },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'MODAL_NEVER_YIELDS');
      assert.ok(res.counterexample.some((l) => l.includes('ModalAlwaysYields')));
      return res.latency_ms;
    },
  },
  {
    id: 'B04_tla_fake_coop_solo_cheeseable',
    kind: 'buggy',
    run() {
      const res = verifyWishGraphTlaLiveness({
        coop_asymmetric: true,
        rooms: ['foyer', 'lever_nook', 'vault'],
        p1_start: 'foyer',
        p2_start: 'foyer',
        // Bug: used a latching switch instead of a momentary 2P pressure plate!
        switches: [{ id: 'sticky_lever', room: 'lever_nook' }],
        doors: [
          { from: 'foyer', to: 'lever_nook' },
          { from: 'foyer', to: 'vault', requires_switch: 'sticky_lever' },
        ],
        goal: { room: 'vault' },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'COOP_BYPASSABLE_SOLO');
      return res.latency_ms;
    },
  },
  {
    id: 'B05_petri_infinite_gold_arbitrage_loop',
    kind: 'buggy',
    run() {
      const res = verifyEconomyPetriNet({
        places: { gold: 5, herb: 0, tonic: 0 },
        shops: [
          { id: 'buy_herbs', cost: { gold: 4 }, grant: { herb: 2 } },
          { id: 'sell_tonic', cost: { tonic: 1 }, grant: { gold: 7 } },
        ],
        recipes: [{ id: 'brew_tonic', inputs: { herb: 2 }, outputs: { tonic: 1 } }],
        goal: { gold: 20 },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.unbounded, true);
      assert.equal(res.status, 'UNBOUNDED_EXPLOIT');
      assert.ok(res.witness_loop.net_gain.gold > 0);
      return res.latency_ms;
    },
  },
  {
    id: 'B06_petri_catalyst_starvation_softlock',
    kind: 'buggy',
    run() {
      const res = verifyEconomyPetriNet({
        places: { sun_crystal: 1, iron: 2, trinket: 0,beacon_core: 0 },
        recipes: [
          { id: 'craft_vanity_trinket', inputs: { sun_crystal: 1, iron: 1 }, outputs: { trinket: 1 } },
          { id: 'craft_quest_beacon', inputs: { sun_crystal: 1, iron: 2 }, outputs: { beacon_core: 1 } },
        ],
        goal: { beacon_core: 1 },
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.deadlock, true);
      assert.equal(res.status, 'RESOURCE_STARVATION_DEADLOCK');
      return res.latency_ms;
    },
  },
  {
    id: 'B07_ggrs_synctest_unseeded_math_random_desync',
    kind: 'buggy',
    run() {
      const tape = Array.from({ length: 16 }, () => ({ attack: true }));
      const init = { hp: 100, frame: 0 };
      const cloneFn = (s = init) => ({ ...s });
      const buggyStep = (st, inp) => ({
        frame: st.frame + 1,
        // Bug: unseeded Math.random() diverges between Pass 1 and 4-frame rollback re-sim!
        hp: st.hp - (inp.attack ? Math.floor(Math.random() * 1000000) : 0),
      });
      const res = runGgrsSyncTestRollback(buggyStep, cloneFn, hashDeterministicState, tape, {
        initialState: init,
        rollbackFrames: 4,
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'ROLLBACK_DESYNC');
      assert.ok(res.frame_diff.length > 0);
      return res.latency_ms;
    },
  },
  {
    id: 'B08_ggrs_synctest_shallow_clone_mutation_leak',
    kind: 'buggy',
    run() {
      const tape = [{ pickup: 'coin' }, { pickup: 'gem' }, { pickup: 'key' }, { pickup: 'orb' }];
      const init = { bag: [] };
      // Bug: shallow clone leaks shared `bag` array reference into rollback checkpoint!
      const shallowClone = (s = init) => ({ ...s });
      const mutatingStep = (st, inp) => {
        st.bag.push(inp.pickup);
        return st;
      };
      const res = runGgrsSyncTestRollback(mutatingStep, shallowClone, hashDeterministicState, tape, {
        initialState: init,
        rollbackFrames: 4,
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'CHECKPOINT_MUTATION_LEAK');
      return res.latency_ms;
    },
  },
  {
    id: 'B09_epistemic_bt_npc_unguarded_secret_spoiler',
    kind: 'buggy',
    run() {
      const res = compileSymbolicChecked60HzBt({
        secrets: ['warden_is_culprit'],
        initial_facts: ['at_courtyard'],
        actions: [
          {
            id: 'guard_casual_bark',
            preconditions: ['at_courtyard'],
            // Bug: missing epistemic_guards: ['knows(player, warden_is_culprit) == true']!
            mentions_secrets: ['warden_is_culprit'],
            effects: ['greeted'],
            dialogue: 'Everyone whispers that warden_is_culprit!',
          },
        ],
      });
      assert.equal(res.ok, false);
      assert.equal(res.reward, 0);
      assert.equal(res.status, 'EPISTEMIC_SPOILER_LEAK');
      assert.equal(res.leaked_secret, 'warden_is_culprit');
      return res.latency_ms;
    },
  },
  {
    id: 'B10_zzfxm_clipping_and_external_ogg_rejected',
    kind: 'buggy',
    run() {
      const t0 = performance.now();
      const clippingSong = [
        [[0.85, 0, 220], [0.85, 0, 330], [0.85, 0, 440]],
        [
          [
            [0, -0.2, 60, 64],
            [1, 0.0, 64, 67],
            [2, 0.2, 67, 72],
          ],
        ],
        [0],
        128,
      ];
      const clipRes = validateZzfxmStereoSong(clippingSong);
      assert.equal(clipRes.ok, false);
      assert.equal(clipRes.status, 'CLIPPING_OVER_0DBFS');

      const extRes = validateZzfxmStereoSong({
        song: [[[0.3, 0, 220]], [[[0, 0, 60]]], [0], 120],
        fallbackTrack: 'audio/boss_loop.ogg',
      });
      assert.equal(extRes.ok, false);
      assert.equal(extRes.status, 'EXTERNAL_AUDIO_FILE_BANNED');
      return Number((performance.now() - t0).toFixed(4));
    },
  },
];

function runBakeOff() {
  assert.equal(SPECS.length, 20, `Expected exactly 20 Stage 0.5 specs, got ${SPECS.length}`);
  const validCount = SPECS.filter((s) => s.kind === 'valid').length;
  const buggyCount = SPECS.filter((s) => s.kind === 'buggy').length;
  assert.equal(validCount, 10);
  assert.equal(buggyCount, 10);

  const results = [];
  for (const spec of SPECS) {
    const wallT0 = performance.now();
    const innerMs = spec.run();
    const wallMs = Number((performance.now() - wallT0).toFixed(4));
    const measuredMs = Math.max(innerMs, wallMs);
    assert.ok(measuredMs < 10.0, `Stage 0.5 spec ${spec.id} exceeded <10ms SLA: ${measuredMs}ms`);
    results.push({ id: spec.id, kind: spec.kind, latency_ms: measuredMs });
  }

  const latencies = results.map((r) => r.latency_ms).sort((a, b) => a - b);
  const totalMs = Number(latencies.reduce((a, b) => a + b, 0).toFixed(4));
  const meanMs = Number((totalMs / latencies.length).toFixed(4));
  const p50Ms = latencies[Math.floor(latencies.length * 0.5)];
  const maxMs = latencies[latencies.length - 1];

  assert.ok(meanMs < 2.0, `Expected mean Stage 0.5 latency < 2.0ms, got ${meanMs}ms`);
  assert.ok(maxMs < 10.0, `Expected max Stage 0.5 latency < 10.0ms, got ${maxMs}ms`);

  // Explicitly verify hard WallClock circuit-breaker (`UNKNOWN_TIMEOUT` -> reward = 0) on combinatorial 18-key graph
  const combRooms = Array.from({ length: 20 }, (_, i) => `r_${i}`);
  const combKeys = Array.from({ length: 18 }, (_, i) => ({ id: `k_${i}`, room: `r_${i}` }));
  const combDoors = [];
  for (let i = 0; i < 19; i++) combDoors.push({ from: `r_${i}`, to: `r_${i + 1}` });
  const timeoutRes = verifyWishGraphTlaLiveness(
    { rooms: combRooms, keys: combKeys, doors: combDoors, goal: { room: 'r_19', requires_keys: combKeys.map((k) => k.id) } },
    { timeoutMs: 1.5 }
  );
  assert.equal(timeoutRes.ok, false);
  assert.equal(timeoutRes.status, 'UNKNOWN_TIMEOUT');
  assert.equal(timeoutRes.reward, 0);
  assert.ok(timeoutRes.latency_ms < 10.0, `Expected circuit-breaker abort < 10ms, got ${timeoutRes.latency_ms}ms`);

  console.log(
    'STAGE05_FORMAL_20SPEC_BAKEOFF_OK',
    JSON.stringify({
      specs_passed: `${results.length}/20`,
      valid_specs: validCount,
      buggy_specs: buggyCount,
      p50_ms: p50Ms,
      mean_ms: meanMs,
      max_ms: maxMs,
      total_ms: totalMs,
    })
  );
}

runBakeOff();
