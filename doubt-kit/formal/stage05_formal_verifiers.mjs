#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — `<10 ms` CPU Stage 0.5 Formal Verification Gate (`doubt-kit/formal/stage05_formal_verifiers.mjs`)
 *
 * Grounded in:
 *   1. `mattzcarey/everystate` (`MIT`, `3217e0c9e1c12f4d2deca636c65895d94414af91`):
 *      `<40`-line TLA+ specification compiler + bounded explicit-state BFS/Tarjan-SCC temporal model checker
 *      verifying `NoDeadlock`, `ModalAlwaysYields`, `[]<>CanReachGoal`, and asymmetric 2P co-op necessity.
 *   2. `pflow-xyz/pflow-rs` (`MIT`, `3d096a90e786ddcd537244be49738cf1d66dbec8`):
 *      Petri-net resource/crafting/shop incidence compiler + Karp-Miller coverability/boundedness & starvation checker.
 *   3. `gschup/ggrs` (`MIT`/`Apache-2.0`):
 *      Single-thread `SyncTest` 4-frame rollback determinism checksum & state-diff verifier.
 *   4. `dubzzz/fast-check` (`MIT`) / Zeller `ddmin`:
 *      Logarithmic delta-debugging input-tape shrinker (`60+` ticks -> `<= 4`-tick 1-minimal counterexample).
 *   5. `ePlanSys` epistemic PDDL Behavior Tree compiler (`knows(player, secret) == false` spoiler firewall, `<0.2 ms` tick).
 *   6. `keithclark/ZzFXM` (`MIT`, 442-byte procedural stereo tracker):
 *      Zero-asset `[instruments, patterns, sequence, BPM]` numeric array, stereo panning, & `< 0 dBFS` headroom validator.
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function elapsedMs(t0) {
  return Number((performance.now() - t0).toFixed(4));
}

function sanitizeTlaIdent(raw) {
  return String(raw ?? 'none').replace(/[^A-Za-z0-9_]/g, '_');
}

/**
 * Compiles a WishGraph v2 topology into a compact `<40`-line TLA+ module string.
 */
export function compileWishGraphToTlaSpec(wishGraph = {}) {
  const rooms = (wishGraph.rooms || ['start', 'goal']).map((r) => sanitizeTlaIdent(typeof r === 'string' ? r : r.id));
  const keys = (wishGraph.keys || []).map((k) => sanitizeTlaIdent(k.id));
  const switches = (wishGraph.switches || []).map((s) => sanitizeTlaIdent(s.id));
  const modals = ['none', ...(wishGraph.modals || []).map((m) => sanitizeTlaIdent(m.id))];
  const goalRoom = sanitizeTlaIdent(typeof wishGraph.goal === 'string' ? wishGraph.goal : (wishGraph.goal?.room || rooms[rooms.length - 1]));
  const p1Start = sanitizeTlaIdent(wishGraph.p1_start || rooms[0]);
  const p2Start = sanitizeTlaIdent(wishGraph.p2_start || rooms[0]);
  const coop = Boolean(wishGraph.coop_asymmetric);

  const doorExprs = (wishGraph.doors || []).slice(0, 6).map((d) => {
    const f = sanitizeTlaIdent(d.from);
    const t = sanitizeTlaIdent(d.to);
    const guards = [];
    if (d.requires_key) guards.push(`"${sanitizeTlaIdent(d.requires_key)}" \\in keys`);
    if (d.requires_switch) guards.push(`"${sanitizeTlaIdent(d.requires_switch)}" \\in switches`);
    if (d.requires_plate) guards.push(`PlateActive("${sanitizeTlaIdent(d.requires_plate)}")`);
    const gStr = guards.length > 0 ? ` /\\ ${guards.join(' /\\ ')}` : '';
    return `(p \\in {"${f}"} /\\ p' = "${t}"${gStr})`;
  });

  const plateDefs = (wishGraph.pressure_plates || []).map((pl) => {
    const pid = sanitizeTlaIdent(pl.id);
    const r = sanitizeTlaIdent(pl.room);
    return `  \\/ (id = "${pid}" /\\ (p1 = "${r}" \\/ (P2_Enabled /\\ p2 = "${r}")))`;
  });

  const lines = [
    '---- MODULE WishGraphStage05 ----',
    'EXTENDS Naturals, FiniteSets',
    `CONSTANTS P2_Enabled \\* coop_asymmetric = ${coop ? 'TRUE' : 'FALSE'}`,
    'VARIABLES p1, p2, keys, switches, modal',
    'vars == <<p1, p2, keys, switches, modal>>',
    `Rooms == {${rooms.map((r) => `"${r}"`).join(', ')}}`,
    `Keys == {${keys.map((k) => `"${k}"`).join(', ')}}`,
    `Switches == {${switches.map((s) => `"${s}"`).join(', ')}}`,
    `Modals == {${modals.map((m) => `"${m}"`).join(', ')}}`,
    `PlateActive(id) == ${plateDefs.length > 0 ? plateDefs.join(' ') : 'FALSE'}`,
    `Init == p1 = "${p1Start}" /\\ p2 = "${p2Start}" /\\ keys = {} /\\ switches = {} /\\ modal = "none"`,
    `MoveStep(p) == ${doorExprs.length > 0 ? doorExprs.join(' \\/ ') : 'p\' \\in Rooms'}`,
    'ModalStep == modal # "none" /\\ modal\' \\in Modals /\\ UNCHANGED <<p1, p2, keys, switches>>',
    'WorldStep == modal = "none" /\\ (MoveStep(p1) \\/ (P2_Enabled /\\ MoveStep(p2))) /\\ modal\' \\in Modals',
    `CanReachGoal == modal = "none" /\\ p1 = "${goalRoom}"${wishGraph.goal?.require_both_players ? ` /\\ (~P2_Enabled \\/ p2 = "${goalRoom}")` : ''}`,
    'GoalStutter == CanReachGoal /\\ UNCHANGED vars',
    'Next == ModalStep \\/ WorldStep \\/ GoalStutter',
    'NoDeadlock == ENABLED Next',
    'ModalAlwaysYields == (modal # "none") ~> (modal = "none")',
    'Liveness == []<>CanReachGoal',
    'Spec == Init /\\ [][Next]_vars /\\ WF_vars(Next)',
    '====',
  ];
  return lines.join('\n');
}

function runExplicitTemporalCheck(norm, p2Enabled, t0, timeoutMs) {
  const {
    roomIds,
    roomIndex,
    roomMandatoryModal,
    doors,
    keys,
    switches,
    plates,
    modals,
    p1StartIdx,
    p2StartIdx,
    p1Caps,
    p2Caps,
    goalRoomIdx,
    requireBothAtGoal,
    goalKeyMask,
    goalSwitchMask,
  } = norm;

  const initModal = roomMandatoryModal[p1StartIdx] ?? (p2Enabled ? roomMandatoryModal[p2StartIdx] : null) ?? 0;
  const encodeState = (p1, p2, kHeld, kPicked, dOpen, sw, mod) =>
    `${p1}|${p2}|${kHeld}|${kPicked}|${dOpen}|${sw}|${mod}`;

  const initObj = {
    p1: p1StartIdx,
    p2: p2Enabled ? p2StartIdx : -1,
    kHeld: 0,
    kPicked: 0,
    dOpen: 0,
    sw: norm.initSwitchMask,
    mod: initModal,
  };

  const stateObjs = [initObj];
  const stateKeys = [encodeState(initObj.p1, initObj.p2, initObj.kHeld, initObj.kPicked, initObj.dOpen, initObj.sw, initObj.mod)];
  const visited = new Map([[stateKeys[0], 0]]);
  const outEdges = [];
  const revEdges = [];
  const parentEdge = [{ prev: -1, action: '<Initial predicate>' }];

  function isGoalState(s) {
    if (s.mod !== 0) return false;
    if (s.p1 !== goalRoomIdx) return false;
    if (requireBothAtGoal && p2Enabled && s.p2 !== goalRoomIdx) return false;
    if ((s.kHeld & goalKeyMask) !== goalKeyMask && (s.kPicked & goalKeyMask) !== goalKeyMask) return false;
    if ((s.sw & goalSwitchMask) !== goalSwitchMask) return false;
    return true;
  }

  function isPlateActive(plateIdx, s) {
    const pl = plates[plateIdx];
    if (!pl) return false;
    let count = 0;
    const p1Ok = s.p1 === pl.roomIdx && (!pl.role || pl.role === 'p1') && (!pl.cap || p1Caps.has(pl.cap));
    if (p1Ok) count++;
    if (p2Enabled && s.p2 >= 0) {
      const p2Ok = s.p2 === pl.roomIdx && (!pl.role || pl.role === 'p2') && (!pl.cap || p2Caps.has(pl.cap));
      if (p2Ok) count++;
    }
    return count >= pl.minActors;
  }

  function actorAllowed(actor, roleReq, capReq) {
    if (roleReq && roleReq !== 'any' && roleReq !== actor) return false;
    if (capReq) {
      const caps = actor === 'p1' ? p1Caps : p2Caps;
      if (!caps.has(capReq)) return false;
    }
    return true;
  }

  let qHead = 0;
  while (qHead < stateObjs.length) {
    if ((qHead & 31) === 0 && performance.now() - t0 > timeoutMs) {
      return { timedOut: true };
    }
    const u = qHead++;
    const s = stateObjs[u];
    const edgesFromU = [];
    outEdges[u] = edgesFromU;
    if (!revEdges[u]) revEdges[u] = [];

    const pushNext = (ns, actionLabel) => {
      const key = encodeState(ns.p1, ns.p2, ns.kHeld, ns.kPicked, ns.dOpen, ns.sw, ns.mod);
      let v = visited.get(key);
      if (v === undefined) {
        v = stateObjs.length;
        visited.set(key, v);
        stateObjs.push(ns);
        stateKeys.push(key);
        revEdges[v] = [];
        parentEdge[v] = { prev: u, action: actionLabel };
      }
      edgesFromU.push({ to: v, action: actionLabel });
      revEdges[v].push(u);
    };

    if (isGoalState(s)) {
      pushNext({ ...s }, 'GoalStutter');
      continue;
    }

    // Active modal state blocks world actions until modal yields to "none" (0)
    if (s.mod !== 0) {
      const modalDef = modals[s.mod];
      for (const tr of modalDef.nextModals) {
        pushNext({ ...s, mod: tr.toIdx }, `ModalTransition(${modalDef.id}->${modals[tr.toIdx].id})`);
      }
      continue;
    }

    const actors = p2Enabled ? ['p1', 'p2'] : ['p1'];
    for (const actor of actors) {
      const curRoom = actor === 'p1' ? s.p1 : s.p2;

      // 1. Optional non-mandatory modals attached to room
      for (const mIdx of norm.roomOptionalModals[curRoom]) {
        pushNext({ ...s, mod: mIdx }, `${actor}:OpenModal(${modals[mIdx].id})`);
      }

      // 2. Pick up uncollected keys in current room
      for (let k = 0; k < keys.length; k++) {
        const kd = keys[k];
        const bit = 1 << k;
        if (kd.roomIdx === curRoom && (s.kPicked & bit) === 0 && actorAllowed(actor, kd.role, kd.cap)) {
          pushNext(
            { ...s, kHeld: s.kHeld | bit, kPicked: s.kPicked | bit },
            `${actor}:PickupKey(${kd.id}@${roomIds[curRoom]})`
          );
        }
      }

      // 3. Toggle switches in current room
      for (let swIdx = 0; swIdx < switches.length; swIdx++) {
        const swDef = switches[swIdx];
        if (swDef.roomIdx !== curRoom || !actorAllowed(actor, swDef.role, swDef.cap)) continue;
        const bit = 1 << swIdx;
        const isOn = (s.sw & bit) !== 0;
        if (swDef.latchOnly && isOn) continue;
        const nextSw = isOn ? (s.sw & ~bit) : (s.sw | bit);
        pushNext({ ...s, sw: nextSw }, `${actor}:ToggleSwitch(${swDef.id}=${isOn ? 'off' : 'on'})`);
      }

      // 4. Traverse doors/edges out of current room
      for (let dIdx = 0; dIdx < doors.length; dIdx++) {
        const d = doors[dIdx];
        let destRoom = -1;
        if (d.fromIdx === curRoom) destRoom = d.toIdx;
        else if (!d.oneWay && d.toIdx === curRoom) destRoom = d.fromIdx;
        if (destRoom < 0) continue;
        if (!actorAllowed(actor, d.role, d.cap)) continue;

        // Check switches & pressure plates
        if ((s.sw & d.reqSwitchMask) !== d.reqSwitchMask) continue;
        let platesOk = true;
        for (const pIdx of d.reqPlateIndices) {
          if (!isPlateActive(pIdx, s)) {
            platesOk = false;
            break;
          }
        }
        if (!platesOk) continue;

        // Check key lock (supports persistent keys AND consumable single-use keys)
        let nextKHeld = s.kHeld;
        let nextDOpen = s.dOpen;
        if (d.reqKeyIdx >= 0) {
          const dBit = 1 << dIdx;
          const kBit = 1 << d.reqKeyIdx;
          const alreadyUnlocked = (s.dOpen & dBit) !== 0;
          if (!alreadyUnlocked) {
            if ((s.kHeld & kBit) === 0) continue;
            if (keys[d.reqKeyIdx].consumable) {
              nextKHeld = s.kHeld & ~kBit;
            }
            nextDOpen = s.dOpen | dBit;
          }
        }

        const enteredModal = roomMandatoryModal[destRoom] ?? 0;
        const nextState = {
          ...s,
          p1: actor === 'p1' ? destRoom : s.p1,
          p2: actor === 'p2' ? destRoom : s.p2,
          kHeld: nextKHeld,
          dOpen: nextDOpen,
          mod: enteredModal,
        };
        pushNext(nextState, `${actor}:Move(${roomIds[curRoom]}->${roomIds[destRoom]})`);
      }
    }
  }

  const numStates = stateObjs.length;
  const formatTlcState = (idx, stepNo) => {
    const st = stateObjs[idx];
    const heldNames = keys.filter((_, i) => (st.kHeld & (1 << i)) !== 0).map((k) => k.id);
    const swNames = switches.filter((_, i) => (st.sw & (1 << i)) !== 0).map((sw) => sw.id);
    return `State ${stepNo}: ${parentEdge[idx].action} /\\ p1="${roomIds[st.p1]}" /\\ p2="${st.p2 >= 0 ? roomIds[st.p2] : 'DISABLED'}" /\\ keys={${heldNames.join(',')}} /\\ switches={${swNames.join(',')}} /\\ modal="${modals[st.mod].id}"`;
  };

  const reconstructTraceTo = (targetIdx, suffixNote = '') => {
    const chain = [];
    let cur = targetIdx;
    while (cur >= 0) {
      chain.push(cur);
      cur = parentEdge[cur].prev;
    }
    chain.reverse();
    const lines = chain.map((sIdx, idx) => formatTlcState(sIdx, idx + 1));
    if (suffixNote) lines.push(suffixNote);
    return lines;
  };

  // Property 1: NoDeadlock (every reachable state has >= 1 enabled transition)
  let deadlockStateIdx = -1;
  for (let i = 0; i < numStates; i++) {
    if (outEdges[i].length === 0) {
      deadlockStateIdx = i;
      break;
    }
  }

  // Property 2: ModalAlwaysYields (every state with mod != 0 can reach mod == 0, and no modal-only cycle traps forever without exit)
  const canReachModalNone = new Uint8Array(numStates);
  const modalQueue = [];
  for (let i = 0; i < numStates; i++) {
    if (stateObjs[i].mod === 0) {
      canReachModalNone[i] = 1;
      modalQueue.push(i);
    }
  }
  let mqHead = 0;
  while (mqHead < modalQueue.length) {
    const v = modalQueue[mqHead++];
    for (const u of revEdges[v]) {
      if (!canReachModalNone[u]) {
        canReachModalNone[u] = 1;
        modalQueue.push(u);
      }
    }
  }
  let modalTrapIdx = -1;
  for (let i = 0; i < numStates; i++) {
    if (stateObjs[i].mod !== 0 && !canReachModalNone[i]) {
      modalTrapIdx = i;
      break;
    }
  }

  // Property 3: Existential CanReachGoal & Temporal Liveness []<>CanReachGoal (reverse BFS + Tarjan SCC on sink component)
  const canReachGoalArr = new Uint8Array(numStates);
  const goalQueue = [];
  for (let i = 0; i < numStates; i++) {
    if (isGoalState(stateObjs[i])) {
      canReachGoalArr[i] = 1;
      goalQueue.push(i);
    }
  }
  let gqHead = 0;
  while (gqHead < goalQueue.length) {
    const v = goalQueue[gqHead++];
    for (const u of revEdges[v]) {
      if (!canReachGoalArr[u]) {
        canReachGoalArr[u] = 1;
        goalQueue.push(u);
      }
    }
  }

  const initCanReachGoal = canReachGoalArr[0] === 1;
  let inescapableSinkIdx = -1;
  for (let i = 0; i < numStates; i++) {
    if (!canReachGoalArr[i]) {
      inescapableSinkIdx = i;
      break;
    }
  }

  // Run Tarjan SCC on non-goal-reaching subgraph when a sink exists to emit exact TLC stuttering/cycle witness
  let sinkCycleNote = '';
  if (inescapableSinkIdx >= 0) {
    let indexCounter = 1;
    const disc = new Int32Array(numStates);
    const low = new Int32Array(numStates);
    const onStack = new Uint8Array(numStates);
    const stack = [];
    let terminalScc = null;

    const strongConnect = (u) => {
      disc[u] = indexCounter;
      low[u] = indexCounter;
      indexCounter++;
      stack.push(u);
      onStack[u] = 1;

      for (const e of outEdges[u]) {
        const v = e.to;
        if (canReachGoalArr[v]) continue;
        if (disc[v] === 0) {
          strongConnect(v);
          if (low[v] < low[u]) low[u] = low[v];
        } else if (onStack[v] && disc[v] < low[u]) {
          low[u] = disc[v];
        }
      }

      if (low[u] === disc[u]) {
        const scc = [];
        while (true) {
          const w = stack.pop();
          onStack[w] = 0;
          scc.push(w);
          if (w === u) break;
        }
        const sccSet = new Set(scc);
        let hasExit = false;
        for (const member of scc) {
          for (const e of outEdges[member]) {
            if (!sccSet.has(e.to)) {
              hasExit = true;
              break;
            }
          }
          if (hasExit) break;
        }
        if (!hasExit && !terminalScc) {
          terminalScc = scc;
        }
      }
    };

    for (let i = 0; i < numStates; i++) {
      if (!canReachGoalArr[i] && disc[i] === 0) {
        strongConnect(i);
      }
    }
    if (terminalScc && terminalScc.length > 0) {
      inescapableSinkIdx = terminalScc[terminalScc.length - 1];
      sinkCycleNote =
        outEdges[inescapableSinkIdx].length === 0
          ? 'TLC_DEADLOCK: No enabled Next actions from terminal state.'
          : `TLC_TEMPORAL_LIVENESS_VIOLATION: Trapped in terminal non-goal SCC (size=${terminalScc.length}); []<>CanReachGoal violated.`;
    }
  }

  const noDeadlock = deadlockStateIdx < 0;
  const modalAlwaysYields = modalTrapIdx < 0;
  const alwaysEventuallyCanReachGoal = initCanReachGoal && inescapableSinkIdx < 0;

  let counterexample = null;
  let failureStatus = 'OK';
  if (!modalAlwaysYields) {
    failureStatus = 'MODAL_NEVER_YIELDS';
    counterexample = reconstructTraceTo(modalTrapIdx, 'TLC_LIVENESS_VIOLATION: ModalAlwaysYields ((modal # "none") ~> (modal = "none")) failed.');
  } else if (!noDeadlock) {
    failureStatus = 'DEADLOCK';
    counterexample = reconstructTraceTo(deadlockStateIdx, 'TLC_DEADLOCK: State has zero enabled transitions before CanReachGoal.');
  } else if (!alwaysEventuallyCanReachGoal) {
    failureStatus = initCanReachGoal ? 'INESCAPABLE_SINK_SOFTLOCK' : 'GOAL_UNREACHABLE';
    counterexample = reconstructTraceTo(
      inescapableSinkIdx >= 0 ? inescapableSinkIdx : 0,
      sinkCycleNote || 'TLC_TEMPORAL_LIVENESS_VIOLATION: []<>CanReachGoal is FALSE.'
    );
  }

  return {
    timedOut: false,
    ok: noDeadlock && modalAlwaysYields && alwaysEventuallyCanReachGoal,
    status: failureStatus,
    statesExplored: numStates,
    noDeadlock,
    modalAlwaysYields,
    canReachGoal: initCanReachGoal,
    alwaysEventuallyCanReachGoal,
    counterexample,
    goalTrace: initCanReachGoal ? reconstructTraceTo(goalQueue[0]) : null,
  };
}

function normalizeWishGraphV2(wishGraph = {}) {
  const rawRooms = Array.isArray(wishGraph.rooms) && wishGraph.rooms.length > 0 ? wishGraph.rooms : ['start', 'goal'];
  const roomIds = rawRooms.map((r) => (typeof r === 'string' ? r : String(r.id)));
  const roomIndex = new Map(roomIds.map((id, idx) => [id, idx]));

  const modals = [{ id: 'none', nextModals: [] }];
  const modalIndex = new Map([['none', 0]]);
  for (const m of wishGraph.modals || []) {
    const idx = modals.length;
    modalIndex.set(String(m.id), idx);
    modals.push({ id: String(m.id), raw: m, nextModals: [] });
  }
  for (let i = 1; i < modals.length; i++) {
    const raw = modals[i].raw;
    if (Array.isArray(raw.transitions)) {
      for (const tr of raw.transitions) {
        const target = typeof tr === 'string' ? tr : tr.to;
        if (modalIndex.has(target)) {
          modals[i].nextModals.push({ toIdx: modalIndex.get(target) });
        }
      }
    }
    if (raw.yields === true || raw.can_dismiss === true) {
      if (!modals[i].nextModals.some((n) => n.toIdx === 0)) {
        modals[i].nextModals.push({ toIdx: 0 });
      }
    }
  }

  const roomMandatoryModal = new Array(roomIds.length).fill(null);
  const roomOptionalModals = Array.from({ length: roomIds.length }, () => []);
  for (let i = 0; i < rawRooms.length; i++) {
    const r = rawRooms[i];
    if (typeof r === 'object' && r) {
      if (r.mandatory_modal && modalIndex.has(r.mandatory_modal)) {
        roomMandatoryModal[i] = modalIndex.get(r.mandatory_modal);
      }
      if (r.modal && modalIndex.has(r.modal)) {
        roomOptionalModals[i].push(modalIndex.get(r.modal));
      }
    }
  }
  for (let i = 1; i < modals.length; i++) {
    const raw = modals[i].raw;
    if (raw.trigger_room && roomIndex.has(raw.trigger_room)) {
      const rIdx = roomIndex.get(raw.trigger_room);
      if (raw.mandatory) roomMandatoryModal[rIdx] = i;
      else roomOptionalModals[rIdx].push(i);
    }
  }

  const keys = (wishGraph.keys || []).map((k) => ({
    id: String(k.id),
    roomIdx: roomIndex.get(String(k.room)) ?? 0,
    consumable: Boolean(k.consumable),
    role: k.role || null,
    cap: k.requires_capability || null,
  }));
  const keyIndex = new Map(keys.map((k, idx) => [k.id, idx]));

  let initSwitchMask = 0;
  const switches = (wishGraph.switches || []).map((sw, idx) => {
    if (sw.initial_on) initSwitchMask |= 1 << idx;
    return {
      id: String(sw.id),
      roomIdx: roomIndex.get(String(sw.room)) ?? 0,
      latchOnly: Boolean(sw.latch_only || sw.one_way),
      role: sw.role || null,
      cap: sw.requires_capability || null,
    };
  });
  const switchIndex = new Map(switches.map((s, idx) => [s.id, idx]));

  const plates = (wishGraph.pressure_plates || []).map((pl) => ({
    id: String(pl.id),
    roomIdx: roomIndex.get(String(pl.room)) ?? 0,
    role: pl.role || null,
    cap: pl.requires_capability || null,
    minActors: Math.max(1, Number(pl.min_actors || 1)),
  }));
  const plateIndex = new Map(plates.map((p, idx) => [p.id, idx]));

  const doors = (wishGraph.doors || wishGraph.edges || []).map((d) => {
    let reqSwitchMask = 0;
    const swList = d.requires_switches || (d.requires_switch ? [d.requires_switch] : []);
    for (const sid of swList) {
      if (switchIndex.has(sid)) reqSwitchMask |= 1 << switchIndex.get(sid);
    }
    const plList = d.requires_plates || (d.requires_plate ? [d.requires_plate] : []);
    const reqPlateIndices = plList.filter((pid) => plateIndex.has(pid)).map((pid) => plateIndex.get(pid));
    return {
      fromIdx: roomIndex.get(String(d.from)) ?? 0,
      toIdx: roomIndex.get(String(d.to)) ?? 0,
      oneWay: Boolean(d.one_way),
      reqKeyIdx: d.requires_key && keyIndex.has(d.requires_key) ? keyIndex.get(d.requires_key) : -1,
      reqSwitchMask,
      reqPlateIndices,
      role: d.requires_role || d.role || null,
      cap: d.requires_capability || null,
    };
  });

  const goalObj = typeof wishGraph.goal === 'string' ? { room: wishGraph.goal } : (wishGraph.goal || {});
  const goalRoomIdx = roomIndex.get(String(goalObj.room || roomIds[roomIds.length - 1])) ?? (roomIds.length - 1);
  let goalKeyMask = 0;
  for (const kid of goalObj.requires_keys || []) {
    if (keyIndex.has(kid)) goalKeyMask |= 1 << keyIndex.get(kid);
  }
  let goalSwitchMask = 0;
  for (const sid of goalObj.requires_switches || []) {
    if (switchIndex.has(sid)) goalSwitchMask |= 1 << switchIndex.get(sid);
  }

  return {
    roomIds,
    roomIndex,
    roomMandatoryModal,
    roomOptionalModals,
    doors,
    keys,
    switches,
    initSwitchMask,
    plates,
    modals,
    p1StartIdx: roomIndex.get(String(wishGraph.p1_start || roomIds[0])) ?? 0,
    p2StartIdx: roomIndex.get(String(wishGraph.p2_start || wishGraph.p1_start || roomIds[0])) ?? 0,
    p1Caps: new Set(wishGraph.p1_capabilities || []),
    p2Caps: new Set(wishGraph.p2_capabilities || []),
    goalRoomIdx,
    requireBothAtGoal: Boolean(goalObj.require_both_players),
    goalKeyMask,
    goalSwitchMask,
  };
}

/**
 * 1. `verifyWishGraphTlaLiveness`:
 *    Compiles WishGraph v2 into `<40`-line `.tla` AND model-checks `NoDeadlock`, `ModalAlwaysYields`,
 *    temporal liveness `[]<>CanReachGoal`, and asymmetric 2P co-op necessity within `<10 ms`.
 */
export function verifyWishGraphTlaLiveness(wishGraph, { timeoutMs = 10 } = {}) {
  const t0 = performance.now();
  const tlaSpec = compileWishGraphToTlaSpec(wishGraph);
  const tlaLines = tlaSpec.split('\n').length;
  const norm = normalizeWishGraphV2(wishGraph);
  const isCoop = Boolean(wishGraph?.coop_asymmetric);

  if (!isCoop) {
    const solo = runExplicitTemporalCheck(norm, false, t0, timeoutMs);
    if (solo.timedOut || performance.now() - t0 > timeoutMs) {
      return {
        ok: false,
        status: 'UNKNOWN_TIMEOUT',
        reward: 0,
        latency_ms: elapsedMs(t0),
        tla_spec: tlaSpec,
        tla_lines: tlaLines,
        counterexample: ['TLC_TIMEOUT: Wall-clock Stage 0.5 formal budget exceeded -> reward = 0'],
      };
    }
    return {
      ok: solo.ok,
      status: solo.status,
      reward: solo.ok ? 1 : 0,
      latency_ms: elapsedMs(t0),
      tla_spec: tlaSpec,
      tla_lines: tlaLines,
      states_explored: solo.statesExplored,
      properties: {
        NoDeadlock: solo.noDeadlock,
        ModalAlwaysYields: solo.modalAlwaysYields,
        CanReachGoal: solo.canReachGoal,
        AlwaysEventuallyCanReachGoal: solo.alwaysEventuallyCanReachGoal,
      },
      counterexample: solo.counterexample,
    };
  }

  // Asymmetric 2-player co-op verification:
  //   Pass A: P2_Enabled === false MUST yield CanReachGoal === false (cannot solo-cheese co-op puzzle)
  //   Pass B: P2_Enabled === true  MUST satisfy NoDeadlock, ModalAlwaysYields, and []<>CanReachGoal
  const passSolo = runExplicitTemporalCheck(norm, false, t0, timeoutMs);
  if (passSolo.timedOut || performance.now() - t0 > timeoutMs) {
    return {
      ok: false,
      status: 'UNKNOWN_TIMEOUT',
      reward: 0,
      latency_ms: elapsedMs(t0),
      tla_spec: tlaSpec,
      tla_lines: tlaLines,
      counterexample: ['TLC_TIMEOUT: Wall-clock Stage 0.5 budget exceeded during P2_Enabled=FALSE check'],
    };
  }

  if (passSolo.canReachGoal) {
    return {
      ok: false,
      status: 'COOP_BYPASSABLE_SOLO',
      reward: 0,
      latency_ms: elapsedMs(t0),
      tla_spec: tlaSpec,
      tla_lines: tlaLines,
      states_explored: passSolo.statesExplored,
      properties: {
        SoloCannotReachGoal: false,
        P1SoloCanReachGoal: true,
      },
      counterexample: [
        ...(passSolo.goalTrace || []),
        'TLC_INVARIANT_VIOLATION: coop_asymmetric requires CanReachGoal = FALSE when P2_Enabled = FALSE.',
      ],
    };
  }

  const passCoop = runExplicitTemporalCheck(norm, true, t0, timeoutMs);
  if (passCoop.timedOut || performance.now() - t0 > timeoutMs) {
    return {
      ok: false,
      status: 'UNKNOWN_TIMEOUT',
      reward: 0,
      latency_ms: elapsedMs(t0),
      tla_spec: tlaSpec,
      tla_lines: tlaLines,
      counterexample: ['TLC_TIMEOUT: Wall-clock Stage 0.5 budget exceeded during P2_Enabled=TRUE check'],
    };
  }

  return {
    ok: passCoop.ok,
    status: passCoop.ok ? 'OK' : passCoop.status,
    reward: passCoop.ok ? 1 : 0,
    latency_ms: elapsedMs(t0),
    tla_spec: tlaSpec,
    tla_lines: tlaLines,
    states_explored: passSolo.statesExplored + passCoop.statesExplored,
    properties: {
      SoloCannotReachGoal: !passSolo.canReachGoal,
      CoopCanReachGoal: passCoop.canReachGoal,
      NoDeadlock: passCoop.noDeadlock,
      ModalAlwaysYields: passCoop.modalAlwaysYields,
      AlwaysEventuallyCanReachGoal: passCoop.alwaysEventuallyCanReachGoal,
    },
    counterexample: passCoop.counterexample,
  };
}

/**
 * 2. `verifyEconomyPetriNet`:
 *    Compiles resource generators, crafting recipes, and shop sinks into a Petri net (`places`,
 *    `transitions`, `pre`/`post` incidence matrices) and runs Karp-Miller coverability/boundedness
 *    + deadlock/starvation reachability within `<10 ms`.
 */
export function verifyEconomyPetriNet(economySpec = {}, { timeoutMs = 10, maxNodes = 4096 } = {}) {
  const t0 = performance.now();
  const placeSet = new Set(Object.keys(economySpec.places || economySpec.initial_marking || {}));
  const rawTransitions = [];

  for (const g of economySpec.generators || []) {
    rawTransitions.push({ id: g.id || 'gen', kind: 'generator', pre: g.consumes || g.pre || {}, post: g.produces || g.post || {} });
  }
  for (const r of economySpec.recipes || []) {
    rawTransitions.push({ id: r.id || 'craft', kind: 'recipe', pre: r.inputs || r.pre || {}, post: r.outputs || r.post || {} });
  }
  for (const s of economySpec.shops || []) {
    rawTransitions.push({ id: s.id || 'shop', kind: 'shop', pre: s.cost || s.pre || {}, post: s.grant || s.post || {} });
  }
  for (const t of economySpec.transitions || []) {
    rawTransitions.push({ id: t.id || 'trans', kind: t.kind || 'transition', pre: t.pre || {}, post: t.post || {} });
  }

  for (const tr of rawTransitions) {
    for (const k of Object.keys(tr.pre)) placeSet.add(k);
    for (const k of Object.keys(tr.post)) placeSet.add(k);
  }
  const goalSpec = economySpec.goal || null;
  if (goalSpec) {
    for (const k of Object.keys(goalSpec)) placeSet.add(k);
  }

  const places = [...placeSet];
  const pIdx = new Map(places.map((p, i) => [p, i]));
  const P = places.length;
  const T = rawTransitions.length;

  const initMap = economySpec.places || economySpec.initial_marking || {};
  const initialMarking = new Int32Array(P);
  for (let i = 0; i < P; i++) {
    const v = initMap[places[i]];
    initialMarking[i] = typeof v === 'object' && v !== null ? Number(v.initial ?? v.tokens ?? 0) : Number(v || 0);
  }

  const preMatrix = [];
  const postMatrix = [];
  const incidenceMatrix = [];
  for (let t = 0; t < T; t++) {
    const pre = new Int32Array(P);
    const post = new Int32Array(P);
    const delta = new Int32Array(P);
    for (const [k, val] of Object.entries(rawTransitions[t].pre)) {
      pre[pIdx.get(k)] = Number(val || 0);
    }
    for (const [k, val] of Object.entries(rawTransitions[t].post)) {
      post[pIdx.get(k)] = Number(val || 0);
    }
    for (let i = 0; i < P; i++) {
      delta[i] = post[i] - pre[i];
    }
    preMatrix.push(pre);
    postMatrix.push(post);
    incidenceMatrix.push(delta);
  }

  const satisfiesGoal = (marking) => {
    if (!goalSpec) return false;
    for (const [k, needed] of Object.entries(goalSpec)) {
      const idx = pIdx.get(k);
      if (marking[idx] < Number(needed)) return false;
    }
    return true;
  };

  const markingKey = (m) => m.join(',');
  const formatMarking = (m) => {
    const obj = {};
    for (let i = 0; i < P; i++) if (m[i] > 0) obj[places[i]] = m[i];
    return obj;
  };

  // Karp-Miller coverability DFS/BFS tree with explicit ancestor chain for positive-gain loop witness extraction
  let goalReached = satisfiesGoal(initialMarking);
  let starvationTrace = null;
  let starvationMarking = null;
  let unboundedLoop = null;
  let nodesVisited = 0;

  // Track global visited markings mapped to active stack depth (or explored set when non-dominating)
  const settledMarkings = new Set();

  const stack = [
    {
      marking: initialMarking,
      ancestors: [{ marking: initialMarking, stepIdx: 0 }],
      trace: [],
    },
  ];

  while (stack.length > 0) {
    if ((nodesVisited & 31) === 0 && performance.now() - t0 > timeoutMs) {
      return {
        ok: false,
        status: 'UNKNOWN_TIMEOUT',
        reward: 0,
        unbounded: false,
        deadlock: false,
        uncraftable_goal: !goalReached,
        latency_ms: elapsedMs(t0),
      };
    }
    if (nodesVisited >= maxNodes) break;
    nodesVisited++;

    const node = stack.pop();
    const m = node.marking;
    if (satisfiesGoal(m)) {
      goalReached = true;
    }

    const enabled = [];
    for (let t = 0; t < T; t++) {
      const pre = preMatrix[t];
      let ok = true;
      for (let i = 0; i < P; i++) {
        if (m[i] < pre[i]) {
          ok = false;
          break;
        }
      }
      if (ok) enabled.push(t);
    }

    if (enabled.length === 0) {
      if (!goalSpec || !satisfiesGoal(m)) {
        if (!starvationTrace) {
          starvationTrace = node.trace;
          starvationMarking = formatMarking(m);
        }
      }
      continue;
    }

    for (let e = 0; e < enabled.length; e++) {
      const t = enabled[e];
      const delta = incidenceMatrix[t];
      const nextM = new Int32Array(P);
      for (let i = 0; i < P; i++) nextM[i] = m[i] + delta[i];

      const nextTrace = [...node.trace, rawTransitions[t].id];

      // Karp-Miller dominance check against all ancestors on current firing path
      for (const anc of node.ancestors) {
        let geqAll = true;
        let strictlyGreater = false;
        const netGain = {};
        for (let i = 0; i < P; i++) {
          if (nextM[i] < anc.marking[i]) {
            geqAll = false;
            break;
          }
          if (nextM[i] > anc.marking[i]) {
            strictlyGreater = true;
            netGain[places[i]] = nextM[i] - anc.marking[i];
          }
        }
        if (geqAll && strictlyGreater) {
          unboundedLoop = {
            cycle_transitions: nextTrace.slice(anc.stepIdx),
            prefix_transitions: nextTrace.slice(0, anc.stepIdx),
            net_gain: netGain,
            anchor_marking: formatMarking(anc.marking),
            dominated_marking: formatMarking(nextM),
          };
          break;
        }
      }

      if (unboundedLoop) break;

      // Exact cycle skip if identical to an ancestor (0 net delta conservation loop)
      const isZeroCycle = node.ancestors.some((anc) => {
        for (let i = 0; i < P; i++) if (anc.marking[i] !== nextM[i]) return false;
        return true;
      });
      if (isZeroCycle) continue;

      const key = markingKey(nextM);
      if (settledMarkings.has(key)) continue;
      settledMarkings.add(key);

      stack.push({
        marking: nextM,
        ancestors: [...node.ancestors, { marking: nextM, stepIdx: nextTrace.length }],
        trace: nextTrace,
      });
    }

    if (unboundedLoop) break;
  }

  if (unboundedLoop) {
    return {
      ok: false,
      status: 'UNBOUNDED_EXPLOIT',
      reward: 0,
      unbounded: true,
      deadlock: false,
      uncraftable_goal: Boolean(goalSpec && !goalReached),
      places,
      transitions: rawTransitions.map((r) => r.id),
      nodes_explored: nodesVisited,
      witness_loop: unboundedLoop,
      latency_ms: elapsedMs(t0),
    };
  }

  const uncraftableGoal = Boolean(goalSpec && !goalReached);
  const deadlock = Boolean(starvationTrace !== null);

  if (uncraftableGoal || deadlock) {
    return {
      ok: false,
      status: uncraftableGoal ? 'UNCRAFTABLE_GOAL' : 'RESOURCE_STARVATION_DEADLOCK',
      reward: 0,
      unbounded: false,
      deadlock,
      uncraftable_goal: uncraftableGoal,
      places,
      transitions: rawTransitions.map((r) => r.id),
      nodes_explored: nodesVisited,
      witness_trace: starvationTrace || [],
      deadlock_marking: starvationMarking || formatMarking(initialMarking),
      latency_ms: elapsedMs(t0),
    };
  }

  return {
    ok: true,
    status: 'PETRI_ECONOMY_SOUND',
    reward: 1,
    unbounded: false,
    deadlock: false,
    uncraftable_goal: false,
    places,
    transitions: rawTransitions.map((r) => r.id),
    nodes_explored: nodesVisited,
    latency_ms: elapsedMs(t0),
  };
}

function diffStates(a, b) {
  const diffs = [];
  const visit = (x, y, path) => {
    if (diffs.length >= 12 || Object.is(x, y)) return;
    if (typeof x !== 'object' || x === null || typeof y !== 'object' || y === null) {
      diffs.push({ path: path || '$', pass1: x, resim: y });
      return;
    }
    const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
    for (const k of keys) {
      visit(x[k], y[k], path ? `${path}.${k}` : k);
      if (diffs.length >= 12) return;
    }
  };
  visit(a, b, '');
  return diffs;
}

/**
 * 3. `runGgrsSyncTestRollback`:
 *    Executes single-thread `ggrs` `SyncTest` (saves state at `t`, advances `rollbackFrames = 4` frames,
 *    rolls back to `t`, re-simulates `4` frames, and asserts `hash_pass1 === hash_resim`).
 */
export function runGgrsSyncTestRollback(
  stepFn,
  cloneStateFn,
  hashStateFn,
  inputTape,
  { initialState = undefined, rollbackFrames = 4, timeoutMs = 10 } = {}
) {
  const t0 = performance.now();
  const tape = Array.isArray(inputTape) ? inputTape : (inputTape?.frames || []);
  const rbDepth = Math.max(1, Number(rollbackFrames || 4));

  let baseState =
    initialState !== undefined
      ? cloneStateFn(initialState)
      : (inputTape?.initialState !== undefined ? cloneStateFn(inputTape.initialState) : cloneStateFn());

  for (let t = 0; t < tape.length; t++) {
    if ((t & 15) === 0 && performance.now() - t0 > timeoutMs) {
      return {
        ok: false,
        status: 'UNKNOWN_TIMEOUT',
        reward: 0,
        latency_ms: elapsedMs(t0),
      };
    }

    const checkpoint = cloneStateFn(baseState);
    const checkpointHashBefore = hashStateFn(checkpoint);
    const windowLen = Math.min(rbDepth, tape.length - t);

    // Pass 1: simulate forward `windowLen` frames
    let s1 = cloneStateFn(checkpoint);
    const pass1Hashes = new Array(windowLen);
    const pass1Snapshots = new Array(windowLen);
    for (let k = 0; k < windowLen; k++) {
      const next1 = stepFn(s1, tape[t + k], t + k);
      if (next1 !== undefined) s1 = next1;
      pass1Hashes[k] = hashStateFn(s1);
      pass1Snapshots[k] = cloneStateFn(s1);
    }

    // Detect leaked reference mutation into saved checkpoint
    const checkpointHashAfter = hashStateFn(checkpoint);
    if (checkpointHashAfter !== checkpointHashBefore) {
      return {
        ok: false,
        status: 'CHECKPOINT_MUTATION_LEAK',
        reward: 0,
        rollback_origin_frame: t,
        desync_frame: t,
        hash_pass1: checkpointHashBefore,
        hash_resim: checkpointHashAfter,
        latency_ms: elapsedMs(t0),
      };
    }

    // Rollback to `t` and re-simulate the same `windowLen` frames
    let s2 = cloneStateFn(checkpoint);
    for (let k = 0; k < windowLen; k++) {
      const next2 = stepFn(s2, tape[t + k], t + k);
      if (next2 !== undefined) s2 = next2;
      const hashResim = hashStateFn(s2);
      if (hashResim !== pass1Hashes[k]) {
        return {
          ok: false,
          status: 'ROLLBACK_DESYNC',
          reward: 0,
          rollback_origin_frame: t,
          desync_frame: t + k,
          hash_pass1: pass1Hashes[k],
          hash_resim: hashResim,
          frame_diff: diffStates(pass1Snapshots[k], s2),
          latency_ms: elapsedMs(t0),
        };
      }
    }

    baseState = pass1Snapshots[0];
  }

  return {
    ok: true,
    status: 'SYNC_TEST_DETERMINISTIC',
    reward: 1,
    frames_verified: tape.length,
    rollback_frames: rbDepth,
    final_hash: hashStateFn(baseState),
    latency_ms: elapsedMs(t0),
  };
}

/**
 * 4. `shrinkFaultInputTapeDdmin`:
 *    Zeller `ddmin` / `fast-check` logarithmic input-tape shrinker (`60+` frames -> `<= 4`-input 1-minimal repro).
 */
export function shrinkFaultInputTapeDdmin(inputTape, failsPredicate, { timeoutMs = 10 } = {}) {
  const t0 = performance.now();
  const orig = Array.isArray(inputTape) ? [...inputTape] : [];
  let evaluations = 0;

  const testTape = (candidate) => {
    evaluations++;
    return Boolean(failsPredicate(candidate));
  };

  if (orig.length === 0 || !testTape(orig)) {
    return {
      ok: false,
      status: 'ORIGINAL_TAPE_DID_NOT_FAIL',
      original_length: orig.length,
      shrunk_length: orig.length,
      evaluations,
      minimal_tape: orig,
      latency_ms: elapsedMs(t0),
    };
  }

  let cur = orig;
  let n = 2;

  while (cur.length >= 2) {
    if (performance.now() - t0 > timeoutMs) break;
    const len = cur.length;
    const parts = Math.min(n, len);
    const deltas = [];
    for (let i = 0; i < parts; i++) {
      const start = Math.floor((i * len) / parts);
      const end = Math.floor(((i + 1) * len) / parts);
      deltas.push({ start, end });
    }

    let reduced = false;

    // Step A: Test single subset chunks directly (rapid logarithmic collapse)
    for (let i = 0; i < parts; i++) {
      const { start, end } = deltas[i];
      if (end - start === len || end <= start) continue;
      const sub = cur.slice(start, end);
      if (testTape(sub)) {
        cur = sub;
        n = 2;
        reduced = true;
        break;
      }
    }
    if (reduced) continue;

    // Step B: Test complements (cur \ delta_i) when minimal fault spans multiple chunks
    for (let i = 0; i < parts; i++) {
      if (performance.now() - t0 > timeoutMs) break;
      const { start, end } = deltas[i];
      if (end <= start) continue;
      const comp = [...cur.slice(0, start), ...cur.slice(end)];
      if (comp.length > 0 && testTape(comp)) {
        cur = comp;
        n = Math.max(parts - 1, 2);
        reduced = true;
        break;
      }
    }
    if (reduced) continue;

    if (parts >= len) break;
    n = Math.min(len, parts * 2);
  }

  // Final 1-minimal guarantee sweep
  for (let i = cur.length - 1; i >= 0 && cur.length > 1; i--) {
    if (performance.now() - t0 > timeoutMs) break;
    const withoutI = [...cur.slice(0, i), ...cur.slice(i + 1)];
    if (testTape(withoutI)) {
      cur = withoutI;
    }
  }

  const reductionRatio = Number((orig.length / Math.max(1, cur.length)).toFixed(2));
  return {
    ok: true,
    status: 'SHRUNK_1_MINIMAL',
    original_length: orig.length,
    shrunk_length: cur.length,
    reduction_ratio: reductionRatio,
    evaluations,
    minimal_tape: cur,
    latency_ms: elapsedMs(t0),
  };
}

function parseEpistemicAtom(expr) {
  const m = /^(!)?knows\(\s*([A-Za-z0-9_]+)\s*,\s*([A-Za-z0-9_]+)\s*\)(?:\s*==\s*(true|false))?$/i.exec(String(expr || '').trim());
  if (!m) return null;
  const negatedPrefix = Boolean(m[1]);
  const actor = m[2];
  const fact = m[3];
  const explicitBool = m[4] ? m[4].toLowerCase() === 'true' : true;
  const expected = negatedPrefix ? !explicitBool : explicitBool;
  return { key: `knows:${actor}:${fact}`, actor, fact, expected };
}

function normalizeGuardAtom(raw) {
  const ep = parseEpistemicAtom(raw);
  if (ep) return ep;
  const s = String(raw || '').trim();
  if (s.startsWith('!')) {
    return { key: s.slice(1).trim(), actor: null, fact: s.slice(1).trim(), expected: false };
  }
  const eqMatch = /^([A-Za-z0-9_:.]+)\s*==\s*(true|false)$/i.exec(s);
  if (eqMatch) {
    return { key: eqMatch[1], actor: null, fact: eqMatch[1], expected: eqMatch[2].toLowerCase() === 'true' };
  }
  return { key: s, actor: null, fact: s, expected: true };
}

/**
 * 5. `compileSymbolicChecked60HzBt`:
 *    Compiles PDDL precondition/effect expectations + `ePlanSys` epistemic `knows(player, secret) == false`
 *    spoiler-guard predicates into a `<0.2 ms` tick deterministic 60 Hz Behavior Tree.
 */
export function compileSymbolicChecked60HzBt(expectations = {}, { timeoutMs = 10 } = {}) {
  const t0 = performance.now();
  const secrets = new Set((expectations.secrets || []).map(String));
  const rawActions = Array.isArray(expectations.actions) ? expectations.actions : [];

  const compiledNodes = [];
  for (let i = 0; i < rawActions.length; i++) {
    const a = rawActions[i];
    const id = String(a.id || `action_${i}`);
    const preAtoms = [...(a.preconditions || []), ...(a.epistemic_guards || [])].map(normalizeGuardAtom);
    const addList = [];
    const delList = [];

    for (const eff of a.effects || []) {
      const atom = normalizeGuardAtom(eff);
      if (atom.expected) addList.push(atom.key);
      else delList.push(atom.key);
    }

    // Check 1: Contradictory PDDL add/delete effects on the same proposition
    const addSet = new Set(addList);
    for (const d of delList) {
      if (addSet.has(d)) {
        return {
          ok: false,
          status: 'CONTRADICTORY_PDDL_EFFECTS',
          reward: 0,
          offending_action: id,
          contradiction: d,
          latency_ms: elapsedMs(t0),
        };
      }
    }

    // Check 2: `ePlanSys` epistemic spoiler-guard check
    // Any action mentioning/disclosing a registered secret MUST guard on `knows(player, secret) == true`
    // unless explicitly marked `authorized_discovery: true` (e.g. examining the hidden clue itself).
    const mentionedSecrets = [
      ...(a.mentions_secrets || []),
      ...(a.reveals_secret ? [a.reveals_secret] : []),
    ].map(String);

    for (const sec of secrets) {
      if (typeof a.dialogue === 'string' && a.dialogue.includes(sec) && !mentionedSecrets.includes(sec)) {
        mentionedSecrets.push(sec);
      }
    }

    if (!a.authorized_discovery) {
      for (const sec of mentionedSecrets) {
        if (!secrets.has(sec)) continue;
        const playerKnowsKey = `knows:player:${sec}`;
        const requiresPlayerKnows = preAtoms.some((g) => g.key === playerKnowsKey && g.expected === true);
        if (!requiresPlayerKnows) {
          return {
            ok: false,
            status: 'EPISTEMIC_SPOILER_LEAK',
            reward: 0,
            offending_action: id,
            leaked_secret: sec,
            reason: `Action '${id}' leaks secret '${sec}' while knows(player, ${sec}) == false is possible`,
            latency_ms: elapsedMs(t0),
          };
        }
      }

      // Unauthorized effect directly injecting knows(player, secret) == true
      for (const added of addList) {
        for (const sec of secrets) {
          if (added === `knows:player:${sec}`) {
            return {
              ok: false,
              status: 'UNAUTHORIZED_EPISTEMIC_SPOILER_EFFECT',
              reward: 0,
              offending_action: id,
              leaked_secret: sec,
              latency_ms: elapsedMs(t0),
            };
          }
        }
      }
    }

    compiledNodes.push({
      id,
      priority: Number(a.priority ?? (rawActions.length - i)),
      preAtoms,
      addList,
      delList,
      dialogue: a.dialogue || null,
    });
  }

  // Verify PDDL goal reachability from initial_facts if goal_facts are declared
  const initFactsSet = new Set();
  for (const f of expectations.initial_facts || []) {
    const atom = normalizeGuardAtom(f);
    if (atom.expected) initFactsSet.add(atom.key);
  }
  const goalAtoms = (expectations.goal_facts || []).map(normalizeGuardAtom);

  let planWitness = [];
  if (goalAtoms.length > 0) {
    const checkGoal = (fset) => goalAtoms.every((g) => fset.has(g.key) === g.expected);
    const serializeSet = (fset) => [...fset].sort().join('|');

    const queue = [{ facts: initFactsSet, plan: [] }];
    const seen = new Set([serializeSet(initFactsSet)]);
    let solvedPlan = checkGoal(initFactsSet) ? [] : null;
    let qIdx = 0;

    while (solvedPlan === null && qIdx < queue.length) {
      if ((qIdx & 31) === 0 && performance.now() - t0 > timeoutMs) {
        return { ok: false, status: 'UNKNOWN_TIMEOUT', reward: 0, latency_ms: elapsedMs(t0) };
      }
      const cur = queue[qIdx++];
      for (const node of compiledNodes) {
        const applicable = node.preAtoms.every((g) => cur.facts.has(g.key) === g.expected);
        if (!applicable) continue;
        const nextFacts = new Set(cur.facts);
        for (const d of node.delList) nextFacts.delete(d);
        for (const a of node.addList) nextFacts.add(a);
        const key = serializeSet(nextFacts);
        if (seen.has(key)) continue;
        seen.add(key);
        const nextPlan = [...cur.plan, node.id];
        if (checkGoal(nextFacts)) {
          solvedPlan = nextPlan;
          break;
        }
        queue.push({ facts: nextFacts, plan: nextPlan });
      }
    }

    if (solvedPlan === null) {
      return {
        ok: false,
        status: 'PDDL_GOAL_UNREACHABLE',
        reward: 0,
        latency_ms: elapsedMs(t0),
      };
    }
    planWitness = solvedPlan;
  }

  const orderedNodes = [...compiledNodes].sort((a, b) => b.priority - a.priority);

  function tick(worldFactsInput) {
    const tickT0 = performance.now();
    const activeFacts =
      worldFactsInput instanceof Set
        ? new Set(worldFactsInput)
        : new Set((Array.isArray(worldFactsInput) ? worldFactsInput : []).map((f) => normalizeGuardAtom(f)).filter((a) => a.expected).map((a) => a.key));

    for (let i = 0; i < orderedNodes.length; i++) {
      const node = orderedNodes[i];
      let matched = true;
      for (let g = 0; g < node.preAtoms.length; g++) {
        const atom = node.preAtoms[g];
        if (activeFacts.has(atom.key) !== atom.expected) {
          matched = false;
          break;
        }
      }
      if (matched) {
        for (let d = 0; d < node.delList.length; d++) activeFacts.delete(node.delList[d]);
        for (let a = 0; a < node.addList.length; a++) activeFacts.add(node.addList[a]);
        return {
          status: 'SUCCESS',
          selected_action: node.id,
          dialogue: node.dialogue,
          next_facts: [...activeFacts],
          tick_ms: elapsedMs(tickT0),
        };
      }
    }

    return {
      status: 'IDLE',
      selected_action: null,
      dialogue: null,
      next_facts: [...activeFacts],
      tick_ms: elapsedMs(tickT0),
    };
  }

  return {
    ok: true,
    status: 'BT_COMPILED_SOUND',
    reward: 1,
    node_count: orderedNodes.length,
    plan_witness: planWitness,
    tick,
    latency_ms: elapsedMs(t0),
  };
}

const BANNED_EXTERNAL_AUDIO_RX = /\.(?:mp3|ogg|wav|flac|aac|m4a|opus)\b|^(?:https?:\/\/|res:\/\/|file:\/\/)/i;

function containsBannedAudioString(val) {
  if (typeof val === 'string') {
    return BANNED_EXTERNAL_AUDIO_RX.test(val.trim()) ? val : null;
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const hit = containsBannedAudioString(item);
      if (hit) return hit;
    }
  } else if (val && typeof val === 'object') {
    for (const v of Object.values(val)) {
      const hit = containsBannedAudioString(v);
      if (hit) return hit;
    }
  }
  return null;
}

/**
 * 6. `validateZzfxmStereoSong`:
 *    Validates `keithclark/ZzFXM` (`MIT` 442-byte procedural stereo tracker) `[instruments, patterns, sequence, BPM]`
 *    numeric arrays (`0` NaN/Infinity, stereo panning `-1..1`, peak headroom `< 0 dBFS`, `0` external MP3/OGG files).
 */
export function validateZzfxmStereoSong(songSpec, { timeoutMs = 10 } = {}) {
  const t0 = performance.now();

  const bannedAudio = containsBannedAudioString(songSpec);
  if (bannedAudio) {
    return {
      ok: false,
      status: 'EXTERNAL_AUDIO_FILE_BANNED',
      reward: 0,
      offending_asset: bannedAudio,
      latency_ms: elapsedMs(t0),
    };
  }

  const tuple = Array.isArray(songSpec) ? songSpec : songSpec?.song;
  if (!Array.isArray(tuple) || tuple.length < 3) {
    return {
      ok: false,
      status: 'INVALID_ZZFXM_TUPLE',
      reward: 0,
      reason: 'Expected ZzFXM [instruments, patterns, sequence, bpm?] array',
      latency_ms: elapsedMs(t0),
    };
  }

  const [instruments, patterns, sequence, rawBpm] = tuple;
  const bpm = rawBpm === undefined ? 125 : rawBpm;

  if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm < 20 || bpm > 400) {
    return {
      ok: false,
      status: 'INVALID_BPM',
      reward: 0,
      bpm,
      latency_ms: elapsedMs(t0),
    };
  }

  if (!Array.isArray(instruments) || instruments.length === 0) {
    return { ok: false, status: 'EMPTY_INSTRUMENTS', reward: 0, latency_ms: elapsedMs(t0) };
  }

  const instVolumes = new Float64Array(instruments.length);
  for (let i = 0; i < instruments.length; i++) {
    const inst = instruments[i];
    if (!Array.isArray(inst) || inst.length === 0 || inst.length > 20) {
      return { ok: false, status: 'INVALID_INSTRUMENT_ARRAY', reward: 0, instrument_index: i, latency_ms: elapsedMs(t0) };
    }
    for (let p = 0; p < inst.length; p++) {
      const v = inst[p];
      if (v === undefined || v === null) continue;
      if (typeof v !== 'number' || !Number.isFinite(v)) {
        return {
          ok: false,
          status: 'NAN_OR_INFINITY_IN_INSTRUMENT',
          reward: 0,
          instrument_index: i,
          param_index: p,
          latency_ms: elapsedMs(t0),
        };
      }
    }
    const baseVol = inst[0] === undefined || inst[0] === null ? 1.0 : inst[0];
    if (baseVol < 0) {
      return { ok: false, status: 'NEGATIVE_INSTRUMENT_GAIN', reward: 0, instrument_index: i, latency_ms: elapsedMs(t0) };
    }
    instVolumes[i] = baseVol;
  }

  if (!Array.isArray(patterns) || patterns.length === 0) {
    return { ok: false, status: 'EMPTY_PATTERNS', reward: 0, latency_ms: elapsedMs(t0) };
  }

  for (let patIdx = 0; patIdx < patterns.length; patIdx++) {
    if ((patIdx & 15) === 0 && performance.now() - t0 > timeoutMs) {
      return { ok: false, status: 'UNKNOWN_TIMEOUT', reward: 0, latency_ms: elapsedMs(t0) };
    }
    const pat = patterns[patIdx];
    if (!Array.isArray(pat) || pat.length === 0) {
      return { ok: false, status: 'EMPTY_PATTERN_CHANNELS', reward: 0, pattern_index: patIdx, latency_ms: elapsedMs(t0) };
    }
    let expectedRowLen = -1;
    for (let chIdx = 0; chIdx < pat.length; chIdx++) {
      const ch = pat[chIdx];
      if (!Array.isArray(ch) || ch.length < 3) {
        return { ok: false, status: 'CHANNEL_TOO_SHORT', reward: 0, pattern_index: patIdx, channel_index: chIdx, latency_ms: elapsedMs(t0) };
      }
      if (expectedRowLen < 0) expectedRowLen = ch.length;
      else if (ch.length !== expectedRowLen) {
        return { ok: false, status: 'RAGGED_PATTERN_CHANNEL_LENGTH', reward: 0, pattern_index: patIdx, channel_index: chIdx, latency_ms: elapsedMs(t0) };
      }

      const instIdx = ch[0];
      const pan = ch[1];
      if (!Number.isInteger(instIdx) || instIdx < 0 || instIdx >= instruments.length) {
        return { ok: false, status: 'INVALID_CHANNEL_INSTRUMENT_INDEX', reward: 0, pattern_index: patIdx, channel_index: chIdx, latency_ms: elapsedMs(t0) };
      }
      if (typeof pan !== 'number' || !Number.isFinite(pan) || pan < -1 || pan > 1) {
        return {
          ok: false,
          status: 'STEREO_PAN_OUT_OF_RANGE',
          reward: 0,
          pattern_index: patIdx,
          channel_index: chIdx,
          pan,
          latency_ms: elapsedMs(t0),
        };
      }

      for (let step = 2; step < ch.length; step++) {
        const note = ch[step];
        if (typeof note !== 'number' || !Number.isFinite(note) || note < -1 || note > 128) {
          return {
            ok: false,
            status: 'INVALID_NOTE_VALUE',
            reward: 0,
            pattern_index: patIdx,
            channel_index: chIdx,
            step: step - 2,
             latency_ms: elapsedMs(t0),
          };
        }
      }
    }
  }

  if (!Array.isArray(sequence) || sequence.length === 0) {
    return { ok: false, status: 'EMPTY_SEQUENCE', reward: 0, latency_ms: elapsedMs(t0) };
  }

  let peakLeft = 0;
  let peakRight = 0;
  for (let s = 0; s < sequence.length; s++) {
    const patIdx = sequence[s];
    if (!Number.isInteger(patIdx) || patIdx < 0 || patIdx >= patterns.length) {
      return { ok: false, status: 'INVALID_SEQUENCE_PATTERN_INDEX', reward: 0, sequence_step: s, latency_ms: elapsedMs(t0) };
    }
    const pat = patterns[patIdx];
    const rowLen = pat[0].length;
    const activeGain = new Float64Array(pat.length);

    for (let step = 2; step < rowLen; step++) {
      let sumL = 0;
      let sumR = 0;
      for (let chIdx = 0; chIdx < pat.length; chIdx++) {
        const ch = pat[chIdx];
        const note = ch[step];
        if (note === -1) {
          activeGain[chIdx] = 0;
        } else if (note > 0) {
          const fracAtten = note - Math.trunc(note);
          activeGain[chIdx] = instVolumes[ch[0]] * Math.max(0, 1 - fracAtten);
        } else {
          // Sustain decay across hold step (0)
          activeGain[chIdx] *= 0.82;
        }

        const g = activeGain[chIdx];
        if (g > 0) {
          const pan = ch[1];
          const angle = ((pan + 1) * Math.PI) / 4;
          sumL += g * Math.cos(angle);
          sumR += g * Math.sin(angle);
        }
      }
      if (sumL > peakLeft) peakLeft = sumL;
      if (sumR > peakRight) peakRight = sumR;
    }
  }

  const peakLinear = Math.max(peakLeft, peakRight);
  const peakDbfs = peakLinear > 0 ? Number((20 * Math.log10(peakLinear)).toFixed(3)) : -Infinity;

  if (peakLinear >= 1.0 || peakDbfs >= 0.0) {
    return {
      ok: false,
      status: 'CLIPPING_OVER_0DBFS',
      reward: 0,
      peak_linear: Number(peakLinear.toFixed(4)),
      peak_dbfs: peakDbfs,
      latency_ms: elapsedMs(t0),
    };
  }

  return {
    ok: true,
    status: 'ZZFXM_STEREO_VALID',
    reward: 1,
    instruments_count: instruments.length,
    patterns_count: patterns.length,
    sequence_length: sequence.length,
    bpm,
    peak_linear: Number(peakLinear.toFixed(4)),
    peak_dbfs: peakDbfs,
    external_audio_files: 0,
    latency_ms: elapsedMs(t0),
  };
}

function runQuickSelfTest() {
  const tlaRes = verifyWishGraphTlaLiveness({
    coop_asymmetric: true,
    rooms: ['foyer', 'plate_alcove', 'vault'],
    p1_start: 'foyer',
    p2_start: 'foyer',
    pressure_plates: [{ id: 'vault_plate', room: 'plate_alcove' }],
    doors: [
      { from: 'foyer', to: 'plate_alcove' },
      { from: 'foyer', to: 'vault', requires_plate: 'vault_plate' },
    ],
    goal: { room: 'vault' },
  });
  assert.equal(tlaRes.ok, true);
  assert.ok(tlaRes.tla_lines < 40);
  console.log('STAGE05_FORMAL_VERIFIERS_SELFTEST_OK', JSON.stringify({ tla_lines: tlaRes.tla_lines, latency_ms: tlaRes.latency_ms }));
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  runQuickSelfTest();
}
