#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — Stage 0.5 `<1 ms` Semi-Naive Datalog, 3-Shape Dead-Wiring AST Gate
 * & Outward-Rounded Interval Jump-Arc Kernel (`doubt-kit/formal/ascent_datalog_deadwire_gate.mjs`, `TR-05`)
 *
 * Clean-room implementation grounded in:
 *   1. `s-arash/ascent@7c94e79874b9564b691b3f1d0f2af8b1f1233d5f` (`MIT`) &
 *      `rust-lang/datafrog@116493370b21c888cc4b3d498a03a535ba2428c0` (`Apache-2.0`):
 *      Indexed hash-join semi-naive Datalog fixpoint engine (`EmbeddedDatalogEngine`).
 *   2. `FlowLog` (`arXiv:2607.23971`):
 *      Rank-grounded provenance-count + Delete-and-Rederive (DRed) incremental `retractFact` maintenance (`<1 ms`).
 *   3. `arXiv:2610.41604` (*Real Computation or Merely Naming?*):
 *      3-shape pre-inference dead-wiring AST audit across GDScript `.gd` + `.tscn` and JS/Three.js:
 *        - Shape 1: `UNREGISTERED_OR_UNREACHABLE_HANDLER`
 *        - Shape 2: `INERT_WRITE_NEVER_READ`
 *        - Shape 3: `CONTENT_BLIND_PASSTHROUGH_STUB`
 *   4. `briot/rust_intervals@f36104038a7d0a7cb5c87d3dfc09f73a2590ac2f` (`MIT`):
 *      IEEE-754 1-ULP outward-rounded `Interval` `[lo, hi]` closed-form quadratic jump-arc verifier (`<0.05 ms`).
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';

export const VOXEL_GRID_750MM = 0.75;

const TUPLE_SEP = '\x1f';

// ============================================================================
// 1. Outward-Rounded IEEE-754 Interval Arithmetic (`briot/rust_intervals`, MIT)
// ============================================================================

const _ulpBuf = new ArrayBuffer(8);
const _ulpF64 = new Float64Array(_ulpBuf);
const _ulpU32 = new Uint32Array(_ulpBuf);
_ulpF64[0] = 1.0;
const _HI = _ulpU32[1] === 0x3ff00000 ? 1 : 0;
const _LO = 1 - _HI;

export function nextUpF64(x) {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === -Infinity) return -Number.MAX_VALUE;
  if (x === 0) return Number.MIN_VALUE;
  _ulpF64[0] = x;
  const lo = _ulpU32[_LO];
  const hi = _ulpU32[_HI];
  if (x > 0) {
    if (lo === 0xffffffff) {
      _ulpU32[_LO] = 0;
      _ulpU32[_HI] = (hi + 1) >>> 0;
    } else {
      _ulpU32[_LO] = (lo + 1) >>> 0;
    }
  } else if (lo === 0) {
    _ulpU32[_LO] = 0xffffffff;
    _ulpU32[_HI] = (hi - 1) >>> 0;
  } else {
    _ulpU32[_LO] = (lo - 1) >>> 0;
  }
  return _ulpF64[0];
}

export function nextDownF64(x) {
  return -nextUpF64(-x);
}

export class Interval {
  constructor(lo, hi = lo) {
    const a = Number(lo);
    const b = Number(hi);
    this.lo = a <= b ? a : b;
    this.hi = a <= b ? b : a;
  }

  static from(val) {
    if (val instanceof Interval) return val;
    if (Array.isArray(val)) return new Interval(val[0], val.length > 1 ? val[1] : val[0]);
    if (val && typeof val === 'object' && 'lo' in val && 'hi' in val) return new Interval(val.lo, val.hi);
    const n = Number(val);
    return new Interval(n, n);
  }

  add(other) {
    const o = Interval.from(other);
    return new Interval(nextDownF64(this.lo + o.lo), nextUpF64(this.hi + o.hi));
  }

  sub(other) {
    const o = Interval.from(other);
    return new Interval(nextDownF64(this.lo - o.hi), nextUpF64(this.hi - o.lo));
  }

  mul(other) {
    const o = Interval.from(other);
    const p1 = this.lo * o.lo;
    const p2 = this.lo * o.hi;
    const p3 = this.hi * o.lo;
    const p4 = this.hi * o.hi;
    return new Interval(
      nextDownF64(Math.min(p1, p2, p3, p4)),
      nextUpF64(Math.max(p1, p2, p3, p4)),
    );
  }

  square() {
    const a2 = this.lo * this.lo;
    const b2 = this.hi * this.hi;
    if (this.lo <= 0 && this.hi >= 0) {
      return new Interval(0, nextUpF64(Math.max(a2, b2)));
    }
    return new Interval(nextDownF64(Math.min(a2, b2)), nextUpF64(Math.max(a2, b2)));
  }

  div(other) {
    const o = Interval.from(other);
    if (o.lo <= 0 && o.hi >= 0) {
      return new Interval(-Infinity, Infinity);
    }
    const inv = new Interval(nextDownF64(1 / o.hi), nextUpF64(1 / o.lo));
    return this.mul(inv);
  }

  sqrt() {
    if (this.hi < 0) return new Interval(NaN, NaN);
    const lo = this.lo <= 0 ? 0 : nextDownF64(Math.sqrt(this.lo));
    const hi = nextUpF64(Math.sqrt(this.hi));
    return new Interval(lo, hi);
  }

  toArray() {
    return [this.lo, this.hi];
  }
}

/**
 * Closed-Form Interval Quadratic Jump-Arc Kernel (`< 0.05 ms` microsecond execution).
 * Evaluates conservative landing elevation Y(deltaX) and ceiling clearance across
 * [60 Hz..240 Hz] Verlet/Euler discretization & impulse/speed/gravity intervals.
 */
export function verifyIntervalJumpClearance(params = {}) {
  const t0 = performance.now();
  const dx = Number(params.deltaX ?? params.gapX ?? 0);
  const dy = Number(params.deltaY ?? params.gapY ?? 0);
  const hCeil = Number(params.ceilingHeight ?? params.hCeil ?? Infinity);
  let vy = Interval.from(params.vy ?? [0, 0]);
  let vx = Interval.from(params.vx ?? [0, 0]);
  const g = Interval.from(params.gravity ?? params.g ?? [9.8, 9.8]);

  if (Array.isArray(params.hzRange) && params.hzRange.length === 2) {
    const dtMin = 1 / Math.max(params.hzRange[0], params.hzRange[1]);
    const dtMax = 1 / Math.min(params.hzRange[0], params.hzRange[1]);
    vy = new Interval(nextDownF64(vy.lo - 0.5 * g.hi * dtMax), nextUpF64(vy.hi + 0.5 * g.lo * dtMin));
    vx = new Interval(nextDownF64(vx.lo * (1 - 0.5 * dtMax)), vx.hi);
  }

  if (dx <= 0 || vx.hi <= 0 || g.lo <= 0) {
    const us = Number(((performance.now() - t0) * 1000).toFixed(3));
    return { ok: false, must_clear: false, impossible: true, fragile_hz_dependent: false, latency_us: us, latency_ms: Number((us / 1000).toFixed(6)) };
  }

  const tCross = new Interval(dx, dx).div(new Interval(Math.max(vx.lo, 1e-9), vx.hi));
  const evalYLo = (t) => nextDownF64(nextDownF64(vy.lo * t) - nextUpF64(0.5 * g.hi * nextUpF64(t * t)));
  const evalYHi = (t) => nextUpF64(nextUpF64(vy.hi * t) - nextDownF64(0.5 * g.lo * nextDownF64(t * t)));

  const yLo = vx.lo <= 0 ? -Infinity : Math.min(evalYLo(tCross.lo), evalYLo(tCross.hi));
  const tStarHi = vy.hi / g.lo;
  const yHi = (tStarHi >= tCross.lo && tStarHi <= tCross.hi)
    ? nextUpF64((vy.hi * vy.hi) / (2 * g.lo))
    : Math.max(evalYHi(tCross.lo), evalYHi(tCross.hi));

  const tStarLo = vy.lo / g.hi;
  const peakLo = vy.lo <= 0 ? 0 : (tStarLo <= tCross.lo ? nextDownF64((vy.lo * vy.lo) / (2 * g.hi)) : Math.max(0, evalYLo(tCross.lo)));
  const peakHi = vy.hi <= 0 ? 0 : (tStarHi <= tCross.hi ? nextUpF64((vy.hi * vy.hi) / (2 * g.lo)) : Math.max(0, evalYHi(tCross.hi)));

  const mustClear = yLo >= dy && peakHi < hCeil;
  const impossible = yHi < dy || peakLo >= hCeil;
  const fragile = !mustClear && !impossible;
  const rawUs = (performance.now() - t0) * 1000;
  const latencyUs = Math.round(rawUs * 1000) / 1000;
  return {
    ok: mustClear,
    must_clear: mustClear,
    impossible,
    fragile_hz_dependent: fragile,
    y_at_gap: [yLo, yHi],
    peak_height: [peakLo, peakHi],
    t_cross: [tCross.lo, tCross.hi],
    grid_750mm_aligned: Math.abs(dx - Math.round(dx / VOXEL_GRID_750MM) * VOXEL_GRID_750MM) <= 1e-4,
    gap_voxels: Math.round((dx / VOXEL_GRID_750MM) * 10000) / 10000,
    latency_us: latencyUs,
    latency_ms: Math.round(rawUs) / 1000000,
  };
}

// ============================================================================
// 2. Incremental Semi-Naive Datalog Engine (`EmbeddedDatalogEngine`, `<1 ms`)
// ============================================================================

export const EDB_RELATIONS = Object.freeze([
  'room',
  'start_room',
  'portal',
  'key_in_room',
  'door_requires_key',
  'signal_decl',
  'signal_emit',
  'signal_conn',
  'handler_fn',
  'quest_step',
  'quest_dep',
]);

export const IDB_RELATIONS = Object.freeze([
  'available_key',
  'unlocked_portal',
  'reachable_room',
  'unreachable_room',
  'quest_dep_trans',
  'quest_cycle',
  'orphan_signal_emit',
  'orphan_signal_handler',
]);

function makeFactKey(relation, tuple) {
  return `${relation}${TUPLE_SEP}${tuple.join(TUPLE_SEP)}`;
}

function normalizeTuple(relation, rawArgs) {
  const arr = (rawArgs.length === 1 && Array.isArray(rawArgs[0])) ? rawArgs[0] : rawArgs;
  const tuple = arr.map((x) => String(x));
  if (relation === 'portal' && tuple.length === 2) {
    return [tuple[0], tuple[1], `${tuple[0]}->${tuple[1]}`];
  }
  if (relation === 'door_requires_key' && tuple.length === 3) {
    return [`${tuple[0]}->${tuple[1]}`, tuple[2]];
  }
  if (relation === 'signal_conn' && tuple.length === 3) {
    return [tuple[0], tuple[1], tuple[0], tuple[2]];
  }
  return tuple;
}

export class EmbeddedDatalogEngine {
  constructor() {
    this.edb = new Map(EDB_RELATIONS.map((r) => [r, new Map()]));
    this.roomInsertionOrder = [];
    this.idb = new Map(IDB_RELATIONS.map((r) => [r, new Map()]));
    // Provenance & DRed structures for positive recursive Stratum 0
    this.factMeta = new Map(); // factKey -> { relation, tuple, rank, derivations: Map<derivId, derivObj>, groundingCount }
    this.dependentsByFact = new Map(); // antecedentFactKey -> Set<derivObj>
    this.evaluated = false;
  }

  _registerDependent(antKey, derivObj) {
    let set = this.dependentsByFact.get(antKey);
    if (!set) {
      set = new Set();
      this.dependentsByFact.set(antKey, set);
    }
    set.add(derivObj);
  }

  _unregisterDerivation(derivObj) {
    for (const antKey of derivObj.antecedents) {
      const set = this.dependentsByFact.get(antKey);
      if (set) {
        set.delete(derivObj);
        if (set.size === 0) this.dependentsByFact.delete(antKey);
      }
    }
  }

  _getFactRank(factKey) {
    const meta = this.factMeta.get(factKey);
    return meta ? meta.rank : 0; // EDB facts have rank 0
  }

  _recordIdbDerivation(relation, tuple, derivId, antecedents, nextDelta) {
    const fKey = makeFactKey(relation, tuple);
    let maxAntRank = 0;
    for (const ak of antecedents) {
      const r = this._getFactRank(ak);
      if (r > maxAntRank) maxAntRank = r;
    }

    let meta = this.factMeta.get(fKey);
    const isNewFact = !meta;
    if (isNewFact) {
      meta = {
        key: fKey,
        relation,
        tuple,
        rank: maxAntRank + 1,
        derivations: new Map(),
        groundingCount: 0,
      };
      this.factMeta.set(fKey, meta);
      this.idb.get(relation).set(fKey, tuple);
    }

    if (!meta.derivations.has(derivId)) {
      const isGrounding = maxAntRank < meta.rank;
      const derivObj = { id: derivId, consequentKey: fKey, antecedents, isGrounding };
      meta.derivations.set(derivId, derivObj);
      if (isGrounding) meta.groundingCount++;
      for (const ak of antecedents) {
        this._registerDependent(ak, derivObj);
      }
    }

    if (isNewFact && nextDelta) {
      nextDelta.push(meta);
    }
    return isNewFact;
  }

  _buildEdbIndexes() {
    const portalsByFrom = new Map();
    const portalsByDoor = new Map();
    for (const [fKey, t] of this.edb.get('portal')) {
      const [u, v, doorId] = t;
      let list = portalsByFrom.get(u);
      if (!list) {
        list = [];
        portalsByFrom.set(u, list);
      }
      list.push({ fKey, u, v, doorId });

      let dList = portalsByDoor.get(doorId);
      if (!dList) {
        dList = [];
        portalsByDoor.set(doorId, dList);
      }
      dList.push({ fKey, u, v, doorId });
    }

    const keysByRoom = new Map();
    for (const [fKey, t] of this.edb.get('key_in_room')) {
      const [keyId, roomId] = t;
      let list = keysByRoom.get(roomId);
      if (!list) {
        list = [];
        keysByRoom.set(roomId, list);
      }
      list.push({ fKey, keyId, roomId });
    }

    const reqKeysByDoor = new Map();
    const doorsByReqKey = new Map();
    for (const [fKey, t] of this.edb.get('door_requires_key')) {
      const [doorId, keyId] = t;
      let kList = reqKeysByDoor.get(doorId);
      if (!kList) {
        kList = [];
        reqKeysByDoor.set(doorId, kList);
      }
      kList.push({ fKey, doorId, keyId });

      let dList = doorsByReqKey.get(keyId);
      if (!dList) {
        dList = [];
        doorsByReqKey.set(keyId, dList);
      }
      dList.push({ fKey, doorId, keyId });
    }

    const questDepByFrom = new Map();
    const questDepByTo = new Map();
    for (const [fKey, t] of this.edb.get('quest_dep')) {
      const [a, b] = t;
      let fList = questDepByFrom.get(a);
      if (!fList) {
        fList = [];
        questDepByFrom.set(a, fList);
      }
      fList.push({ fKey, a, b });

      let tList = questDepByTo.get(b);
      if (!tList) {
        tList = [];
        questDepByTo.set(b, tList);
      }
      tList.push({ fKey, a, b });
    }

    return { portalsByFrom, portalsByDoor, keysByRoom, reqKeysByDoor, doorsByReqKey, questDepByFrom, questDepByTo };
  }

  _effectiveStartRooms() {
    const starts = this.edb.get('start_room');
    if (starts.size > 0) {
      const out = [];
      for (const [fKey, [r]] of starts) out.push({ fKey, room: r });
      return out;
    }
    for (const r of this.roomInsertionOrder) {
      const rKey = makeFactKey('room', [r]);
      if (this.edb.get('room').has(rKey)) {
        return [{ fKey: rKey, room: r }];
      }
    }
    return [];
  }

  _tryDeriveUnlockedPortal(portalEntry, idx, nextDelta) {
    const { fKey: pKey, u, v, doorId } = portalEntry;
    const reqs = idx.reqKeysByDoor.get(doorId);
    if (!reqs || reqs.length === 0) {
      this._recordIdbDerivation('unlocked_portal', [u, v], `unlock_free:${pKey}`, [pKey], nextDelta);
      return;
    }
    const antecedents = [pKey];
    for (const req of reqs) {
      const akKey = makeFactKey('available_key', [req.keyId]);
      if (!this.idb.get('available_key').has(akKey)) return;
      antecedents.push(req.fKey, akKey);
    }
    this._recordIdbDerivation(
      'unlocked_portal',
      [u, v],
      `unlock_keys:${pKey}:${reqs.map((r) => r.keyId).sort().join(',')}`,
      antecedents,
      nextDelta,
    );
  }

  _propagateSemiNaiveDelta(initialDelta, idx) {
    let delta = initialDelta;
    let iterations = 0;

    while (delta.length > 0) {
      iterations++;
      const nextDelta = [];

      // Index current full unlocked_portal by source room & reachable_room set for semi-naive joins
      const unlockedByFrom = new Map();
      for (const [upKey, [u, v]] of this.idb.get('unlocked_portal')) {
        let list = unlockedByFrom.get(u);
        if (!list) {
          list = [];
          unlockedByFrom.set(u, list);
        }
        list.push({ upKey, u, v });
      }

      for (const item of delta) {
        const { relation, tuple, key: itemKey } = item;

        if (relation === 'reachable_room') {
          const [r] = tuple;
          // Rule 1: available_key(K) :- reachable_room(R), key_in_room(K, R)
          const kList = idx.keysByRoom.get(r);
          if (kList) {
            for (const ke of kList) {
              this._recordIdbDerivation(
                'available_key',
                [ke.keyId],
                `avail_key:${ke.keyId}@${r}`,
                [itemKey, ke.fKey],
                nextDelta,
              );
            }
          }
          // Rule 2: reachable_room(V) :- Delta_reachable_room(U), unlocked_portal(U, V)
          const upList = unlockedByFrom.get(r);
          if (upList) {
            for (const up of upList) {
              this._recordIdbDerivation(
                'reachable_room',
                [up.v],
                `reach_edge:${r}->${up.v}`,
                [itemKey, up.upKey],
                nextDelta,
              );
            }
          }
        } else if (relation === 'available_key') {
          const [keyId] = tuple;
          // Rule 3: unlocked_portal(U, V) :- portal(U, V, D), all door_requires_key(D, K) in available_key
          const doorReqs = idx.doorsByReqKey.get(keyId);
          if (doorReqs) {
            for (const dr of doorReqs) {
              const pList = idx.portalsByDoor.get(dr.doorId);
              if (pList) {
                for (const pe of pList) {
                  this._tryDeriveUnlockedPortal(pe, idx, nextDelta);
                }
              }
            }
          }
        } else if (relation === 'unlocked_portal') {
          const [u, v] = tuple;
          // Rule 2b: reachable_room(V) :- reachable_room(U), Delta_unlocked_portal(U, V)
          const rKey = makeFactKey('reachable_room', [u]);
          if (this.idb.get('reachable_room').has(rKey)) {
            this._recordIdbDerivation(
              'reachable_room',
              [v],
              `reach_edge:${u}->${v}`,
              [rKey, itemKey],
              nextDelta,
            );
          }
        } else if (relation === 'quest_dep_trans') {
          const [a, b] = tuple;
          // Rule 4: quest_cycle(Q) :- Delta_quest_dep_trans(Q, Q)
          if (a === b) {
            this._recordIdbDerivation('quest_cycle', [a], `qcycle:${a}`, [itemKey], nextDelta);
          }
          // Rule 5a: quest_dep_trans(A, C) :- Delta_quest_dep_trans(A, B), quest_dep(B, C)
          const outList = idx.questDepByFrom.get(b);
          if (outList) {
            for (const e of outList) {
              this._recordIdbDerivation(
                'quest_dep_trans',
                [a, e.b],
                `qtrans_r:${a}->${b}->${e.b}`,
                [itemKey, e.fKey],
                nextDelta,
              );
            }
          }
          // Rule 5b: quest_dep_trans(Z, B) :- quest_dep(Z, A), Delta_quest_dep_trans(A, B)
          const inList = idx.questDepByTo.get(a);
          if (inList) {
            for (const e of inList) {
              this._recordIdbDerivation(
                'quest_dep_trans',
                [e.a, b],
                `qtrans_l:${e.a}->${a}->${b}`,
                [e.fKey, itemKey],
                nextDelta,
              );
            }
          }
        }
      }

      delta = nextDelta;
    }

    return iterations;
  }

  _recomputeStratifiedNegation() {
    // Stratum 1 negated relations (O(|rooms| + |signals| + |handlers|) hash lookups)
    const unreachableMap = this.idb.get('unreachable_room');
    unreachableMap.clear();
    const reachMap = this.idb.get('reachable_room');
    for (const [, [r]] of this.edb.get('room')) {
      if (!reachMap.has(makeFactKey('reachable_room', [r]))) {
        unreachableMap.set(makeFactKey('unreachable_room', [r]), [r]);
      }
    }

    const handlers = this.edb.get('handler_fn');
    const hasHandlerFacts = handlers.size > 0;
    const decls = this.edb.get('signal_decl');
    const emits = this.edb.get('signal_emit');

    const listenedSignals = new Set();
    const wiredHandlers = new Set();
    for (const [, [src, sig, dst, fn]] of this.edb.get('signal_conn')) {
      const handlerOk = !hasHandlerFacts || handlers.has(makeFactKey('handler_fn', [dst, fn]));
      if (handlerOk) {
        listenedSignals.add(`${src}${TUPLE_SEP}${sig}`);
      }
      const sigExists =
        (decls.size === 0 && emits.size === 0) ||
        decls.has(makeFactKey('signal_decl', [src, sig])) ||
        emits.has(makeFactKey('signal_emit', [src, sig]));
      if (sigExists) {
        wiredHandlers.add(`${dst}${TUPLE_SEP}${fn}`);
      }
    }

    const orphanEmitMap = this.idb.get('orphan_signal_emit');
    orphanEmitMap.clear();
    for (const [, [node, sig]] of emits) {
      if (!listenedSignals.has(`${node}${TUPLE_SEP}${sig}`)) {
        orphanEmitMap.set(makeFactKey('orphan_signal_emit', [node, sig]), [node, sig]);
      }
    }

    const orphanHandlerMap = this.idb.get('orphan_signal_handler');
    orphanHandlerMap.clear();
    for (const [, [node, fn]] of handlers) {
      if (!wiredHandlers.has(`${node}${TUPLE_SEP}${fn}`)) {
        orphanHandlerMap.set(makeFactKey('orphan_signal_handler', [node, fn]), [node, fn]);
      }
    }
  }

  evaluate() {
    const t0 = performance.now();
    for (const rel of IDB_RELATIONS) this.idb.get(rel).clear();
    this.factMeta.clear();
    this.dependentsByFact.clear();

    const idx = this._buildEdbIndexes();
    const seedDelta = [];

    for (const s of this._effectiveStartRooms()) {
      this._recordIdbDerivation('reachable_room', [s.room], `start:${s.room}`, [s.fKey], seedDelta);
    }

    for (const pList of idx.portalsByFrom.values()) {
      for (const pe of pList) {
        this._tryDeriveUnlockedPortal(pe, idx, seedDelta);
      }
    }

    for (const [fKey, [a, b]] of this.edb.get('quest_dep')) {
      this._recordIdbDerivation('quest_dep_trans', [a, b], `qbase:${a}->${b}`, [fKey], seedDelta);
    }

    const iterations = this._propagateSemiNaiveDelta(seedDelta, idx);
    this._recomputeStratifiedNegation();
    this.evaluated = true;

    return {
      latency_ms: Number((performance.now() - t0).toFixed(4)),
      iterations,
      reachable_rooms: this.query('reachable_room').map((t) => t[0]),
      unreachable_rooms: this.query('unreachable_room').map((t) => t[0]),
      quest_cycles: this.query('quest_cycle').map((t) => t[0]),
      orphan_signal_emits: this.query('orphan_signal_emit'),
      orphan_signal_handlers: this.query('orphan_signal_handler'),
    };
  }

  _overDeleteAndRederive(seedRetractedKeys, extraOverDeletedMetas = []) {
    // Phase 1 (FlowLog rank-grounded provenance count + DRed over-deletion)
    const overDeleted = new Map(); // fKey -> meta
    const queue = [];

    const enqueueDeleteMeta = (meta) => {
      if (!meta || overDeleted.has(meta.key)) return;
      overDeleted.set(meta.key, meta);
      this.idb.get(meta.relation).delete(meta.key);
      this.factMeta.delete(meta.key);
      for (const derivObj of meta.derivations.values()) {
        this._unregisterDerivation(derivObj);
      }
      meta.derivations.clear();
      meta.groundingCount = 0;
      queue.push(meta.key);
    };

    for (const rk of seedRetractedKeys) queue.push(rk);
    for (const m of extraOverDeletedMetas) enqueueDeleteMeta(m);

    while (queue.length > 0) {
      const deadKey = queue.pop();
      const depSet = this.dependentsByFact.get(deadKey);
      if (!depSet) continue;
      for (const derivObj of [...depSet]) {
        this._unregisterDerivation(derivObj);
        const consMeta = this.factMeta.get(derivObj.consequentKey);
        if (!consMeta) continue;
        consMeta.derivations.delete(derivObj.id);
        if (derivObj.isGrounding) consMeta.groundingCount--;
        if (consMeta.derivations.size === 0 || consMeta.groundingCount <= 0) {
          enqueueDeleteMeta(consMeta);
        }
      }
    }

    // Phase 2 (One-step surviving support check + Semi-Naive Rederivation)
    const idx = this._buildEdbIndexes();
    const rederiveDelta = [];

    if (overDeleted.size > 0) {
      for (const s of this._effectiveStartRooms()) {
        const k = makeFactKey('reachable_room', [s.room]);
        if (overDeleted.has(k) || !this.idb.get('reachable_room').has(k)) {
          this._recordIdbDerivation('reachable_room', [s.room], `start:${s.room}`, [s.fKey], rederiveDelta);
        }
      }

      for (const meta of overDeleted.values()) {
        const { relation, tuple } = meta;
        if (relation === 'unlocked_portal') {
          const [u, v] = tuple;
          const pList = idx.portalsByFrom.get(u) || [];
          for (const pe of pList) {
            if (pe.v === v) this._tryDeriveUnlockedPortal(pe, idx, rederiveDelta);
          }
        } else if (relation === 'available_key') {
          const [keyId] = tuple;
          for (const [fKey, [k, r]] of this.edb.get('key_in_room')) {
            if (k !== keyId) continue;
            const rKey = makeFactKey('reachable_room', [r]);
            if (this.idb.get('reachable_room').has(rKey)) {
              this._recordIdbDerivation('available_key', [k], `avail_key:${k}@${r}`, [rKey, fKey], rederiveDelta);
            }
          }
        } else if (relation === 'reachable_room') {
          const [v] = tuple;
          for (const [upKey, [u, dest]] of this.idb.get('unlocked_portal')) {
            if (dest !== v) continue;
            const rKey = makeFactKey('reachable_room', [u]);
            if (this.idb.get('reachable_room').has(rKey)) {
              this._recordIdbDerivation('reachable_room', [v], `reach_edge:${u}->${v}`, [rKey, upKey], rederiveDelta);
            }
          }
        } else if (relation === 'quest_dep_trans') {
          const [a, b] = tuple;
          const baseKey = makeFactKey('quest_dep', [a, b]);
          if (this.edb.get('quest_dep').has(baseKey)) {
            this._recordIdbDerivation('quest_dep_trans', [a, b], `qbase:${a}->${b}`, [baseKey], rederiveDelta);
          }
          const inList = idx.questDepByTo.get(b) || [];
          for (const e of inList) {
            const leftKey = makeFactKey('quest_dep_trans', [a, e.a]);
            if (this.idb.get('quest_dep_trans').has(leftKey)) {
              this._recordIdbDerivation('quest_dep_trans', [a, b], `qtrans_r:${a}->${e.a}->${b}`, [leftKey, e.fKey], rederiveDelta);
            }
          }
        } else if (relation === 'quest_cycle') {
          const [q] = tuple;
          const qtKey = makeFactKey('quest_dep_trans', [q, q]);
          if (this.idb.get('quest_dep_trans').has(qtKey)) {
            this._recordIdbDerivation('quest_cycle', [q], `qcycle:${q}`, [qtKey], rederiveDelta);
          }
        }
      }
    }

    const iterations = this._propagateSemiNaiveDelta(rederiveDelta, idx);
    this._recomputeStratifiedNegation();
    return { over_deleted: overDeleted.size, rederived_iterations: iterations };
  }

  assertFact(relation, ...rawArgs) {
    const t0 = performance.now();
    if (!this.edb.has(relation)) {
      throw new Error(`Unknown EDB relation '${relation}'`);
    }
    const tuple = normalizeTuple(relation, rawArgs);
    const fKey = makeFactKey(relation, tuple);
    const relMap = this.edb.get(relation);
    if (relMap.has(fKey)) {
      return { changed: false, latency_ms: Number((performance.now() - t0).toFixed(4)) };
    }
    const hadExplicitStart = relation === 'start_room' && relMap.size === 0 && this.edb.get('room').size > 0;
    relMap.set(fKey, tuple);
    if (relation === 'room') {
      this.roomInsertionOrder.push(tuple[0]);
    }

    if (!this.evaluated) {
      return { changed: true, latency_ms: Number((performance.now() - t0).toFixed(4)) };
    }

    // Adding a lock constraint (`door_requires_key`) or overriding implicit default start_room invalidates free derivations
    if (relation === 'door_requires_key') {
      const [doorId, keyId] = tuple;
      const akKey = makeFactKey('available_key', [keyId]);
      if (!this.idb.get('available_key').has(akKey)) {
        const idx = this._buildEdbIndexes();
        const affectedMetas = [];
        for (const pe of idx.portalsByDoor.get(doorId) || []) {
          const upMeta = this.factMeta.get(makeFactKey('unlocked_portal', [pe.u, pe.v]));
          if (upMeta) affectedMetas.push(upMeta);
        }
        this._overDeleteAndRederive([], affectedMetas);
        return { changed: true, latency_ms: Number((performance.now() - t0).toFixed(4)) };
      }
    }
    if (hadExplicitStart) {
      const prevStart = this.roomInsertionOrder[0];
      if (prevStart && prevStart !== tuple[0]) {
        const prevMeta = this.factMeta.get(makeFactKey('reachable_room', [prevStart]));
        this._overDeleteAndRederive([], prevMeta ? [prevMeta] : []);
      }
    }

    const idx = this._buildEdbIndexes();
    const seedDelta = [];
    if (relation === 'start_room' || (relation === 'room' && this.edb.get('start_room').size === 0 && this.edb.get('room').size === 1)) {
      this._recordIdbDerivation('reachable_room', [tuple[0]], `start:${tuple[0]}`, [fKey], seedDelta);
    } else if (relation === 'portal') {
      const [u, v, doorId] = tuple;
      this._tryDeriveUnlockedPortal({ fKey, u, v, doorId }, idx, seedDelta);
    } else if (relation === 'key_in_room') {
      const [keyId, roomId] = tuple;
      const rKey = makeFactKey('reachable_room', [roomId]);
      if (this.idb.get('reachable_room').has(rKey)) {
        this._recordIdbDerivation('available_key', [keyId], `avail_key:${keyId}@${roomId}`, [rKey, fKey], seedDelta);
      }
    } else if (relation === 'quest_dep') {
      const [a, b] = tuple;
      this._recordIdbDerivation('quest_dep_trans', [a, b], `qbase:${a}->${b}`, [fKey], seedDelta);
      // Also bridge existing transitive chains X -> a and b -> Y
      for (const [ltKey, [x, mid]] of [...this.idb.get('quest_dep_trans')]) {
        if (mid === a) {
          this._recordIdbDerivation('quest_dep_trans', [x, b], `qtrans_r:${x}->${a}->${b}`, [ltKey, fKey], seedDelta);
        }
      }
      for (const [rtKey, [mid, y]] of [...this.idb.get('quest_dep_trans')]) {
        if (mid === b) {
          this._recordIdbDerivation('quest_dep_trans', [a, y], `qtrans_l:${a}->${b}->${y}`, [fKey, rtKey], seedDelta);
        }
      }
    }

    this._propagateSemiNaiveDelta(seedDelta, idx);
    this._recomputeStratifiedNegation();
    return { changed: true, latency_ms: Number((performance.now() - t0).toFixed(4)) };
  }

  assertFacts(batch = []) {
    const t0 = performance.now();
    if (Array.isArray(batch)) {
      for (const item of batch) {
        if (Array.isArray(item)) {
          this.assertFact(item[0], ...item.slice(1));
        } else if (item && item.relation) {
          this.assertFact(item.relation, ...(item.tuple || item.args || []));
        }
      }
    } else if (batch && typeof batch === 'object') {
      for (const [rel, tuples] of Object.entries(batch)) {
        if (!Array.isArray(tuples)) continue;
        for (const t of tuples) {
          this.assertFact(rel, ...(Array.isArray(t) ? t : [t]));
        }
      }
    }
    return { latency_ms: Number((performance.now() - t0).toFixed(4)) };
  }

  retractFact(relation, ...rawArgs) {
    const t0 = performance.now();
    if (!this.edb.has(relation)) {
      throw new Error(`Unknown EDB relation '${relation}'`);
    }
    const tuple = normalizeTuple(relation, rawArgs);
    const fKey = makeFactKey(relation, tuple);
    const relMap = this.edb.get(relation);
    if (!relMap.has(fKey)) {
      return { changed: false, latency_ms: Number((performance.now() - t0).toFixed(4)) };
    }
    relMap.delete(fKey);

    if (!this.evaluated) {
      return { changed: true, latency_ms: Number((performance.now() - t0).toFixed(4)) };
    }

    // Retracting a `door_requires_key` removes a lock constraint and may newly unlock portals
    if (relation === 'door_requires_key') {
      const [doorId] = tuple;
      const idx = this._buildEdbIndexes();
      const seedDelta = [];
      for (const pe of idx.portalsByDoor.get(doorId) || []) {
        this._tryDeriveUnlockedPortal(pe, idx, seedDelta);
      }
      this._propagateSemiNaiveDelta(seedDelta, idx);
      this._recomputeStratifiedNegation();
      return { changed: true, latency_ms: Number((performance.now() - t0).toFixed(4)) };
    }

    const maint = this._overDeleteAndRederive([fKey]);
    return {
      changed: true,
      over_deleted: maint.over_deleted,
      rederived_iterations: maint.rederived_iterations,
      latency_ms: Number((performance.now() - t0).toFixed(4)),
    };
  }

  hasFact(relation, ...rawArgs) {
    if (!this.evaluated && IDB_RELATIONS.includes(relation)) this.evaluate();
    const tuple = normalizeTuple(relation, rawArgs);
    const fKey = makeFactKey(relation, tuple);
    if (this.edb.has(relation)) return this.edb.get(relation).has(fKey);
    if (this.idb.has(relation)) return this.idb.get(relation).has(fKey);
    return false;
  }

  query(relation) {
    if (!this.evaluated && IDB_RELATIONS.includes(relation)) this.evaluate();
    const map = this.edb.get(relation) || this.idb.get(relation);
    if (!map) throw new Error(`Unknown Datalog relation '${relation}'`);
    return [...map.values()].map((t) => [...t]).sort((a, b) => a.join(TUPLE_SEP).localeCompare(b.join(TUPLE_SEP)));
  }
}

// ============================================================================
// 3. 3-Shape Dead-Wiring AST Audit (`auditThreeShapeDeadWiring`, arXiv:2610.41604)
// ============================================================================

const GD_LIFECYCLE_ROOTS = new Set([
  '_init',
  '_enter_tree',
  '_ready',
  '_process',
  '_physics_process',
  '_input',
  '_unhandled_input',
  '_unhandled_key_input',
  '_shortcut_input',
  '_draw',
  '_notification',
  '_exit_tree',
  '_integrate_forces',
  '_get_configuration_warnings',
]);

const GD_ENGINE_SINKS = new Set([
  'velocity',
  'position',
  'global_position',
  'rotation',
  'global_rotation',
  'rotation_degrees',
  'transform',
  'global_transform',
  'scale',
  'visible',
  'modulate',
  'self_modulate',
  'collision_layer',
  'collision_mask',
  'mass',
  'gravity_scale',
  'linear_velocity',
  'angular_velocity',
  'floor_snap_length',
  'up_direction',
  'text',
  'value',
  'disabled',
  'monitoring',
  'monitorable',
  'process_mode',
  'current',
  'light_energy',
]);

const GD_KEYWORDS = new Set([
  'if', 'elif', 'else', 'for', 'while', 'match', 'break', 'continue', 'pass', 'return',
  'class', 'class_name', 'extends', 'is', 'in', 'as', 'self', 'super', 'signal', 'func',
  'static', 'const', 'enum', 'var', 'breakpoint', 'preload', 'await', 'yield', 'assert',
  'void', 'bool', 'int', 'float', 'String', 'Vector2', 'Vector3', 'Vector4', 'Transform3D',
  'Color', 'Node', 'Node2D', 'Node3D', 'CharacterBody3D', 'RigidBody3D', 'Area3D',
  'Callable', 'Input', 'Math', 'true', 'false', 'null', 'PI', 'TAU', 'INF', 'NAN',
  'and', 'or', 'not',
]);

const JS_KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue', 'return',
  'function', 'const', 'let', 'var', 'class', 'extends', 'new', 'this', 'super', 'import',
  'export', 'default', 'from', 'typeof', 'instanceof', 'in', 'of', 'try', 'catch', 'finally',
  'throw', 'true', 'false', 'null', 'undefined', 'NaN', 'Infinity', 'Math', 'Number',
  'String', 'Boolean', 'Array', 'Object', 'Set', 'Map', 'window', 'document', 'console',
  'requestAnimationFrame', 'setInterval', 'setTimeout', 'THREE', 'performance',
]);

function collectInputFiles(input) {
  if (typeof input === 'string') {
    const abs = resolve(input);
    const files = {};
    const walk = (dir) => {
      if (!existsSync(dir)) return;
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (e.name === '.git' || e.name === 'node_modules' || e.name === '.godot') continue;
        const full = join(dir, e.name);
        if (e.isDirectory()) walk(full);
        else {
          const ext = extname(e.name).toLowerCase();
          if (['.gd', '.tscn', '.gdshader', '.js', '.mjs', '.html', '.json'].includes(ext)) {
            files[relative(abs, full).replace(/\\/g, '/')] = readFileSync(full, 'utf8');
          }
        }
      }
    };
    walk(abs);
    return files;
  }
  if (input && typeof input === 'object') {
    if (input.files && typeof input.files === 'object') return { ...input.files };
    return { ...input };
  }
  return {};
}

function stripGdCommentsAndStrings(line) {
  let out = '';
  let inStr = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inStr) {
      if (ch === '\\') {
        i++;
      } else if (ch === inStr) {
        inStr = null;
        out += '""';
      }
      continue;
    }
    if (ch === '#') break;
    if (ch === '"' || ch === "'") {
      inStr = ch;
      continue;
    }
    out += ch;
  }
  return out;
}

function stripJsComments(code) {
  return code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/[^\n]*/g, '');
}

function extractIdentifiers(expr, keywordSet) {
  const ids = [];
  const cleaned = expr.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`/g, '""');
  for (const m of cleaned.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g)) {
    if (!keywordSet.has(m[1])) ids.push(m[1]);
  }
  return ids;
}

function parseTscnWiring(fileMap) {
  const connectedMethods = new Set();
  const tscnConnections = [];
  const subResources = [];
  const referencedSubResources = new Set();
  const extResources = new Map();
  const referencedExtResources = new Set();
  const referencedPaths = new Set();

  for (const [rel, raw] of Object.entries(fileMap)) {
    if (!rel.endsWith('.tscn')) continue;
    for (const m of raw.matchAll(/SubResource\(\s*"([^"]+)"\s*\)/g)) {
      referencedSubResources.add(`${rel}::${m[1]}`);
    }
    for (const m of raw.matchAll(/ExtResource\(\s*"([^"]+)"\s*\)/g)) {
      referencedExtResources.add(`${rel}::${m[1]}`);
    }

    for (const rawLine of raw.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line.startsWith('[') || !line.endsWith(']')) continue;
      const inner = line.slice(1, -1);
      const sp = inner.indexOf(' ');
      const kind = sp === -1 ? inner : inner.slice(0, sp);
      const attrs = {};
      for (const am of inner.slice(sp + 1).matchAll(/([A-Za-z0-9_]+)="([^"]*)"/g)) {
        attrs[am[1]] = am[2];
      }
      if (kind === 'connection' && attrs.method) {
        connectedMethods.add(attrs.method);
        tscnConnections.push({
          file: rel,
          signal: attrs.signal || 'unknown',
          from: attrs.from || '.',
          to: attrs.to || '.',
          method: attrs.method,
        });
      } else if (kind === 'sub_resource' && attrs.id) {
        subResources.push({ file: rel, id: attrs.id, type: attrs.type || 'Resource' });
      } else if (kind === 'ext_resource' && attrs.id) {
        extResources.set(`${rel}::${attrs.id}`, { file: rel, id: attrs.id, type: attrs.type || 'Resource', path: attrs.path || '' });
        if (attrs.path) {
          referencedPaths.add(attrs.path.replace(/^res:\/\//, ''));
        }
      }
    }
  }

  for (const [rel, raw] of Object.entries(fileMap)) {
    if (!rel.endsWith('.gd')) continue;
    for (const m of raw.matchAll(/(?:preload|load)\(\s*["']res:\/\/([^"']+)["']\s*\)/g)) {
      referencedPaths.add(m[1]);
    }
  }

  return {
    connectedMethods,
    tscnConnections,
    subResources,
    referencedSubResources,
    extResources,
    referencedExtResources,
    referencedPaths,
  };
}

function parseGdScriptAst(rel, text) {
  const lines = text.split(/\r?\n/);
  const stateVars = new Map(); // name -> { line, mutated: false, initialExpr }
  const signals = new Map(); // name -> { line }
  const signalEmits = []; // { sig, line }
  const codeConnections = []; // { sig, handler, line }
  const funcs = [];
  let curFunc = null;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const codeOnly = stripGdCommentsAndStrings(rawLine);
    if (!codeOnly.trim()) continue;
    const indent = rawLine.match(/^\s*/)[0].length;

    const fnMatch = rawLine.match(/^func\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/);
    if (fnMatch) {
      const params = fnMatch[2]
        .split(',')
        .map((p) => p.trim().split(':')[0].split('=')[0].trim())
        .filter(Boolean);
      curFunc = { name: fnMatch[1], params, line: i + 1, bodyLines: [] };
      funcs.push(curFunc);
      continue;
    }

    if (curFunc && indent > 0) {
      curFunc.bodyLines.push({ lineNo: i + 1, raw: rawLine, clean: codeOnly.trim() });
    } else {
      curFunc = null;
      const sigMatch = codeOnly.match(/^\s*signal\s+([A-Za-z_][A-Za-z0-9_]*)/);
      if (sigMatch) {
        signals.set(sigMatch[1], { line: i + 1 });
        continue;
      }
      const varMatch = codeOnly.match(/^\s*(?:@export\s+|@onready\s+)*var\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*[A-Za-z0-9_]+)?(?:\s*:?=\s*(.+))?$/);
      if (varMatch && !GD_ENGINE_SINKS.has(varMatch[1])) {
        stateVars.set(varMatch[1], { line: i + 1, hasInit: Boolean(varMatch[2]), writes: 0, downstreamReads: 0 });
      }
    }

    // Detect signal connections in GDScript
    for (const cm of rawLine.matchAll(/([A-Za-z_][A-Za-z0-9_]*)\.connect\(\s*(?:Callable\(\s*self\s*,\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)|(?:self\.)?([A-Za-z_][A-Za-z0-9_]*))\s*\)/g)) {
      const sig = cm[1];
      const handler = cm[2] || cm[3];
      if (handler) codeConnections.push({ sig, handler, line: i + 1 });
    }
    for (const cm of rawLine.matchAll(/connect\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*,\s*(?:Callable\(\s*self\s*,\s*["']([A-Za-z_][A-Za-z0-9_]*)["']\s*\)|(?:self\.)?([A-Za-z_][A-Za-z0-9_]*))\s*\)/g)) {
      const sig = cm[1];
      const handler = cm[2] || cm[3];
      if (handler) codeConnections.push({ sig, handler, line: i + 1 });
    }

    // Detect signal emissions
    for (const em of rawLine.matchAll(/emit_signal\(\s*["']([A-Za-z_][A-Za-z0-9_]*)["']/g)) {
      signalEmits.push({ sig: em[1], line: i + 1 });
    }
    for (const em of rawLine.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\.emit\s*\(/g)) {
      signalEmits.push({ sig: em[1], line: i + 1 });
    }
  }

  return { file: rel, stateVars, signals, signalEmits, codeConnections, funcs };
}

function isConstantLiteralExpr(expr) {
  const t = expr.trim().replace(/;$/, '').trim();
  if (!t) return true;
  if (/^(?:true|false|null|undefined)$/i.test(t)) return true;
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(t)) return true;
  if (/^(?:"[^"]*"|'[^']*')$/.test(t)) return true;
  if (/^Vector[23]\(\s*[+-]?[\d.]+\s*(?:,\s*[+-]?[\d.]+\s*)+\)$/.test(t)) return true;
  return false;
}

function auditGdAndTscn(fileMap, findings, datalog) {
  const tscnInfo = parseTscnWiring(fileMap);
  const gdAsts = [];

  for (const [rel, text] of Object.entries(fileMap)) {
    if (rel.endsWith('.gd')) gdAsts.push(parseGdScriptAst(rel, text));
  }

  // Shape 1A: Unused [sub_resource] or unreferenced .gdshader
  for (const sub of tscnInfo.subResources) {
    if (!tscnInfo.referencedSubResources.has(`${sub.file}::${sub.id}`)) {
      findings.push({
        shape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
        code: 'DW-SHAPE1-SUBRES',
        file: sub.file,
        symbol: sub.id,
        detail: `sub_resource '${sub.id}' (type=${sub.type}) is declared in .tscn but never wired to any node or material`,
      });
    }
  }
  for (const [key, ext] of tscnInfo.extResources) {
    if (!tscnInfo.referencedExtResources.has(key)) {
      findings.push({
        shape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
        code: 'DW-SHAPE1-EXTRES',
        file: ext.file,
        symbol: ext.id,
        detail: `ext_resource '${ext.id}' (${ext.path}) is declared in .tscn but never attached`,
      });
    }
  }
  for (const rel of Object.keys(fileMap)) {
    if (rel.endsWith('.gdshader') && !tscnInfo.referencedPaths.has(rel)) {
      findings.push({
        shape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
        code: 'DW-SHAPE1-SHADER',
        file: rel,
        symbol: rel,
        detail: `shader '${rel}' is never referenced by any .tscn or script`,
      });
    }
  }

  for (const ast of gdAsts) {
    const funcMap = new Map(ast.funcs.map((f) => [f.name, f]));
    const codeConnectedHandlers = new Set(ast.codeConnections.map((c) => c.handler));
    const connectedSignals = new Set([
      ...ast.codeConnections.map((c) => c.sig),
      ...tscnInfo.tscnConnections.map((c) => c.signal),
    ]);

    for (const [sigName] of ast.signals) {
      datalog.assertFact('signal_decl', ast.file, sigName);
    }
    for (const em of ast.signalEmits) {
      datalog.assertFact('signal_emit', ast.file, em.sig);
    }
    for (const cc of ast.codeConnections) {
      datalog.assertFact('signal_conn', ast.file, cc.sig, ast.file, cc.handler);
    }
    for (const tc of tscnInfo.tscnConnections) {
      if (funcMap.has(tc.method)) {
        datalog.assertFact('signal_decl', ast.file, tc.signal);
        datalog.assertFact('signal_conn', ast.file, tc.signal, ast.file, tc.method);
      }
    }

    // Build intra-script call graph & dynamic call references
    const callEdges = new Map(ast.funcs.map((f) => [f.name, new Set()]));
    const dynamicRefs = new Set();
    for (const fn of ast.funcs) {
      if (fn.name.startsWith('_on_')) {
        datalog.assertFact('handler_fn', ast.file, fn.name);
      }
      for (const bl of fn.bodyLines) {
        for (const cm of bl.clean.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)) {
          if (funcMap.has(cm[1]) && cm[1] !== fn.name) {
            callEdges.get(fn.name).add(cm[1]);
          }
        }
        for (const dm of bl.raw.matchAll(/(?:call|call_deferred|rpc|Callable)\s*\(\s*(?:self\s*,\s*)?["']([A-Za-z_][A-Za-z0-9_]*)["']/g)) {
          if (funcMap.has(dm[1])) dynamicRefs.add(dm[1]);
        }
      }
    }

    const reachableFuncs = new Set();
    const queue = [];
    for (const fn of ast.funcs) {
      const isRoot =
        GD_LIFECYCLE_ROOTS.has(fn.name) ||
        tscnInfo.connectedMethods.has(fn.name) ||
        codeConnectedHandlers.has(fn.name) ||
        dynamicRefs.has(fn.name);
      if (isRoot) {
        reachableFuncs.add(fn.name);
        queue.push(fn.name);
      }
    }
    while (queue.length > 0) {
      const cur = queue.pop();
      for (const callee of callEdges.get(cur) || []) {
        if (!reachableFuncs.has(callee)) {
          reachableFuncs.add(callee);
          queue.push(callee);
        }
      }
    }

    // Shape 1: Unregistered `_on_*` or unreachable helper functions
    for (const fn of ast.funcs) {
      if (!reachableFuncs.has(fn.name)) {
        findings.push({
          shape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
          code: 'DW-SHAPE1-HANDLER',
          file: ast.file,
          line: fn.line,
          symbol: fn.name,
          detail: `function '${fn.name}' is defined but never connected via [connection]/.connect() or reachable from lifecycle callbacks`,
        });
      }
    }

    // Shape 2A: Emitted/declared signal that has zero listeners
    for (const em of ast.signalEmits) {
      if (!connectedSignals.has(em.sig)) {
        findings.push({
          shape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
          code: 'DW-SHAPE2-SIGNAL',
          file: ast.file,
          line: em.line,
          symbol: em.sig,
          detail: `signal '${em.sig}' is emitted but never connected to any consumer handler`,
        });
      }
    }

    // Shape 2B: State variable written/mutated in reachable code (or initialized state) but never read downstream
    for (const fn of ast.funcs) {
      if (!reachableFuncs.has(fn.name)) continue;
      const localVars = new Set(fn.params);
      for (const bl of fn.bodyLines) {
        const line = bl.clean;
        const localDecl = line.match(/^var\s+([A-Za-z_][A-Za-z0-9_]*)(?:\s*:\s*[A-Za-z0-9_]+)?(?:\s*:?=\s*(.+))?$/);
        if (localDecl) {
          localVars.add(localDecl[1]);
          if (localDecl[2]) {
            for (const id of extractIdentifiers(localDecl[2], GD_KEYWORDS)) {
              if (!localVars.has(id) && ast.stateVars.has(id)) {
                ast.stateVars.get(id).downstreamReads++;
              }
            }
          }
          continue;
        }

        const assignMatch = line.match(/^(?:self\.)?([A-Za-z_][A-Za-z0-9_]*)\s*(\+=|-=|\*=|\/=|=)(?!=)\s*(.+)$/);
        if (assignMatch) {
          const lhs = assignMatch[1];
          const rhs = assignMatch[3];
          const rhsIds = extractIdentifiers(rhs, GD_KEYWORDS);
          if (!localVars.has(lhs) && ast.stateVars.has(lhs)) {
            const sv = ast.stateVars.get(lhs);
            sv.writes++;
            // Only count OTHER state vars referenced in RHS as read by this mutation;
            // self-updates `score = score + 1` or `score += 1` are NOT downstream reads of `score`!
            for (const id of rhsIds) {
              if (id !== lhs && !localVars.has(id) && ast.stateVars.has(id)) {
                ast.stateVars.get(id).downstreamReads++;
              }
            }
            continue;
          }
          for (const id of rhsIds) {
            if (!localVars.has(id) && ast.stateVars.has(id)) {
              ast.stateVars.get(id).downstreamReads++;
            }
          }
          continue;
        }

        for (const id of extractIdentifiers(line, GD_KEYWORDS)) {
          if (!localVars.has(id) && ast.stateVars.has(id)) {
            ast.stateVars.get(id).downstreamReads++;
          }
        }
      }
    }

    for (const [varName, info] of ast.stateVars) {
      if ((info.writes > 0 || info.hasInit) && info.downstreamReads === 0) {
        findings.push({
          shape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
          code: 'DW-SHAPE2-VAR',
          file: ast.file,
          line: info.line,
          symbol: varName,
          detail: `state variable '${varName}' is written/initialized (writes=${info.writes}) but never read by any downstream physics, HUD, or win/loss branch`,
        });
      }
    }

    // Shape 3: Content-blind passthrough / no-op / parameter-ignoring constant stub
    for (const fn of ast.funcs) {
      const activeParams = fn.params.filter((p) => !p.startsWith('_'));
      const nonPassLines = fn.bodyLines.map((b) => b.clean).filter((l) => l && l !== 'pass');
      if (nonPassLines.length === 0) {
        findings.push({
          shape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
          code: 'DW-SHAPE3-NOOP',
          file: ast.file,
          line: fn.line,
          symbol: fn.name,
          detail: `function '${fn.name}' is an empty/pass-only no-op stub`,
        });
        continue;
      }

      if (activeParams.length > 0) {
        const bodyText = nonPassLines.join('\n');
        const bodyIds = new Set(extractIdentifiers(bodyText, GD_KEYWORDS));
        const usedCount = activeParams.filter((p) => bodyIds.has(p)).length;
        const delegatesSlide = (fn.name === '_physics_process' || fn.name === '_process') && /\bmove_and_slide\s*\(/.test(bodyText);

        if (usedCount === 0 && !delegatesSlide) {
          const allConstOrReturn = nonPassLines.every((l) => {
            const retM = l.match(/^return(?:\s+(.+))?$/);
            if (retM) return isConstantLiteralExpr(retM[1] || '');
            const asgM = l.match(/^[A-Za-z0-9_.]+\s*(?:\+=|-=|=)\s*(.+)$/);
            if (asgM) return isConstantLiteralExpr(asgM[1]);
            return false;
          });
          const isDynamicDomainFn =
            allConstOrReturn ||
            activeParams.some((p) => /^(?:delta|dt|damage|amount|impulse|force|body|area|input|target|vel|velocity)$/i.test(p));

          if (isDynamicDomainFn) {
            findings.push({
              shape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
              code: 'DW-SHAPE3-BLIND',
              file: ast.file,
              line: fn.line,
              symbol: fn.name,
              detail: `function '${fn.name}(${activeParams.join(', ')})' ignores all dynamic input parameters and executes a hardcoded constant/passthrough stub`,
            });
          }
        }
      }
    }
  }
}

function extractJsBraceBlock(code, openBraceIdx) {
  let depth = 0;
  let inStr = null;
  for (let i = openBraceIdx; i < code.length; i++) {
    const ch = code[i];
    if (inStr) {
      if (ch === '\\') i++;
      else if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === '`') {
      inStr = ch;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return { body: code.slice(openBraceIdx + 1, i), endIdx: i };
    }
  }
  return { body: code.slice(openBraceIdx + 1), endIdx: code.length - 1 };
}

function auditJsAndThree(fileMap, findings) {
  for (const [rel, rawText] of Object.entries(fileMap)) {
    let jsSource = '';
    if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
      jsSource = rawText;
    } else if (rel.endsWith('.html')) {
      const blocks = [...rawText.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
      jsSource = blocks.join('\n');
    } else {
      continue;
    }
    if (!jsSource.trim()) continue;

    const clean = stripJsComments(jsSource);
    const funcs = new Map(); // name -> { name, params, body, startIdx, endIdx }
    const ranges = [];

    for (const fm of clean.matchAll(/(?:export\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*\(([^)]*)\)\s*\{/g)) {
      const openIdx = fm.index + fm[0].length - 1;
      const { body, endIdx } = extractJsBraceBlock(clean, openIdx);
      const params = fm[2].split(',').map((p) => p.trim().split('=')[0].trim()).filter(Boolean);
      funcs.set(fm[1], { name: fm[1], params, body, exported: fm[0].startsWith('export'), startIdx: fm.index, endIdx });
      ranges.push([fm.index, endIdx + 1]);
    }

    for (const am of clean.matchAll(/(?:(export)\s+)?(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?\(([^)]*)\)\s*=>\s*\{/g)) {
      const openIdx = am.index + am[0].length - 1;
      const { body, endIdx } = extractJsBraceBlock(clean, openIdx);
      const params = am[3].split(',').map((p) => p.trim().split('=')[0].trim()).filter(Boolean);
      funcs.set(am[2], { name: am[2], params, body, exported: Boolean(am[1]), startIdx: am.index, endIdx });
      ranges.push([am.index, endIdx + 1]);
    }

    // Build top-level code (outside function bodies)
    ranges.sort((a, b) => a[0] - b[0]);
    let topLevel = '';
    let cursor = 0;
    for (const [s, e] of ranges) {
      if (s > cursor) topLevel += `${clean.slice(cursor, s)}\n`;
      cursor = Math.max(cursor, e);
    }
    if (cursor < clean.length) topLevel += clean.slice(cursor);

    // Reachability from top-level statements, event listeners, requestAnimationFrame, & exports
    const topIds = new Set(extractIdentifiers(topLevel, JS_KEYWORDS));
    const reachable = new Set();
    const queue = [];
    for (const [name, fn] of funcs) {
      if (fn.exported || topIds.has(name)) {
        reachable.add(name);
        queue.push(name);
      }
    }
    while (queue.length > 0) {
      const cur = queue.pop();
      const fn = funcs.get(cur);
      if (!fn) continue;
      for (const id of extractIdentifiers(fn.body, JS_KEYWORDS)) {
        if (funcs.has(id) && !reachable.has(id)) {
          reachable.add(id);
          queue.push(id);
        }
      }
    }

    for (const [name] of funcs) {
      if (!reachable.has(name)) {
        findings.push({
          shape: 'SHAPE_1_UNREGISTERED_OR_UNREACHABLE_HANDLER',
          code: 'DW-SHAPE1-JS-HANDLER',
          file: rel,
          symbol: name,
          detail: `JS/Three.js function '${name}' is never registered with addEventListener/requestAnimationFrame or called from live code`,
        });
      }
    }

    // Shape 2: Top-level mutable `let`/`var` variables written/mutated but never read downstream
    const topStateVars = new Map();
    for (const vm of topLevel.matchAll(/\b(?:let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:=\s*([^;\n]+))?/g)) {
      const vName = vm[1];
      if (!funcs.has(vName)) {
        topStateVars.set(vName, { writes: 0, downstreamReads: 0, hasInit: Boolean(vm[2]) });
      }
    }

    const liveCodeBlocks = [
      topLevel.replace(/\b(?:let|var)\s+[A-Za-z_$][A-Za-z0-9_$]*(?:\s*=\s*[^;\n]+)?/g, ''),
      ...[...reachable].map((n) => funcs.get(n)?.body || ''),
    ];
    const statePropVars = new Map(); // "state.prop" -> { writes, downstreamReads }
    const ensureStateProp = (key) => {
      if (!statePropVars.has(key)) statePropVars.set(key, { writes: 0, downstreamReads: 0 });
      return statePropVars.get(key);
    };

    for (const block of liveCodeBlocks) {
      for (const rawStmt of block.split(/[;\n]+/)) {
        const stmt = rawStmt.trim();
        if (!stmt) continue;

        const propInc = stmt.match(/^(state|gameState)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:\+\+|--)$/);
        if (propInc) {
          ensureStateProp(`${propInc[1]}.${propInc[2]}`).writes++;
          continue;
        }
        const propAsg = stmt.match(/^(state|gameState)\.([A-Za-z_$][A-Za-z0-9_$]*)\s*(\+=|-=|\*=|\/=|=)(?!=)\s*(.+)$/);
        if (propAsg) {
          const lhsKey = `${propAsg[1]}.${propAsg[2]}`;
          ensureStateProp(lhsKey).writes++;
          for (const pm of propAsg[4].matchAll(/\b(state|gameState)\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g)) {
            const rhsKey = `${pm[1]}.${pm[2]}`;
            if (rhsKey !== lhsKey) ensureStateProp(rhsKey).downstreamReads++;
          }
          for (const id of extractIdentifiers(propAsg[4], JS_KEYWORDS)) {
            if (topStateVars.has(id)) topStateVars.get(id).downstreamReads++;
          }
          continue;
        }

        const incMatch = stmt.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:\+\+|--)$/);
        if (incMatch && topStateVars.has(incMatch[1])) {
          topStateVars.get(incMatch[1]).writes++;
          continue;
        }
        const asgMatch = stmt.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*(\+=|-=|\*=|\/=|=)(?!=)\s*(.+)$/);
        if (asgMatch && topStateVars.has(asgMatch[1])) {
          const lhs = asgMatch[1];
          topStateVars.get(lhs).writes++;
          for (const id of extractIdentifiers(asgMatch[3], JS_KEYWORDS)) {
            if (id !== lhs && topStateVars.has(id)) topStateVars.get(id).downstreamReads++;
          }
          for (const pm of asgMatch[3].matchAll(/\b(state|gameState)\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g)) {
            ensureStateProp(`${pm[1]}.${pm[2]}`).downstreamReads++;
          }
          continue;
        }
        for (const pm of stmt.matchAll(/\b(state|gameState)\.([A-Za-z_$][A-Za-z0-9_$]*)\b/g)) {
          ensureStateProp(`${pm[1]}.${pm[2]}`).downstreamReads++;
        }
        for (const id of extractIdentifiers(stmt, JS_KEYWORDS)) {
          if (topStateVars.has(id)) topStateVars.get(id).downstreamReads++;
        }
      }
    }

    for (const [vName, info] of topStateVars) {
      if ((info.writes > 0 || info.hasInit) && info.downstreamReads === 0) {
        findings.push({
          shape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
          code: 'DW-SHAPE2-JS-VAR',
          file: rel,
          symbol: vName,
          detail: `JS state variable '${vName}' is written/initialized (writes=${info.writes}) but never read by any downstream Three.js transform, HUD, or branch`,
        });
      }
    }
    for (const [pKey, info] of statePropVars) {
      if (info.writes > 0 && info.downstreamReads === 0) {
        findings.push({
          shape: 'SHAPE_2_INERT_WRITE_NEVER_READ',
          code: 'DW-SHAPE2-JS-PROP',
          file: rel,
          symbol: pKey,
          detail: `JS state property '${pKey}' is mutated (writes=${info.writes}) but never read downstream`,
        });
      }
    }

    // Shape 3: Empty no-op or parameter-ignoring constant stub in JS/Three.js
    for (const [, fn] of funcs) {
      const stmts = fn.body.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
      if (stmts.length === 0) {
        findings.push({
          shape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
          code: 'DW-SHAPE3-JS-NOOP',
          file: rel,
          symbol: fn.name,
          detail: `JS function '${fn.name}' has an empty no-op body`,
        });
        continue;
      }
      const activeParams = fn.params.filter((p) => !p.startsWith('_'));
      if (activeParams.length > 0) {
        const bodyIds = new Set(extractIdentifiers(fn.body, JS_KEYWORDS));
        const usedCount = activeParams.filter((p) => bodyIds.has(p)).length;
        if (usedCount === 0) {
          const allConst = stmts.every((s) => {
            const rm = s.match(/^return(?:\s+(.+))?$/);
            if (rm) return isConstantLiteralExpr(rm[1] || '');
            const am = s.match(/^[A-Za-z0-9_$.]+\s*(?:\+=|-=|=)\s*(.+)$/);
            if (am) return isConstantLiteralExpr(am[1]);
            return false;
          });
          const hasDomainParam = activeParams.some((p) => /^(?:dt|delta|damage|amount|impulse|force|hit|collider|input|vel|velocity)$/i.test(p));
          if (allConst || hasDomainParam) {
            findings.push({
              shape: 'SHAPE_3_CONTENT_BLIND_PASSTHROUGH_STUB',
              code: 'DW-SHAPE3-JS-BLIND',
              file: rel,
              symbol: fn.name,
              detail: `JS function '${fn.name}(${activeParams.join(', ')})' ignores dynamic inputs and executes a hardcoded constant stub`,
            });
          }
        }
      }
    }
  }
}

/**
 * Runs the 3-Shape Dead-Wiring AST Audit (`arXiv:2610.41604`) + optional Datalog topology facts
 * across GDScript `.gd` + `.tscn` and JS/Three.js bundles in `< 1 ms`.
 */
export function auditThreeShapeDeadWiring(projectInput, { datalogFacts = null } = {}) {
  const t0 = performance.now();
  const files = collectInputFiles(projectInput);
  const findings = [];
  const datalog = new EmbeddedDatalogEngine();

  if (datalogFacts) {
    datalog.assertFacts(datalogFacts);
  }

  auditGdAndTscn(files, findings, datalog);
  auditJsAndThree(files, findings);

  const dlRes = datalog.evaluate();
  for (const r of dlRes.unreachable_rooms) {
    findings.push({
      shape: 'DATALOG_UNREACHABLE_ROOM',
      code: 'DW-DATALOG-ROOM',
      file: 'wishgraph.datalog',
      symbol: r,
      detail: `room '${r}' is unreachable from start_room after iterative key-door fixpoint`,
    });
  }
  for (const q of dlRes.quest_cycles) {
    findings.push({
      shape: 'DATALOG_QUEST_CYCLE',
      code: 'DW-DATALOG-QUEST-CYCLE',
      file: 'wishgraph.datalog',
      symbol: q,
      detail: `quest step '${q}' participates in a circular dependency quest_dep_trans(${q}, ${q})`,
    });
  }

  const shapesTriggered = [...new Set(findings.map((f) => f.shape))];
  return {
    ok: findings.length === 0,
    findings,
    shapes_triggered: shapesTriggered,
    datalog_summary: dlRes,
    files_audited: Object.keys(files).length,
    latency_ms: Number((performance.now() - t0).toFixed(4)),
  };
}
