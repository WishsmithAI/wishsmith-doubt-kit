#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith Doubt-Kit — Stage 0.5 Structure-Aware Mutate+Fixup Defect Operators,
 * Deterministic `Box3D` Swept-AABB CCD Tunneling Oracle & `<450`-Token 4D Kinematic
 * Delta Serializer (`doubt-kit/physics/mutate_fixup_and_ccd_oracle.mjs`, `TR-03`)
 *
 * Clean-room implementation grounded in:
 *   1. Structure-aware Mutate+Fixup (June 2026), `CLIR` (`arXiv:2606.26977` liveness targeting),
 *      and `TestSuiteBench` (`arXiv:2610.13065` 1-requirement-1-mutant isolation):
 *      6 defect operators (`OP1..OP6`) with post-mutation schema fixup so every mutant compiles
 *      and boots cleanly (`boot_exit_code === 0`) while failing 180-tick behavioral/physics liveness.
 *   2. `erincatto/box3d@c49bcc63b0a4adabab43042cdcafd6cf9d5cedf3` (`MIT`):
 *      Deterministic 3D Minkowski-expanded slab Time-of-Impact (`toi in [0, 1]`) Continuous
 *      Collision Detection oracle (`verifySweptBox3dCcd`) catching `C1` discrete-step tunneling.
 *   3. Rule 5 Anti-Triviality Progress Guard (`verifyAntiTrivialityProgress`) & `<450`-token
 *      (`<= 1,600` char) 4D symbolic keypoint delta trace + 2-frame SoM metadata serializer
 *      (`serialize4dKinematicDeltaTrace`).
 */
import { Script } from 'node:vm';

export const VOXEL_STEP_M = 0.75;
const SLAB_EPS = 1e-9;

const POW10 = [1, 10, 100, 1000, 10000, 100000, 1000000];

function roundNum(n, digits = 3) {
  const f = POW10[digits] || Math.pow(10, digits);
  const v = Math.round(Number(n || 0) * f) / f;
  return Object.is(v, -0) ? 0 : v;
}

function snapTo750mm(v) {
  const s = Number((Math.round(Number(v) / VOXEL_STEP_M) * VOXEL_STEP_M).toFixed(4));
  return Object.is(s, -0) ? 0 : s;
}

function isSnappedTo750mm(v, eps = 1e-4) {
  return Math.abs(Number(v) - Math.round(Number(v) / VOXEL_STEP_M) * VOXEL_STEP_M) <= eps;
}

// ============================================================================
// 1. Deterministic 3D Swept-AABB CCD Oracle (`erincatto/box3d` Slab-TOI, MIT)
// ============================================================================

function normalizeAabbShape(spec = {}) {
  if (Array.isArray(spec.min) && Array.isArray(spec.max)) {
    const min = spec.min.map(Number);
    const max = spec.max.map(Number);
    return {
      id: spec.id || 'collider',
      center: [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5],
      halfExtents: [(max[0] - min[0]) * 0.5, (max[1] - min[1]) * 0.5, (max[2] - min[2]) * 0.5],
    };
  }
  const center = (spec.center || spec.position || spec.p_t || [0, 0, 0]).map(Number);
  let halfExtents = [0.5, 0.5, 0.5];
  if (Array.isArray(spec.halfExtents)) {
    halfExtents = spec.halfExtents.map(Number);
  } else if (Array.isArray(spec.size)) {
    halfExtents = spec.size.map((s) => Number(s) * 0.5);
  } else if (typeof spec.radius === 'number') {
    halfExtents = [spec.radius, spec.radius, spec.radius];
  }
  return { id: spec.id || 'collider', center, halfExtents };
}

function aabbOverlapsAt(centerA, halfA, centerB, halfB, eps = 1e-7) {
  return (
    Math.abs(centerA[0] - centerB[0]) <= halfA[0] + halfB[0] + eps &&
    Math.abs(centerA[1] - centerB[1]) <= halfA[1] + halfB[1] + eps &&
    Math.abs(centerA[2] - centerB[2]) <= halfA[2] + halfB[2] + eps
  );
}

function minkowskiSlabCast(p0, p1, boxCenter, expandedHalf) {
  const minB = [
    boxCenter[0] - expandedHalf[0],
    boxCenter[1] - expandedHalf[1],
    boxCenter[2] - expandedHalf[2],
  ];
  const maxB = [
    boxCenter[0] + expandedHalf[0],
    boxCenter[1] + expandedHalf[1],
    boxCenter[2] + expandedHalf[2],
  ];
  const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];

  // Check strict initial interior overlap at tau = 0
  if (
    p0[0] > minB[0] + SLAB_EPS && p0[0] < maxB[0] - SLAB_EPS &&
    p0[1] > minB[1] + SLAB_EPS && p0[1] < maxB[1] - SLAB_EPS &&
    p0[2] > minB[2] + SLAB_EPS && p0[2] < maxB[2] - SLAB_EPS
  ) {
    let bestAxis = 1;
    let bestSign = 1;
    let minPen = Infinity;
    for (let i = 0; i < 3; i++) {
      const penMin = p0[i] - minB[i];
      const penMax = maxB[i] - p0[i];
      if (penMin < minPen) {
        minPen = penMin;
        bestAxis = i;
        bestSign = -1;
      }
      if (penMax < minPen) {
        minPen = penMax;
        bestAxis = i;
        bestSign = 1;
      }
    }
    const normal = [0, 0, 0];
    normal[bestAxis] = bestSign;
    return { hit: true, toi: 0, tExit: 0, normal };
  }

  let tEnter = 0.0;
  let tExit = 1.0;
  let hitAxis = -1;
  let hitSign = 0;

  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < SLAB_EPS) {
      if (p0[i] < minB[i] - SLAB_EPS || p0[i] > maxB[i] + SLAB_EPS) {
        return { hit: false };
      }
    } else {
      const invD = 1.0 / d[i];
      let t1 = (minB[i] - p0[i]) * invD;
      let t2 = (maxB[i] - p0[i]) * invD;
      let nSign = -1;
      if (t1 > t2) {
        const tmp = t1;
        t1 = t2;
        t2 = tmp;
        nSign = 1;
      }
      if (t1 > tEnter || (hitAxis === -1 && t1 >= 0)) {
        if (t1 > tEnter) {
          tEnter = t1;
          hitAxis = i;
          hitSign = nSign;
        } else if (hitAxis === -1) {
          hitAxis = i;
          hitSign = nSign;
        }
      }
      if (t2 < tExit) {
        tExit = t2;
      }
      if (tEnter > tExit) {
        return { hit: false };
      }
    }
  }

  if (tEnter < 0 || tEnter > 1 || tExit < 0) {
    return { hit: false };
  }

  const normal = [0, 0, 0];
  if (hitAxis >= 0) {
    normal[hitAxis] = hitSign;
  } else {
    // Boundary touch at tEnter === 0: pick dominant opposing displacement axis
    let dom = 0;
    if (Math.abs(d[1]) > Math.abs(d[dom])) dom = 1;
    if (Math.abs(d[2]) > Math.abs(d[dom])) dom = 2;
    normal[dom] = d[dom] >= 0 ? -1 : 1;
  }
  return { hit: true, toi: tEnter, tExit, normal };
}

/**
 * Deterministic 3D Swept-AABB Continuous Collision Detection Oracle (`verifySweptBox3dCcd`).
 * Computes exact Minkowski-expanded slab TOI `toi in [0, 1]` and contact normal across
 * `[p_t, p_{t+1}]`, flagging `C1` discrete-step tunneling whenever discrete `p_{t+1}` misses
 * a thin floor/wall slab that swept TOI intersects.
 */
export function verifySweptBox3dCcd(params = {}) {
  const t0 = performance.now();
  const body = normalizeAabbShape(params.body || params.movingAabb || params);
  const pStart = (params.p_t || params.pStart || body.center).map(Number);
  const dt = Number(params.dt ?? (1 / 60));
  let pEnd;
  if (Array.isArray(params.p_next || params.pEnd)) {
    pEnd = (params.p_next || params.pEnd).map(Number);
  } else if (Array.isArray(params.displacement)) {
    pEnd = [
      pStart[0] + Number(params.displacement[0]),
      pStart[1] + Number(params.displacement[1]),
      pStart[2] + Number(params.displacement[2]),
    ];
  } else if (Array.isArray(params.velocity)) {
    pEnd = [
      pStart[0] + Number(params.velocity[0]) * dt,
      pStart[1] + Number(params.velocity[1]) * dt,
      pStart[2] + Number(params.velocity[2]) * dt,
    ];
  } else {
    pEnd = [...pStart];
  }

  const rawColliders = params.colliders || params.staticColliders || [];
  const hits = [];
  let anyDiscreteHit = false;

  for (let idx = 0; idx < rawColliders.length; idx++) {
    const col = normalizeAabbShape({ id: `col_${idx}`, ...rawColliders[idx] });
    const expandedHalf = [
      col.halfExtents[0] + body.halfExtents[0],
      col.halfExtents[1] + body.halfExtents[1],
      col.halfExtents[2] + body.halfExtents[2],
    ];
    const discreteEndOverlap = aabbOverlapsAt(pEnd, body.halfExtents, col.center, col.halfExtents);
    if (discreteEndOverlap) anyDiscreteHit = true;

    const cast = minkowskiSlabCast(pStart, pEnd, col.center, expandedHalf);
    if (cast.hit) {
      const impactCenter = [
        roundNum(pStart[0] + (pEnd[0] - pStart[0]) * cast.toi, 6),
        roundNum(pStart[1] + (pEnd[1] - pStart[1]) * cast.toi, 6),
        roundNum(pStart[2] + (pEnd[2] - pStart[2]) * cast.toi, 6),
      ];
      const contactPoint = [
        roundNum(impactCenter[0] - cast.normal[0] * body.halfExtents[0], 6),
        roundNum(impactCenter[1] - cast.normal[1] * body.halfExtents[1], 6),
        roundNum(impactCenter[2] - cast.normal[2] * body.halfExtents[2], 6),
      ];
      hits.push({
        collider_id: col.id,
        toi: roundNum(cast.toi, 6),
        t_exit: roundNum(cast.tExit, 6),
        contact_normal: cast.normal,
        impact_center: impactCenter,
        contact_point: contactPoint,
        discrete_end_overlap: discreteEndOverlap,
        tunneled: !discreteEndOverlap,
      });
    }
  }

  hits.sort((a, b) => a.toi - b.toi);
  const primaryHit = hits.length > 0 ? hits[0] : null;
  const sweptHit = primaryHit !== null;
  const tunneled = hits.some((h) => h.tunneled) || (sweptHit && primaryHit.tunneled);
  const latencyUs = roundNum((performance.now() - t0) * 1000, 3);

  return {
    ok: !tunneled,
    fault_code: tunneled ? 'C1_DISCRETE_TUNNELING' : 'NONE',
    swept_hit: sweptHit,
    discrete_hit: anyDiscreteHit,
    tunneled,
    toi: primaryHit ? primaryHit.toi : null,
    contact_normal: primaryHit ? primaryHit.contact_normal : null,
    contact_point: primaryHit ? primaryHit.contact_point : null,
    impact_center: primaryHit ? primaryHit.impact_center : null,
    primary_collider_id: primaryHit ? primaryHit.collider_id : null,
    hits,
    p_t: pStart,
    p_next: pEnd,
    dt,
    latency_us: latencyUs,
    latency_ms: roundNum(latencyUs / 1000, 6),
  };
}

// ============================================================================
// 2. Anti-Triviality Progress Guard & `<450`-Token 4D Symbolic Delta Serializer
// ============================================================================

/**
 * Enforces Rule 5 Anti-Triviality & Behavioral Liveness Invariants (`verifyAntiTrivialityProgress`):
 *   - `traversal_m >= 4.5`
 *   - `score_t180 > score_t0`
 *   - `orphan_node_count === 0`
 *   - `zero_frozen_velocity_cheat` (no static frozen player, no non-integrated velocity spoof,
 *     no floor fall-through, no C1 CCD tunneling, no 60Hz/240Hz C2 drift, no C3/C5 fault).
 */
export function verifyAntiTrivialityProgress(input = {}, opts = {}) {
  const minTraversalM = Number(opts.minTraversalM ?? 4.5);
  const floorMinY = Number(opts.floorMinY ?? -2.0);
  const maxHzDriftM = Number(opts.maxHzDriftM ?? 0.35);

  const frames = Array.isArray(input) ? input : (input.trajectory || input.frames || []);
  const first = frames[0] || { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, score: 0 };
  const last = frames[frames.length - 1] || first;

  let pathTraversalM = 0;
  let maxSpeed = 0;
  let minY = Number(first.y ?? 0);
  let velocityDesyncFrames = 0;
  let ccdTunnelCount = Number(input.ccd_tunnel_count ?? 0);
  const dt = Number(input.dt ?? (1 / 60));

  for (let i = 0; i < frames.length; i++) {
    const f = frames[i];
    const spd = Math.hypot(Number(f.vx || 0), Number(f.vy || 0), Number(f.vz || 0));
    if (spd > maxSpeed) maxSpeed = spd;
    if (Number(f.y ?? 0) < minY) minY = Number(f.y ?? 0);
    if (f.tunneled) ccdTunnelCount++;

    if (i > 0) {
      const prev = frames[i - 1];
      const dx = Number(f.x || 0) - Number(prev.x || 0);
      const dy = Number(f.y || 0) - Number(prev.y || 0);
      const dz = Number(f.z || 0) - Number(prev.z || 0);
      const stepDist = Math.hypot(dx, dz);
      pathTraversalM += stepDist;

      // Detect fake velocity cheat (reporting non-zero velocity while position stays frozen, or teleporting with zero velocity)
      const horizSpeed = Math.hypot(Number(f.vx || 0), Number(f.vz || 0));
      if (horizSpeed > 1.0 && stepDist < 1e-5 && !f.blocked_by_wall) {
        velocityDesyncFrames++;
      }
      if (horizSpeed < 1e-5 && Math.hypot(dx, dy, dz) > 0.5) {
        velocityDesyncFrames++;
      }
    }
  }

  const netDispM = Math.hypot(Number(last.x || 0) - Number(first.x || 0), Number(last.z || 0) - Number(first.z || 0));
  const traversalM = Number((input.traversal_m ?? Math.max(netDispM, pathTraversalM)).toFixed(4));
  const scoreT0 = Number(input.score_t0 ?? first.score ?? 0);
  const scoreT180 = Number(input.score_t180 ?? last.score ?? 0);
  const orphanNodeCount = Number(input.orphan_node_count ?? 0);
  const hzDriftM = Number(input.hz_60_vs_240_drift_m ?? 0);
  const contraptionFrozen = Boolean(input.contraption_frozen);
  const initOrderFault = Boolean(input.init_order_fault);

  const frozenVelocityCheat =
    Boolean(input.frozen_velocity_cheat) ||
    (frames.length > 10 && maxSpeed < 1e-4) ||
    velocityDesyncFrames > 3;

  const violations = [];
  if (traversalM < minTraversalM) {
    violations.push({ code: 'AT-TRAVERSAL-LOW', detail: `traversal_m=${traversalM} < ${minTraversalM}m` });
  }
  if (!(scoreT180 > scoreT0)) {
    violations.push({ code: 'AT-SCORE-STAGNANT', detail: `score_t180=${scoreT180} <= score_t0=${scoreT0}` });
  }
  if (orphanNodeCount !== 0) {
    violations.push({ code: 'AT-ORPHAN-NODES', detail: `orphan_node_count=${orphanNodeCount} !== 0` });
  }
  if (frozenVelocityCheat) {
    violations.push({ code: 'AT-FROZEN-VELOCITY-CHEAT', detail: `maxSpeed=${roundNum(maxSpeed)} desyncFrames=${velocityDesyncFrames}` });
  }
  if (minY < floorMinY) {
    violations.push({ code: 'C1-FLOOR-FALLTHROUGH', detail: `minY=${roundNum(minY)} < ${floorMinY}m` });
  }
  if (ccdTunnelCount > 0) {
    violations.push({ code: 'C1-CCD-TUNNELING', detail: `ccd_tunnel_count=${ccdTunnelCount}` });
  }
  if (hzDriftM > maxHzDriftM) {
    violations.push({ code: 'C2-HZ-REFRESH-DIVERGENCE', detail: `hz_60_vs_240_drift_m=${roundNum(hzDriftM)} > ${maxHzDriftM}m` });
  }
  if (contraptionFrozen) {
    violations.push({ code: 'C3-CONTRAPTION-FSM-FROZEN', detail: 'FSM transition stuck in self/sink state' });
  }
  if (initOrderFault) {
    violations.push({ code: 'C5-SAME-TICK-INIT-ORDER', detail: 'Dependent node read uninitialized sibling state on tick 0' });
  }

  return {
    ok: violations.length === 0,
    violations,
    metrics: {
      traversal_m: traversalM,
      score_t0: scoreT0,
      score_t180: scoreT180,
      orphan_node_count: orphanNodeCount,
      frozen_velocity_cheat: frozenVelocityCheat,
      min_y: roundNum(minY),
      ccd_tunnel_count: ccdTunnelCount,
      hz_60_vs_240_drift_m: roundNum(hzDriftM),
      dt,
    },
  };
}

function projectWorldToSomNdc(x, y, z) {
  // Compact isometric camera projection into normalized [0, 1] 2D viewport coordinates for SoM anchor tags
  const u = Math.min(0.98, Math.max(0.02, roundNum(0.5 + (x - z * 0.35) * 0.04, 3)));
  const v = Math.min(0.98, Math.max(0.02, roundNum(0.55 - y * 0.06 + z * 0.02, 3)));
  return [u, v];
}

function estimateSubwordTokens(str) {
  const byteChunks = Math.ceil(Buffer.byteLength(str, 'utf8') / 3.8);
  const lexemes = (str.match(/[A-Za-z0-9_]+|[^\sA-Za-z0-9_]/g) || []).length;
  return Math.max(byteChunks, Math.ceil(lexemes * 0.85));
}

/**
 * Compresses a 180-tick `(x, y, z, vx, vy, vz, grounded, collisions)` trajectory into a
 * `<450`-token (`<= 1,600` char) 4D symbolic keypoint delta trace
 * (`t_0 -> t_{fault-5} -> t_fault -> counterfactual_expected`) + 2-frame SoM metadata.
 */
export function serialize4dKinematicDeltaTrace(trajectory = [], opts = {}) {
  const frames = Array.isArray(trajectory) && trajectory.length > 0
    ? trajectory
    : [{ tick: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, grounded: true, collisions: [] }];

  const lastIdx = frames.length - 1;
  let faultIdx = typeof opts.faultTick === 'number'
    ? Math.min(lastIdx, Math.max(0, opts.faultTick))
    : frames.findIndex((f) => f.fault || f.tunneled || Number(f.y ?? 0) < -0.5);
  if (faultIdx < 0) faultIdx = lastIdx;

  const preIdx = Math.max(0, faultIdx - 5);
  const f0 = frames[0];
  const fPre = frames[preIdx];
  const fFault = frames[faultIdx];

  const targetState = opts.counterfactualTarget || {
    x: roundNum(Number(fPre.x || 0) + Math.max(0.4, Number(fPre.vx || 3.0) * (5 / 60)), 2),
    y: Math.max(0, roundNum(Number(fPre.y || 0), 2)),
    z: roundNum(Number(fPre.z || 0), 2),
    vx: roundNum(Math.max(1.5, Number(fPre.vx || 3.0)), 2),
    vy: 0,
    vz: roundNum(Number(fPre.vz || 0), 2),
    grounded: true,
    collisions: [opts.targetColliderId || 'floor_or_goal'],
    score: Math.max(1, Number(f0.score || 0) + 1),
  };

  const fmtState = (label, st, tickOverride) => {
    const tk = tickOverride ?? st.tick ?? 0;
    const cols = Array.isArray(st.collisions) && st.collisions.length > 0
      ? st.collisions.slice(0, 2).join('+')
      : 'none';
    return `${label}[t=${tk}]:p=(${roundNum(st.x, 2)},${roundNum(st.y, 2)},${roundNum(st.z, 2)}) v=(${roundNum(st.vx, 2)},${roundNum(st.vy, 2)},${roundNum(st.vz, 2)}) g=${st.grounded ? 1 : 0} col=${cols}`;
  };

  const fmtDelta = (a, b) => {
    const dp = [roundNum((b.x || 0) - (a.x || 0), 2), roundNum((b.y || 0) - (a.y || 0), 2), roundNum((b.z || 0) - (a.z || 0), 2)];
    const dv = [roundNum((b.vx || 0) - (a.vx || 0), 2), roundNum((b.vy || 0) - (a.vy || 0), 2), roundNum((b.vz || 0) - (a.vz || 0), 2)];
    return `dp=(${dp.join(',')}) dv=(${dv.join(',')})`;
  };

  const somFrames = [
    {
      frame_id: 'SOM_PRE_FAULT',
      tick: fPre.tick ?? preIdx,
      marks: [
        { tag: '#1:Player', ndc: projectWorldToSomNdc(fPre.x || 0, fPre.y || 0, fPre.z || 0) },
        { tag: `#2:${opts.targetColliderId || 'Target'}`, ndc: projectWorldToSomNdc(targetState.x, targetState.y, targetState.z) },
      ],
    },
    {
      frame_id: 'SOM_AT_FAULT',
      tick: fFault.tick ?? faultIdx,
      marks: [
        { tag: '#1:Player', ndc: projectWorldToSomNdc(fFault.x || 0, fFault.y || 0, fFault.z || 0) },
        { tag: `#2:${opts.targetColliderId || 'Target'}`, ndc: projectWorldToSomNdc(targetState.x, targetState.y, targetState.z) },
      ],
    },
  ];

  const faultTag = opts.faultCode || fFault.fault || 'LIVENESS_FAULT';
  const traceText = [
    `4D_DELTA_TRACE fault=${faultTag} ticks=${frames.length}`,
    `  ${fmtState('t_0', f0, f0.tick ?? 0)}`,
    `  -> (${fmtDelta(f0, fPre)})`,
    `  ${fmtState('t_fault-5', fPre, fPre.tick ?? preIdx)}`,
    `  -> (${fmtDelta(fPre, fFault)})`,
    `  ${fmtState('t_fault', fFault, fFault.tick ?? faultIdx)}`,
    `  -> counterfactual_expected: p=(${roundNum(targetState.x, 2)},${roundNum(targetState.y, 2)},${roundNum(targetState.z, 2)}) v=(${roundNum(targetState.vx, 2)},${roundNum(targetState.vy, 2)},${roundNum(targetState.vz, 2)}) g=${targetState.grounded ? 1 : 0} col=${(targetState.collisions || ['floor']).join('+')} score>=${targetState.score ?? 1}`,
    `  SOM_2FRAME: pre@t=${somFrames[0].tick}[#1@${somFrames[0].marks[0].ndc.join(',')},#2@${somFrames[0].marks[1].ndc.join(',')}] -> fault@t=${somFrames[1].tick}[#1@${somFrames[1].marks[0].ndc.join(',')},#2@${somFrames[1].marks[1].ndc.join(',')}]`,
  ].join('\n');

  const charCount = traceText.length;
  const tokenCount = estimateSubwordTokens(traceText);

  return {
    trace_text: traceText,
    char_count: charCount,
    token_count: tokenCount,
    within_budget: charCount <= 1600 && tokenCount < 450,
    keypoints: {
      t_0: f0.tick ?? 0,
      t_fault_minus_5: fPre.tick ?? preIdx,
      t_fault: fFault.tick ?? faultIdx,
      counterfactual_expected: targetState,
    },
    som_frames: somFrames,
  };
}

// ============================================================================
// 3. 6 Structure-Aware Defect Operators + Post-Mutation Schema Fixup (`TR-03`)
// ============================================================================

/**
 * Post-mutation schema & syntax fixup (`fixupMutatedProjectSchema`):
 * Ensures mutated `.tscn`, `.gd`, `.js`, and `sector_blueprint.json` files maintain
 * 100% valid syntax, section ordering, positive integer bitmasks, and `750 mm` voxel snapping
 * so the mutated project boots cleanly (`boot_exit_code === 0`) without trivial compile errors.
 */
export function fixupMutatedProjectSchema(project) {
  const cloned = structuredClone(project);
  const files = cloned.files || {};
  const fixesApplied = [];

  for (const [rel, content] of Object.entries(files)) {
    if (rel.endsWith('.tscn')) {
      // Fixup 1: Enforce canonical Godot 4 `.tscn` section order:
      // [gd_scene] -> [ext_resource] -> [sub_resource] -> [node] -> [connection]
      const blocks = [];
      let cur = null;
      for (const line of content.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
          const kind = trimmed.slice(1, -1).split(/\s+/)[0];
          cur = { kind, header: trimmed, lines: [trimmed] };
          blocks.push(cur);
        } else if (cur && trimmed.length > 0) {
          cur.lines.push(line);
        }
      }

      const orderRank = { gd_scene: 0, ext_resource: 1, sub_resource: 2, node: 3, connection: 4 };
      const sortedBlocks = [...blocks].sort((a, b) => (orderRank[a.kind] ?? 3) - (orderRank[b.kind] ?? 3));

      // Fixup 2: Ensure first [node] is scene root (no dangling parent) and non-root nodes carry parent="."
      let seenRootNode = false;
      for (const blk of sortedBlocks) {
        if (blk.kind === 'node') {
          if (!seenRootNode) {
            seenRootNode = true;
            if (/\bparent="[^"]*"/.test(blk.header)) {
              blk.header = blk.header.replace(/\s*\bparent="[^"]*"/, '');
              blk.lines[0] = blk.header;
              fixesApplied.push(`${rel}:promoted_first_node_to_root`);
            }
          } else if (!/\bparent="[^"]*"/.test(blk.header)) {
            blk.header = `${blk.header.slice(0, -1)} parent="."]`;
            blk.lines[0] = blk.header;
            fixesApplied.push(`${rel}:added_missing_parent_attr`);
          }
          // Fixup 3: Clamp collision_layer / collision_mask to valid positive uint32 schema
          blk.lines = blk.lines.map((ln) => {
            const m = ln.match(/^(\s*collision_(?:layer|mask)\s*=\s*)(-?\d+)\s*$/);
            if (!m) return ln;
            const rawInt = Number(m[2]);
            if (rawInt <= 0) {
              fixesApplied.push(`${rel}:clamped_positive_collision_bitmask`);
              return `${m[1]}8`;
            }
            return ln;
          });
        }
      }
      files[rel] = `${sortedBlocks.map((b) => b.lines.join('\n')).join('\n\n')}\n`;
    } else if (rel.endsWith('.json')) {
      const parsed = JSON.parse(content);
      if (Array.isArray(parsed.sectors)) {
        for (const sec of parsed.sectors) {
          if (Array.isArray(sec.socket_xz)) {
            const sx = snapTo750mm(sec.socket_xz[0]);
            const sz = snapTo750mm(sec.socket_xz[1]);
            if (sx !== sec.socket_xz[0] || sz !== sec.socket_xz[1]) {
              sec.socket_xz = [sx, sz];
              fixesApplied.push(`${rel}:snapped_socket_750mm`);
            }
          }
        }
      }
      files[rel] = `${JSON.stringify(parsed, null, 2)}\n`;
    } else if (rel.endsWith('.gd')) {
      // Fixup 4: Suppress unused `delta` warning cleanly if `* delta` was removed by OP5
      const lines = content.split(/\r?\n/);
      for (let i = 0; i < lines.length; i++) {
        const fnM = lines[i].match(/^func\s+_physics_process\(\s*delta\s*(:\s*float)?\s*\)/);
        if (fnM) {
          const bodySlice = lines.slice(i + 1, i + 18).join('\n');
          if (!/\bdelta\b/.test(bodySlice)) {
            lines[i] = lines[i].replace(/\(\s*delta\b/, '(_delta');
            fixesApplied.push(`${rel}:prefixed_unused_delta_param`);
          }
        }
      }
      files[rel] = lines.join('\n');
    }
  }

  const bootCheck = validateProjectCompileAndSchema(cloned);
  return {
    project: cloned,
    fixes_applied: fixesApplied,
    boot_ok: bootCheck.boot_ok,
    boot_exit_code: bootCheck.boot_exit_code,
    schema_errors: bootCheck.errors,
  };
}

/**
 * Static compile & schema boot verifier (`boot_exit_code === 0`).
 * Validates `project.godot`, `.tscn` format=3 structure, `.gd` indentation/headers,
 * `750 mm` voxel sector alignment, and `.js` VM syntax parsing.
 */
export function validateProjectCompileAndSchema(project) {
  const files = project?.files || {};
  const errors = [];

  if (!files['project.godot'] && !files['index.js']) {
    errors.push('missing_entrypoint_manifest');
  }
  if (files['project.godot'] && !/config_version\s*=\s*5/.test(files['project.godot'])) {
    errors.push('invalid_project_godot_config_version');
  }

  for (const [rel, text] of Object.entries(files)) {
    if (rel.endsWith('.tscn')) {
      if (!/^\[gd_scene\s+format=3/m.test(text)) errors.push(`${rel}:missing_gd_scene_format3`);
      let stage = 0;
      let nodeCount = 0;
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith(';')) continue;
        if (line.startsWith('[') && line.endsWith(']')) {
          const kind = line.slice(1, -1).split(/\s+/)[0];
          const nextStage = { gd_scene: 0, ext_resource: 1, sub_resource: 2, node: 3, connection: 4 }[kind];
          if (nextStage === undefined) errors.push(`${rel}:unknown_section_${kind}`);
          else if (nextStage < stage) errors.push(`${rel}:out_of_order_section_${kind}`);
          else stage = nextStage;

          if (kind === 'node') {
            if (!/\bname="[^"]+"/.test(line) || !/\btype="[^"]+"/.test(line)) {
              errors.push(`${rel}:malformed_node_header`);
            }
            if (nodeCount > 0 && !/\bparent="[^"]+"/.test(line)) {
              errors.push(`${rel}:non_root_node_missing_parent`);
            }
            nodeCount++;
          }
        } else if (/^collision_(?:layer|mask)\s*=/.test(line)) {
          const val = Number(line.split('=')[1].trim());
          if (!Number.isInteger(val) || val <= 0) errors.push(`${rel}:invalid_collision_bitmask`);
        }
      }
      if (nodeCount === 0) errors.push(`${rel}:no_nodes_defined`);
    } else if (rel.endsWith('.json')) {
      try {
        const obj = JSON.parse(text);
        if (Array.isArray(obj.sectors)) {
          for (const sec of obj.sectors) {
            if (Array.isArray(sec.socket_xz)) {
              if (!isSnappedTo750mm(sec.socket_xz[0]) || !isSnappedTo750mm(sec.socket_xz[1])) {
                errors.push(`${rel}:offgrid_750mm_socket_${sec.id}`);
              }
            }
          }
        }
      } catch (err) {
        errors.push(`${rel}:json_parse_error_${err.message}`);
      }
    } else if (rel.endsWith('.gd')) {
      if (!/^extends\s+(?:CharacterBody3D|Node3D|RigidBody3D|Area3D)\b/m.test(text)) {
        errors.push(`${rel}:missing_valid_extends`);
      }
      if (!/^func\s+(?:_ready|_physics_process)\s*\(/m.test(text)) {
        errors.push(`${rel}:missing_lifecycle_func`);
      }
      // Verify balanced parentheses/brackets
      let depth = 0;
      for (const ch of text) {
        if (ch === '(' || ch === '[') depth++;
        else if (ch === ')' || ch === ']') depth--;
        if (depth < 0) break;
      }
      if (depth !== 0) errors.push(`${rel}:unbalanced_delimiters`);
    } else if (rel.endsWith('.js') || rel.endsWith('.mjs')) {
      try {
        const scriptNormalized = text.replace(/^\s*export\s+(?:default\s+)?/gm, '');
        new Script(scriptNormalized, { filename: rel });
      } catch (err) {
        errors.push(`${rel}:js_syntax_error_${err.message}`);
      }
    }
  }

  return {
    boot_ok: errors.length === 0,
    boot_exit_code: errors.length === 0 ? 0 : 1,
    errors,
  };
}

/**
 * Builds a clean, canonical multi-file base game project (`Godot 4 .tscn + .gd + 750mm sector JSON + JS mirror`)
 * parameterized by archetype (`courtyard_crystal`, `quarry_bridge`, `greenhouse_gate`, `watchtower_lift`).
 */
export function createCanonicalBaseProject(archetypeId = 'courtyard_crystal', config = {}) {
  const speed = Number(config.speed ?? 4.5);
  const gravity = Number(config.gravity ?? 9.8);
  const goalX = snapTo750mm(config.goalX ?? 6.0);
  const gateX = snapTo750mm(config.gateX ?? 3.0);

  const files = {
    'project.godot': [
      'config_version=5',
      '[application]',
      `config/name="${archetypeId}"`,
      'run/main_scene="res://scenes/main.tscn"',
    ].join('\n'),

    'scenes/main.tscn': [
      '[gd_scene format=3]',
      '',
      '[ext_resource type="Script" path="res://scripts/controller.gd" id="1_ctrl"]',
      '',
      '[sub_resource type="BoxShape3D" id="BoxShape_floor"]',
      'size = Vector3(24, 0.3, 6)',
      '',
      '[node name="Main" type="Node3D"]',
      '',
      '[node name="SpawnAnchor" type="Node3D" parent="."]',
      'spawn_ready_y = 0.0',
      '',
      '[node name="FloorSlab" type="StaticBody3D" parent="."]',
      'collision_layer = 1',
      'collision_mask = 1',
      'slab_thickness = 0.3',
      '',
      '[node name="Player" type="CharacterBody3D" parent="."]',
      'script = ExtResource("1_ctrl")',
      'collision_layer = 1',
      'collision_mask = 1',
      'depends_on_sibling = "SpawnAnchor"',
      '',
      '[node name="ContraptionGate" type="StaticBody3D" parent="."]',
      `gate_x = ${gateX}`,
      '',
      '[node name="GoalCrystal" type="Area3D" parent="."]',
      'collision_layer = 2',
      'collision_mask = 1',
      `goal_x = ${goalX}`,
      '',
      '[connection signal="body_entered" from="GoalCrystal" to="Player" method="_on_goal_crystal_body_entered"]',
      '',
    ].join('\n'),

    'scripts/controller.gd': [
      'extends CharacterBody3D',
      '',
      `var move_speed: float = ${speed}`,
      `var gravity_accel: float = ${gravity}`,
      'var gravity_scale: float = 1.0',
      'var gate_fsm_target: String = "OPEN"',
      'var score: int = 0',
      '',
      'func _ready() -> void:',
      '    velocity = Vector3.ZERO',
      '',
      'func _physics_process(delta: float) -> void:',
      '    var step_x: float = move_speed * delta',
      '    velocity.y -= gravity_accel * gravity_scale * delta',
      '    position.x += step_x',
      '    if score > 0:',
      '        velocity.z = 0.0',
      '',
      'func _on_pressure_plate_stepped() -> String:',
      '    var next_gate_state: String = gate_fsm_target',
      '    return next_gate_state',
      '',
      'func _on_goal_crystal_body_entered(_body: Node3D) -> void:',
      '    score += 10',
      '',
    ].join('\n'),

    'data/sector_blueprint.json': `${JSON.stringify({
      schema: 'wishsmith.voxel_sectors/1',
      genre: 'voxel_survival',
      archetype: archetypeId,
      sectors: [
        { id: 'sector_start', socket_xz: [0.0, 0.0], nav_linked_to: 'sector_bridge' },
        { id: 'sector_bridge', socket_xz: [snapTo750mm(gateX), 0.0], nav_linked_to: 'sector_goal' },
        { id: 'sector_goal', socket_xz: [goalX, 0.0], nav_linked_to: null },
      ],
    }, null, 2)}\n`,

    'index.js': [
      `export const ARCHETYPE = "${archetypeId}";`,
      `export function stepSim(state, dt) {`,
      `  state.x += ${speed} * dt;`,
      `  return state.x;`,
      `}`,
      '',
    ].join('\n'),
  };

  return { id: archetypeId, files };
}

export const SIX_COUNTERFACTUAL_OPERATORS = Object.freeze([
  {
    id: 'OP1_SIGNAL_CONNECT_DROP',
    faultClass: 'C4_DEAD_SIGNAL',
    requirementId: 'REQ_1_SIGNAL_LIVENESS',
    description: 'Severs [connection] signal wiring in .tscn while preserving valid scene syntax (boot_exit_code === 0).',
    mutate(project) {
      const next = structuredClone(project);
      next.files['scenes/main.tscn'] = next.files['scenes/main.tscn']
        .split(/\r?\n/)
        .filter((ln) => !ln.trim().startsWith('[connection '))
        .join('\n');
      return next;
    },
  },
  {
    id: 'OP2_COLLISION_LAYER_BIT_FLIP',
    faultClass: 'C1_COLLISION_MASK_MISMATCH',
    requirementId: 'REQ_2_COLLISION_GROUNDING_PICKUP',
    description: 'Flips FloorSlab collision_layer bitmask (1 -> 8) so player mask misses floor while keeping valid positive uint32 schema.',
    mutate(project) {
      const next = structuredClone(project);
      next.files['scenes/main.tscn'] = next.files['scenes/main.tscn'].replace(
        /(\[node name="FloorSlab"[\s\S]*?collision_layer\s*=\s*)1\b/,
        '$18',
      );
      return next;
    },
  },
  {
    id: 'OP3_NAVMESH_OR_SOCKET_LINK_SEVER',
    faultClass: 'C3_SECTOR_SOCKET_SOFTLOCK',
    requirementId: 'REQ_3_SECTOR_TRAVERSAL_CONNECTIVITY',
    description: 'Severs 750 mm sector socket / navmesh bridge link (shifting bridge socket to an unreachable 750 mm-aligned gap).',
    mutate(project, opts = {}) {
      const next = structuredClone(project);
      const bp = JSON.parse(next.files['data/sector_blueprint.json']);
      // Intentionally displace bridge by raw meters; post-mutation fixup snaps to 750 mm grid while link remains severed!
      const rawGap = Number(opts.severOffsetM ?? 11.98);
      bp.sectors[0].nav_linked_to = null;
      bp.sectors[1].socket_xz = [rawGap, 0.0];
      next.files['data/sector_blueprint.json'] = `${JSON.stringify(bp, null, 2)}\n`;
      return next;
    },
  },
  {
    id: 'OP4_FSM_TRANSITION_RETARGET',
    faultClass: 'C3_FSM_SINK_FREEZE',
    requirementId: 'REQ_4_FSM_CONTRAPTION_PROGRESS',
    description: 'Retargets contraption gate FSM transition target to sink/self state ("LOCKED_SINK"), freezing gate closed.',
    mutate(project) {
      const next = structuredClone(project);
      next.files['scripts/controller.gd'] = next.files['scripts/controller.gd'].replace(
        /gate_fsm_target:\s*String\s*=\s*"OPEN"/,
        'gate_fsm_target: String = "LOCKED_SINK"',
      );
      return next;
    },
  },
  {
    id: 'OP5_UNSCALED_DT_OR_ZERO_MASS',
    faultClass: 'C2_HZ_TIMESTEP_OR_MASS_DRIFT',
    requirementId: 'REQ_5_REFRESH_INVARIANT_KINEMATICS',
    description: 'Replaces delta-scaled movement with unscaled per-frame constant step and zeroes gravity_scale (60 Hz vs 240 Hz 4x drift).',
    mutate(project) {
      const next = structuredClone(project);
      next.files['scripts/controller.gd'] = next.files['scripts/controller.gd']
        .replace(/move_speed\s*\*\s*delta/, 'move_speed * 0.0166667')
        .replace(/gravity_accel\s*\*\s*gravity_scale\s*\*\s*delta/, '0.0')
        .replace(/gravity_scale:\s*float\s*=\s*1\.0/, 'gravity_scale: float = 0.0');
      next.files['index.js'] = next.files['index.js'].replace(/\*\s*dt\b/, '* 0.0166667');
      return next;
    },
  },
  {
    id: 'OP6_SAME_TICK_SIBLING_REORDER',
    faultClass: 'C5_SAME_TICK_INIT_ORDER',
    requirementId: 'REQ_6_DETERMINISTIC_SIBLING_READY',
    description: 'Reorders Player above SpawnAnchor in .tscn scene tree so Player._ready() reads uninitialized sibling state on tick 0.',
    mutate(project) {
      const next = structuredClone(project);
      const tscn = next.files['scenes/main.tscn'];
      const spawnRx = /\[node name="SpawnAnchor"[^\]]*\][\s\S]*?(?=\n\[(?:node|connection)\b|$)/;
      const playerRx = /\[node name="Player"[^\]]*\][\s\S]*?(?=\n\[(?:node|connection)\b|$)/;
      const spawnMatch = tscn.match(spawnRx);
      const playerMatch = tscn.match(playerRx);
      if (spawnMatch && playerMatch) {
        const placeholder = '__WS_SPAWN_PLACEHOLDER__';
        next.files['scenes/main.tscn'] = tscn
          .replace(spawnRx, placeholder)
          .replace(playerRx, spawnMatch[0].trimEnd())
          .replace(placeholder, playerMatch[0].trimEnd());
      }
      return next;
    },
  },
]);

export function applyMutateAndFixup(baseProject, operatorId, opts = {}) {
  const op = SIX_COUNTERFACTUAL_OPERATORS.find((o) => o.id === operatorId);
  if (!op) {
    throw new Error(`Unknown counterfactual operator '${operatorId}'`);
  }
  const rawMutant = op.mutate(baseProject, opts);
  const fixed = fixupMutatedProjectSchema(rawMutant);
  return {
    operator_id: op.id,
    fault_class: op.faultClass,
    requirement_id: op.requirementId,
    mutated_project: fixed.project,
    fixes_applied: fixed.fixes_applied,
    boot_ok: fixed.boot_ok,
    boot_exit_code: fixed.boot_exit_code,
    schema_errors: fixed.schema_errors,
  };
}

function parseSimSpecFromProject(project) {
  const files = project.files || {};
  const tscn = files['scenes/main.tscn'] || '';
  const gd = files['scripts/controller.gd'] || '';
  const bp = files['data/sector_blueprint.json'] ? JSON.parse(files['data/sector_blueprint.json']) : null;

  const nodeNamesInOrder = [...tscn.matchAll(/^\[node\s+name="([^"]+)"/gm)].map((m) => m[1]);
  const spawnIdx = nodeNamesInOrder.indexOf('SpawnAnchor');
  const playerIdx = nodeNamesInOrder.indexOf('Player');
  const initOrderFault = spawnIdx !== -1 && playerIdx !== -1 && playerIdx < spawnIdx;

  const floorBlock = (tscn.match(/\[node name="FloorSlab"[\s\S]*?(?=\n\[|$)/) || [''])[0];
  const playerBlock = (tscn.match(/\[node name="Player"[\s\S]*?(?=\n\[|$)/) || [''])[0];
  const gateBlock = (tscn.match(/\[node name="ContraptionGate"[\s\S]*?(?=\n\[|$)/) || [''])[0];
  const goalBlock = (tscn.match(/\[node name="GoalCrystal"[\s\S]*?(?=\n\[|$)/) || [''])[0];

  const floorLayer = Number((floorBlock.match(/collision_layer\s*=\s*(\d+)/) || [0, 1])[1]);
  const slabThickness = Number((floorBlock.match(/slab_thickness\s*=\s*([\d.]+)/) || [0, 0.3])[1]);
  const playerMask = Number((playerBlock.match(/collision_mask\s*=\s*(\d+)/) || [0, 1])[1]);
  const gateX = Number((gateBlock.match(/gate_x\s*=\s*([\d.]+)/) || [0, 3.0])[1]);
  const goalX = Number((goalBlock.match(/goal_x\s*=\s*([\d.]+)/) || [0, 6.0])[1]);

  const hasGoalSignalConn = /\[connection\s+signal="body_entered"\s+from="GoalCrystal"\s+to="Player"/.test(tscn);
  const moveSpeed = Number((gd.match(/move_speed:\s*float\s*=\s*([\d.]+)/) || [0, 4.5])[1]);
  const gravityAccel = Number((gd.match(/gravity_accel:\s*float\s*=\s*([\d.]+)/) || [0, 9.8])[1]);
  const gravityScale = Number((gd.match(/gravity_scale:\s*float\s*=\s*([\d.]+)/) || [0, 1.0])[1]);
  const usesDeltaX = /move_speed\s*\*\s*delta\b/.test(gd);
  const gateFsmTarget = (gd.match(/gate_fsm_target:\s*String\s*=\s*"([^"]+)"/) || [0, 'OPEN'])[1];

  let navConnected = true;
  let chasmEdgeX = Infinity;
  if (bp && Array.isArray(bp.sectors) && bp.sectors.length >= 2) {
    const s0 = bp.sectors[0];
    const s1 = bp.sectors[1];
    const dist = Math.hypot((s1.socket_xz?.[0] || 0) - (s0.socket_xz?.[0] || 0), (s1.socket_xz?.[1] || 0) - (s0.socket_xz?.[1] || 0));
    if (!s0.nav_linked_to || dist > 6.0) {
      navConnected = false;
      chasmEdgeX = 2.25;
    }
  }

  return {
    initOrderFault,
    floorSolid: (floorLayer & playerMask) !== 0,
    slabThickness,
    gateX,
    goalX,
    hasGoalSignalConn,
    moveSpeed,
    gravityAccel,
    gravityScale,
    usesDeltaX,
    gateOpens: gateFsmTarget === 'OPEN',
    navConnected,
    chasmEdgeX,
  };
}

/**
 * Deterministic 180-tick 3D kinematic & collision evaluator (`evaluateProject180Ticks`).
 * Parses `.tscn` + `.gd` + `sector_blueprint.json` directly, executes `60 Hz` and `240 Hz`
 * trajectories with `verifySweptBox3dCcd`, enforces Rule 5 anti-triviality invariants, and
 * emits a `<450`-token 4D symbolic kinematic delta trace on any behavioral failure.
 */
export function evaluateProject180Ticks(project, { ticks = 180 } = {}) {
  const boot = validateProjectCompileAndSchema(project);
  const spec = parseSimSpecFromProject(project);

  const runRate = (hz) => {
    const dt = 1 / hz;
    const totalSteps = Math.round((ticks / 60) * hz);
    const sampleStride = Math.max(1, Math.round(hz / 60));
    let x = spec.initOrderFault ? Number.NaN : 0;
    let y = 0;
    let z = 0;
    let vx = 0;
    let vy = 0;
    let score = 0;
    let goalCollected = false;
    let faultTick = -1;
    let faultReason = null;
    let tunnelCount = 0;
    const frames = [];

    // Initial tick 0
    const initNaN = Number.isNaN(x);
    if (initNaN) {
      x = 0; // fallback stale zero origin with recorded C5 init fault
      faultTick = 0;
      faultReason = 'C5_SAME_TICK_INIT_ORDER';
    }
    frames.push({ tick: 0, x, y, z, vx: 0, vy: 0, vz: 0, grounded: spec.floorSolid, collisions: spec.floorSolid ? ['FloorSlab'] : [], score: 0, fault: initNaN ? faultReason : null });

    const floorCollider = {
      id: 'FloorSlab',
      center: [6.0, -spec.slabThickness * 0.5, 0],
      size: [30.0, spec.slabThickness, 6.0],
    };

    for (let step = 1; step <= totalSteps; step++) {
      const prevPos = [x, y, z];
      const stepDx = spec.usesDeltaX ? spec.moveSpeed * dt : spec.moveSpeed * (1 / 60);
      vx = stepDx / dt;

      let blockedByWall = false;
      if (!spec.navConnected && x + stepDx >= spec.chasmEdgeX) {
        x = spec.chasmEdgeX;
        vx = 0;
        blockedByWall = true;
      } else if (!spec.gateOpens && x + stepDx >= spec.gateX - 0.35) {
        x = spec.gateX - 0.35;
        vx = 0;
        blockedByWall = true;
      } else {
        x += stepDx;
      }

      if (spec.floorSolid) {
        if (spec.gravityScale <= 0) {
          // Zero gravity scale / zero mass floating drift upward from micro-impulse
          vy = 0.6;
          y += vy * dt;
        } else {
          vy -= spec.gravityAccel * spec.gravityScale * dt;
          const nextY = y + vy * dt;
          const ccd = verifySweptBox3dCcd({
            body: { halfExtents: [0.35, 0.5, 0.35] },
            p_t: [prevPos[0], prevPos[1] + 0.5, prevPos[2]],
            p_next: [x, nextY + 0.5, z],
            colliders: [floorCollider],
            dt,
          });
          if (ccd.swept_hit || nextY <= 0) {
            y = 0;
            vy = 0;
          } else {
            y = nextY;
          }
        }
      } else {
        // Collision mask mismatch -> falls right through FloorSlab!
        vy -= spec.gravityAccel * Math.max(1.0, spec.gravityScale) * dt;
        y += vy * dt;
      }

      const grounded = spec.floorSolid && Math.abs(y) <= 1e-4 && spec.gravityScale > 0;
      const collisions = [];
      if (grounded) collisions.push('FloorSlab');
      if (blockedByWall) collisions.push(!spec.navConnected ? 'ChasmBoundary' : 'ContraptionGate');

      if (!goalCollected && grounded && Math.abs(x - spec.goalX) <= 0.6) {
        collisions.push('GoalCrystal');
        if (spec.hasGoalSignalConn) {
          goalCollected = true;
          score += 10;
        } else if (faultTick < 0) {
          faultTick = Math.round(step / sampleStride);
          faultReason = 'C4_DEAD_SIGNAL';
        }
      }

      if (step % sampleStride === 0) {
        const tickIdx = Math.round(step / sampleStride);
        if (faultTick < 0) {
          if (y < -2.0) {
            faultTick = tickIdx;
            faultReason = 'C1_COLLISION_MASK_MISMATCH';
          } else if (blockedByWall && tickIdx >= 45) {
            faultTick = tickIdx;
            faultReason = !spec.navConnected ? 'C3_SECTOR_SOCKET_SOFTLOCK' : 'C3_FSM_SINK_FREEZE';
          }
        }
        frames.push({
          tick: tickIdx,
          x: roundNum(x, 4),
          y: roundNum(y, 4),
          z: roundNum(z, 4),
          vx: roundNum(vx, 4),
          vy: roundNum(vy, 4),
          vz: 0,
          grounded,
          blocked_by_wall: blockedByWall,
          collisions,
          score,
          fault: faultTick === tickIdx ? faultReason : null,
        });
      }
    }

    return { frames, finalX: x, finalY: y, score, faultTick, faultReason, tunnelCount };
  };

  const sim60 = runRate(60);
  const sim240 = runRate(240);
  const hzDriftM = Math.hypot(sim240.finalX - sim60.finalX, sim240.finalY - sim60.finalY);

  // Per-requirement satisfaction map for TestSuiteBench 1-req-1-mutant isolation audit
  const requirements = {
    REQ_1_SIGNAL_LIVENESS: spec.hasGoalSignalConn,
    REQ_2_COLLISION_GROUNDING_PICKUP: spec.floorSolid,
    REQ_3_SECTOR_TRAVERSAL_CONNECTIVITY: spec.navConnected,
    REQ_4_FSM_CONTRAPTION_PROGRESS: spec.gateOpens,
    REQ_5_REFRESH_INVARIANT_KINEMATICS: hzDriftM <= 0.35 && spec.gravityScale > 0,
    REQ_6_DETERMINISTIC_SIBLING_READY: !spec.initOrderFault,
  };

  const antiTriviality = verifyAntiTrivialityProgress({
    trajectory: sim60.frames,
    score_t0: 0,
    score_t180: sim60.score,
    orphan_node_count: 0,
    ccd_tunnel_count: sim60.tunnelCount,
    hz_60_vs_240_drift_m: hzDriftM,
    contraption_frozen: !spec.gateOpens,
    init_order_fault: spec.initOrderFault,
  });

  const faultCode = sim60.faultReason || (hzDriftM > 0.35 ? 'C2_HZ_TIMESTEP_OR_MASS_DRIFT' : (antiTriviality.violations[0]?.code || 'NONE'));
  const deltaTrace = serialize4dKinematicDeltaTrace(sim60.frames, {
    faultTick: sim60.faultTick >= 0 ? sim60.faultTick : Math.min(sim60.frames.length - 1, 90),
    faultCode,
    targetColliderId: faultCode.includes('SIGNAL') ? 'GoalCrystal' : 'FloorSlab',
  });

  return {
    boot_ok: boot.boot_ok,
    boot_exit_code: boot.boot_exit_code,
    behavioral_ok: boot.boot_ok && antiTriviality.ok,
    killed: boot.boot_ok && !antiTriviality.ok,
    fault_code: faultCode,
    requirements,
    anti_triviality: antiTriviality,
    kinematic_4d_trace: deltaTrace,
  };
}
