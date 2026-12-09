#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Wishsmith AI
// SPDX-License-Identifier: BSD-3-Clause
/**
 * Wishsmith Doubt-Kit — Clean-Room Non-VLM 3D GJK/EPA Geometric Oracle
 * (`AlexanderFabisch/distance3d` BSD-3-Clause math) + Deterministic GDScript Mutation Engine
 * (`kphutt/gdmutant` style) (`godot_mutation/gdmutant_and_gjk_epa_oracle.mjs`)
 *
 * Zero external dependencies, zero frontier AI calls.
 * Provides:
 *   1. Exact 3D GJK closest-distance solver (`gjkDistance3D`) for convex polyhedra, OBBs,
 *      capsules, AABBs, and spheres to `1e-4` precision (detecting floating props & socket gaps).
 *   2. Exact 3D EPA penetration-depth & separating-normal solver (`epaPenetration3D`) for
 *      overlapping convex shapes to `1e-4` precision (detecting mesh interpenetration).
 *   3. Unified `gjkEpaQuery3D(shapeA, shapeB)` returning `{ intersecting, distance, penetration_depth, normal, witness_a, witness_b }`.
 *   4. `generateGdscriptMutants` & `runGdscriptMutationKillHarness`: deterministic GDScript
 *      mutation generator and kill-rate evaluator (`0` LLM calls).
 */
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ============================================================================
// 1. Compact 3D Vector & Matrix Primitives
// ============================================================================

const EPS = 1e-9;

function v3(x = 0, y = 0, z = 0) {
  return [x, y, z];
}
function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function scale(a, s) {
  return [a[0] * s, a[1] * s, a[2] * s];
}
function neg(a) {
  return [-a[0], -a[1], -a[2]];
}
function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}
function normSq(a) {
  return dot(a, a);
}
function norm(a) {
  return Math.sqrt(normSq(a));
}
function normalize(a) {
  const n = norm(a);
  if (n < EPS) return [0, 0, 0];
  return [a[0] / n, a[1] / n, a[2] / n];
}

function mat3FromYawPitchRoll(yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  // R = Ry(yaw) * Rx(pitch) * Rz(roll)
  return [
    [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp],
    [cp * sr, cp * cr, -sp],
    [-sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp],
  ];
}

function mat3MulVec(R, v) {
  return [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
}

function mat3TransposeMulVec(R, v) {
  return [
    R[0][0] * v[0] + R[1][0] * v[1] + R[2][0] * v[2],
    R[0][1] * v[0] + R[1][1] * v[1] + R[2][1] * v[2],
    R[0][2] * v[0] + R[1][2] * v[1] + R[2][2] * v[2],
  ];
}

// ============================================================================
// 2. Convex Shape Support Functions (OBB, AABB, Capsule, Sphere, Polyhedron)
// ============================================================================

export function makeObb(center, halfExtents, { rotation = null, yaw = 0, pitch = 0, roll = 0 } = {}) {
  const R = rotation || mat3FromYawPitchRoll(yaw, pitch, roll);
  return {
    type: 'obb',
    center: [...center],
    halfExtents: [...halfExtents],
    R,
  };
}

export function makeCapsule(p0, p1, radius) {
  return {
    type: 'capsule',
    p0: [...p0],
    p1: [...p1],
    radius: Number(radius),
    center: scale(add(p0, p1), 0.5),
  };
}

export function makePolyhedron(vertices) {
  let cx = 0, cy = 0, cz = 0;
  for (const p of vertices) {
    cx += p[0]; cy += p[1]; cz += p[2];
  }
  const inv = vertices.length > 0 ? 1 / vertices.length : 1;
  return {
    type: 'polyhedron',
    vertices: vertices.map((p) => [...p]),
    center: [cx * inv, cy * inv, cz * inv],
  };
}

export function makeSphere(center, radius) {
  return {
    type: 'sphere',
    center: [...center],
    radius: Number(radius),
  };
}

export function supportPoint(shape, dir) {
  const d = norm(dir) < EPS ? [1, 0, 0] : dir;
  if (shape.type === 'sphere') {
    return add(shape.center, scale(normalize(d), shape.radius));
  }
  if (shape.type === 'obb' || shape.type === 'aabb') {
    const R = shape.R || [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    const localD = mat3TransposeMulVec(R, d);
    const he = shape.halfExtents;
    const localP = [
      localD[0] >= 0 ? he[0] : -he[0],
      localD[1] >= 0 ? he[1] : -he[1],
      localD[2] >= 0 ? he[2] : -he[2],
    ];
    return add(shape.center, mat3MulVec(R, localP));
  }
  if (shape.type === 'capsule') {
    const endPt = dot(shape.p0, d) >= dot(shape.p1, d) ? shape.p0 : shape.p1;
    return add(endPt, scale(normalize(d), shape.radius));
  }
  if (shape.type === 'polyhedron') {
    let best = shape.vertices[0];
    let bestDot = dot(best, d);
    for (let i = 1; i < shape.vertices.length; i++) {
      const val = dot(shape.vertices[i], d);
      if (val > bestDot) {
        bestDot = val;
        best = shape.vertices[i];
      }
    }
    return [...best];
  }
  throw new Error(`Unsupported convex shape type: ${shape.type}`);
}

function minkowskiSupport(shapeA, shapeB, dir) {
  const a = supportPoint(shapeA, dir);
  const b = supportPoint(shapeB, neg(dir));
  return { p: sub(a, b), a, b };
}

// ============================================================================
// 3. Closest Point on Simplex (1, 2, 3, 4 vertices) — Distance3D / Ericson
// ============================================================================

function closestPointOnSegment(s0, s1) {
  const a = s0.p, b = s1.p;
  const ab = sub(b, a);
  const lenSq = normSq(ab);
  if (lenSq < EPS) {
    return { simplex: [s0], weights: [1], closest: a };
  }
  const t = -dot(a, ab) / lenSq;
  if (t <= 0) return { simplex: [s0], weights: [1], closest: a };
  if (t >= 1) return { simplex: [s1], weights: [1], closest: b };
  const closest = add(a, scale(ab, t));
  return { simplex: [s0, s1], weights: [1 - t, t], closest };
}

function closestPointOnTriangle(s0, s1, s2) {
  const a = s0.p, b = s1.p, c = s2.p;
  const ab = sub(b, a);
  const ac = sub(c, a);
  const ao = neg(a);

  const d1 = dot(ab, ao);
  const d2 = dot(ac, ao);
  if (d1 <= 0 && d2 <= 0) return { simplex: [s0], weights: [1], closest: a };

  const bo = neg(b);
  const d3 = dot(ab, bo);
  const d4 = dot(ac, bo);
  if (d3 >= 0 && d4 <= d3) return { simplex: [s1], weights: [1], closest: b };

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return { simplex: [s0, s1], weights: [1 - v, v], closest: add(a, scale(ab, v)) };
  }

  const co = neg(c);
  const d5 = dot(ab, co);
  const d6 = dot(ac, co);
  if (d6 >= 0 && d5 <= d6) return { simplex: [s2], weights: [1], closest: c };

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return { simplex: [s0, s2], weights: [1 - w, w], closest: add(a, scale(ac, w)) };
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
    const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
    const bc = sub(c, b);
    return { simplex: [s1, s2], weights: [1 - w, w], closest: add(b, scale(bc, w)) };
  }

  const denom = 1.0 / (va + vb + vc);
  const v = vb * denom;
  const w = vc * denom;
  const u = 1.0 - v - w;
  const closest = add(add(scale(a, u), scale(b, v)), scale(c, w));
  return { simplex: [s0, s1, s2], weights: [u, v, w], closest };
}

function pointOutsideOfPlane(p, a, b, c, d) {
  const n = cross(sub(b, a), sub(c, a));
  const signP = dot(sub(p, a), n);
  const signD = dot(sub(d, a), n);
  if (Math.abs(signD) < EPS) return false;
  return signP * signD < 0;
}

function closestPointOnTetrahedron(s0, s1, s2, s3) {
  const a = s0.p, b = s1.p, c = s2.p, d = s3.p;
  const o = [0, 0, 0];

  const out0 = pointOutsideOfPlane(o, a, b, c, d);
  const out1 = pointOutsideOfPlane(o, a, c, d, b);
  const out2 = pointOutsideOfPlane(o, a, d, b, c);
  const out3 = pointOutsideOfPlane(o, b, d, c, a);

  if (!out0 && !out1 && !out2 && !out3) {
    return { containsOrigin: true, simplex: [s0, s1, s2, s3], weights: [0.25, 0.25, 0.25, 0.25], closest: [0, 0, 0] };
  }

  let best = null;
  let bestDistSq = Infinity;
  const faces = [
    [out0, s0, s1, s2],
    [out1, s0, s2, s3],
    [out2, s0, s3, s1],
    [out3, s1, s3, s2],
  ];
  for (const [isOut, f0, f1, f2] of faces) {
    if (!isOut) continue;
    const cand = closestPointOnTriangle(f0, f1, f2);
    const dSq = normSq(cand.closest);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = cand;
    }
  }
  return best || { containsOrigin: true, simplex: [s0, s1, s2, s3], weights: [0.25, 0.25, 0.25, 0.25], closest: [0, 0, 0] };
}

function reduceSimplex(simplex) {
  if (simplex.length === 1) {
    return { containsOrigin: normSq(simplex[0].p) < 1e-12, simplex, weights: [1], closest: simplex[0].p };
  }
  if (simplex.length === 2) {
    const r = closestPointOnSegment(simplex[0], simplex[1]);
    return { containsOrigin: normSq(r.closest) < 1e-12, ...r };
  }
  if (simplex.length === 3) {
    const r = closestPointOnTriangle(simplex[0], simplex[1], simplex[2]);
    return { containsOrigin: normSq(r.closest) < 1e-12, ...r };
  }
  return closestPointOnTetrahedron(simplex[0], simplex[1], simplex[2], simplex[3]);
}

// ============================================================================
// 4. 3D GJK Distance Solver (`gjkDistance3D`)
// ============================================================================

export function gjkDistance3D(shapeA, shapeB, { maxIter = 64, tol = 1e-7 } = {}) {
  let dir = sub(shapeB.center || [0, 0, 0], shapeA.center || [0, 0, 0]);
  if (normSq(dir) < EPS) dir = [1, 0, 0];

  const first = minkowskiSupport(shapeA, shapeB, dir);
  let simplex = [first];
  let weights = [1];
  let closest = first.p;

  for (let iter = 0; iter < maxIter; iter++) {
    const red = reduceSimplex(simplex);
    simplex = red.simplex;
    weights = red.weights;
    closest = red.closest;

    if (red.containsOrigin || normSq(closest) < 1e-12) {
      return {
        intersecting: true,
        distance: 0,
        simplex,
        iterations: iter + 1,
      };
    }

    const searchDir = neg(closest);
    const nextPt = minkowskiSupport(shapeA, shapeB, searchDir);

    // Convergence check: no further progress toward origin along searchDir
    const progress = dot(nextPt.p, searchDir) - dot(closest, searchDir);
    if (progress <= tol * norm(searchDir) + 1e-12) {
      break;
    }

    // Duplicate vertex guard
    if (simplex.some((s) => normSq(sub(s.p, nextPt.p)) < 1e-12)) {
      break;
    }

    simplex.push(nextPt);
  }

  let witnessA = [0, 0, 0];
  let witnessB = [0, 0, 0];
  for (let i = 0; i < simplex.length; i++) {
    witnessA = add(witnessA, scale(simplex[i].a, weights[i]));
    witnessB = add(witnessB, scale(simplex[i].b, weights[i]));
  }
  const dist = norm(sub(witnessA, witnessB));
  const normal = dist > EPS ? normalize(sub(witnessB, witnessA)) : [0, 1, 0];

  return {
    intersecting: dist <= 1e-6,
    distance: Number(dist.toFixed(6)),
    normal: normal.map((c) => Number(c.toFixed(6))),
    witness_a: witnessA.map((c) => Number(c.toFixed(6))),
    witness_b: witnessB.map((c) => Number(c.toFixed(6))),
    simplex,
  };
}

// ============================================================================
// 5. 3D EPA Penetration Depth & Separating Normal Solver (`epaPenetration3D`)
// ============================================================================

function buildFace(verts, i0, i1, i2) {
  const a = verts[i0].p, b = verts[i1].p, c = verts[i2].p;
  let n = cross(sub(b, a), sub(c, a));
  const len = norm(n);
  if (len < 1e-12) return null;
  n = scale(n, 1 / len);
  let dist = dot(n, a);
  if (dist < 0) {
    // Flip winding so normal points outward from origin
    n = neg(n);
    dist = -dist;
    return { idx: [i0, i2, i1], normal: n, dist };
  }
  return { idx: [i0, i1, i2], normal: n, dist };
}

function inflateSimplexToTetrahedron(shapeA, shapeB, simplex) {
  const verts = [...simplex];
  const basisDirs = [
    [1, 0, 0], [-1, 0, 0],
    [0, 1, 0], [0, -1, 0],
    [0, 0, 1], [0, 0, -1],
  ];

  // Ensure at least 2 distinct points
  for (const d of basisDirs) {
    if (verts.length >= 2) break;
    const s = minkowskiSupport(shapeA, shapeB, d);
    if (verts.every((v) => normSq(sub(v.p, s.p)) > 1e-9)) verts.push(s);
  }

  // Ensure 3 non-collinear points
  if (verts.length === 2) {
    const ab = sub(verts[1].p, verts[0].p);
    const axis = Math.abs(ab[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
    const perp = cross(ab, axis);
    for (const d of [perp, neg(perp), ...basisDirs]) {
      const s = minkowskiSupport(shapeA, shapeB, d);
      if (norm(cross(sub(verts[1].p, verts[0].p), sub(s.p, verts[0].p))) > 1e-7) {
        verts.push(s);
        break;
      }
    }
  }

  // Ensure 4 non-coplanar points
  if (verts.length === 3) {
    const n = cross(sub(verts[1].p, verts[0].p), sub(verts[2].p, verts[0].p));
    for (const d of [n, neg(n), ...basisDirs]) {
      const s = minkowskiSupport(shapeA, shapeB, d);
      const vol = Math.abs(dot(sub(s.p, verts[0].p), n));
      if (vol > 1e-7) {
        verts.push(s);
        break;
      }
    }
  }

  return verts.slice(0, 4);
}

export function epaPenetration3D(shapeA, shapeB, initialSimplex, { maxIter = 64, tol = 1e-5 } = {}) {
  const verts = inflateSimplexToTetrahedron(shapeA, shapeB, initialSimplex);
  if (verts.length < 4) {
    return { depth: 0, normal: [0, 1, 0], converged: false };
  }

  // Orient tetrahedron faces outward using centroid
  const centroid = scale(add(add(verts[0].p, verts[1].p), add(verts[2].p, verts[3].p)), 0.25);
  const faceTuples = [
    [0, 1, 2],
    [0, 3, 1],
    [0, 2, 3],
    [1, 3, 2],
  ];
  let faces = [];
  for (const [i0, i1, i2] of faceTuples) {
    const a = verts[i0].p, b = verts[i1].p, c = verts[i2].p;
    let n = cross(sub(b, a), sub(c, a));
    const len = norm(n);
    if (len < 1e-12) continue;
    n = scale(n, 1 / len);
    let idx = [i0, i1, i2];
    if (dot(n, sub(a, centroid)) < 0) {
      n = neg(n);
      idx = [i0, i2, i1];
    }
    const dist = dot(n, verts[idx[0]].p);
    faces.push({ idx, normal: n, dist });
  }

  let bestFace = faces[0];
  for (let iter = 0; iter < maxIter; iter++) {
    let minIdx = 0;
    for (let i = 1; i < faces.length; i++) {
      if (faces[i].dist < faces[minIdx].dist) minIdx = i;
    }
    bestFace = faces[minIdx];

    const support = minkowskiSupport(shapeA, shapeB, bestFace.normal);
    const sDist = dot(support.p, bestFace.normal);

    if (sDist - bestFace.dist < tol) {
      return {
        depth: Number(Math.max(0, bestFace.dist).toFixed(6)),
        normal: bestFace.normal.map((c) => Number(c.toFixed(6))),
        converged: true,
        iterations: iter + 1,
      };
    }

    const newVertIdx = verts.length;
    verts.push(support);

    // Find all faces visible from new support point and collect horizon edges
    const keptFaces = [];
    const looseEdges = [];
    const addEdge = (u, v) => {
      // If reverse edge (v, u) is already in looseEdges, cancel both (shared internal edge)
      const revIdx = looseEdges.findIndex((e) => e[0] === v && e[1] === u);
      if (revIdx !== -1) {
        looseEdges.splice(revIdx, 1);
      } else {
        looseEdges.push([u, v]);
      }
    };

    for (const f of faces) {
      if (dot(f.normal, sub(support.p, verts[f.idx[0]].p)) > 1e-8) {
        addEdge(f.idx[0], f.idx[1]);
        addEdge(f.idx[1], f.idx[2]);
        addEdge(f.idx[2], f.idx[0]);
      } else {
        keptFaces.push(f);
      }
    }

    for (const [u, v] of looseEdges) {
      const nf = buildFace(verts, u, v, newVertIdx);
      if (nf) keptFaces.push(nf);
    }

    if (keptFaces.length === 0) break;
    faces = keptFaces;
  }

  return {
    depth: Number(Math.max(0, bestFace.dist).toFixed(6)),
    normal: bestFace.normal.map((c) => Number(c.toFixed(6))),
    converged: false,
  };
}

/**
 * Unified 3D GJK + EPA geometric oracle for floating props & mesh interpenetration.
 */
export function gjkEpaQuery3D(shapeA, shapeB) {
  const gjk = gjkDistance3D(shapeA, shapeB);
  if (!gjk.intersecting) {
    return {
      intersecting: false,
      floating_gap_m: gjk.distance,
      penetration_depth_m: 0,
      normal: gjk.normal,
      witness_a: gjk.witness_a,
      witness_b: gjk.witness_b,
    };
  }
  const epa = epaPenetration3D(shapeA, shapeB, gjk.simplex);
  return {
    intersecting: true,
    floating_gap_m: 0,
    penetration_depth_m: epa.depth,
    normal: epa.normal,
    converged: epa.converged,
  };
}

// ============================================================================
// 6. Clean-Room GDScript Deterministic AST Mutant Generator & Killer (`gdmutant` style)
// ============================================================================

const GDSCRIPT_MUTATION_RULES = [
  { id: 'REL_GT_TO_LT', rx: /(\b[A-Za-z_][A-Za-z0-9_.]*\s*)>(\s*[A-Za-z0-9_.-]+)/g, replace: '$1<$2' },
  { id: 'REL_GTE_TO_LT', rx: /(\b[A-Za-z_][A-Za-z0-9_.]*\s*)>=(\s*[A-Za-z0-9_.-]+)/g, replace: '$1<$2' },
  { id: 'REL_EQ_TO_NEQ', rx: /(\b[A-Za-z_][A-Za-z0-9_.]*\s*)==(\s*[A-Za-z0-9_.-]+)/g, replace: '$1!=$2' },
  { id: 'ARITH_PLUS_EQ_TO_MINUS_EQ', rx: /(\+=)/g, replace: '-=' },
  { id: 'ARITH_MINUS_EQ_TO_PLUS_EQ', rx: /(-=)/g, replace: '+=' },
  { id: 'BOOL_TRUE_TO_FALSE', rx: /\btrue\b/g, replace: 'false' },
  { id: 'DT_UNSCALED_CONST', rx: /\*\s*delta\b/g, replace: '* 0.0166667' },
  { id: 'GRAVITY_SCALE_ZERO', rx: /(var\s+gravity_scale\s*:\s*float\s*=\s*)1\.0\b/g, replace: '${1}0.0' },
  { id: 'DROP_MOVE_AND_SLIDE', rx: /^([ \t]*)move_and_slide\(\)/gm, replace: '$1pass # MUTANT_DROP_MOVE_AND_SLIDE' },
];

/**
 * Deterministically generates single-site GDScript mutants from source text (`0` LLM calls).
 */
export function generateGdscriptMutants(gdSource, { maxMutants = 32 } = {}) {
  const src = String(gdSource || '');
  const lines = src.split(/\r?\n/);
  const mutants = [];

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('extends ') || trimmed.startsWith('func ')) {
      continue;
    }
    for (const rule of GDSCRIPT_MUTATION_RULES) {
      const rx = new RegExp(rule.rx.source, rule.rx.flags.replace('g', ''));
      if (rx.test(line)) {
        const mutatedLine = line.replace(rx, rule.replace);
        if (mutatedLine !== line) {
          const nextLines = [...lines];
          nextLines[lineIdx] = mutatedLine;
          mutants.push({
            id: `GDM_${String(mutants.length + 1).padStart(2, '0')}_${rule.id}_L${lineIdx + 1}`,
            rule: rule.id,
            line: lineIdx + 1,
            original_line: line,
            mutated_line: mutatedLine,
            source: nextLines.join('\n'),
          });
          if (mutants.length >= maxMutants) return mutants;
        }
      }
    }
  }
  return mutants;
}

/**
 * Evaluates deterministic mutant kill rate against a caller-supplied oracle predicate `oracleFn(source) -> boolean`.
 * A mutant is "killed" when `oracleFn(mutant.source) === false` (while `oracleFn(baseSource) === true`).
 */
export function runGdscriptMutationKillHarness(gdSource, oracleFn, opts = {}) {
  const basePass = Boolean(oracleFn(gdSource));
  const mutants = generateGdscriptMutants(gdSource, opts);
  const survivors = [];
  let killed = 0;

  for (const m of mutants) {
    const passed = Boolean(oracleFn(m.source));
    if (!passed) {
      killed++;
    } else {
      survivors.push({ id: m.id, rule: m.rule, line: m.line, mutated_line: m.mutated_line });
    }
  }

  const killRatePct = mutants.length > 0 ? Number(((killed / mutants.length) * 100).toFixed(2)) : 100;
  return {
    ok: basePass && survivors.length === 0,
    base_passed: basePass,
    mutants_generated: mutants.length,
    mutants_killed: killed,
    survivors,
    kill_rate_pct: killRatePct,
  };
}

// ============================================================================
// 7. Self-Test (`--self-test`)
// ============================================================================

export function runSelfTest() {
  // 1. GJK Separated Distance: Floating prop above floor slab (exact 0.35m gap)
  const floorObb = makeObb([0, -0.15, 0], [10, 0.15, 10]); // top surface at y = 0.0
  const floatingCrate = makeObb([2, 0.85, 0], [0.5, 0.5, 0.5]); // bottom at y = 0.35
  const gapRes = gjkEpaQuery3D(floorObb, floatingCrate);
  assert.equal(gapRes.intersecting, false);
  assert.ok(Math.abs(gapRes.floating_gap_m - 0.35) < 1e-4, `Expected 0.35m gap, got ${gapRes.floating_gap_m}`);

  // 2. GJK Separated Distance: Rotated OBB vs Capsule
  const rotObb = makeObb([0, 0, 0], [1, 1, 1], { yaw: Math.PI / 4 }); // max x extent = sqrt(2) ~= 1.414214
  const capsule = makeCapsule([3.0, -0.5, 0], [3.0, 0.5, 0], 0.5); // min x = 2.5
  const expectedCapGap = 2.5 - Math.SQRT2; // 1.085786
  const capGapRes = gjkEpaQuery3D(rotObb, capsule);
  assert.equal(capGapRes.intersecting, false);
  assert.ok(Math.abs(capGapRes.floating_gap_m - expectedCapGap) < 1e-4, `Expected ${expectedCapGap}, got ${capGapRes.floating_gap_m}`);

  // 3. EPA Penetration Depth & Normal: Overlapping OBBs (penetration 0.25m along +X)
  const boxA = makeObb([0, 0, 0], [1, 1, 1]);
  const boxB = makeObb([1.75, 0, 0], [1, 1, 1]);
  const penRes = gjkEpaQuery3D(boxA, boxB);
  assert.equal(penRes.intersecting, true);
  assert.ok(Math.abs(penRes.penetration_depth_m - 0.25) < 1e-4, `Expected 0.25m depth, got ${penRes.penetration_depth_m}`);
  assert.ok(Math.abs(Math.abs(penRes.normal[0]) - 1.0) < 1e-3, `Expected X-axis normal, got ${JSON.stringify(penRes.normal)}`);

  // 4. EPA Penetration Depth: Convex Polyhedron (cube) vs Sphere
  const cubeVerts = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) cubeVerts.push([x, y, z]);
  const poly = makePolyhedron(cubeVerts);
  const sphere = makeSphere([0, 1.3, 0], 0.5); // penetrates top face y=1 by 0.2m
  const polyPen = gjkEpaQuery3D(poly, sphere);
  assert.equal(polyPen.intersecting, true);
  assert.ok(Math.abs(polyPen.penetration_depth_m - 0.2) < 1e-4, `Expected 0.2m depth, got ${polyPen.penetration_depth_m}`);
  assert.ok(Math.abs(Math.abs(polyPen.normal[1]) - 1.0) < 1e-3, `Expected Y-axis normal, got ${JSON.stringify(polyPen.normal)}`);

  // 5. GDScript Mutant Generator + Killer (`100%` kill rate, 0 LLM calls)
  const sampleGd = [
    'extends CharacterBody3D',
    'var move_speed: float = 4.5',
    'var gravity_accel: float = 9.8',
    'var gravity_scale: float = 1.0',
    'var grounded_ready: bool = true',
    'var score: int = 0',
    'func _physics_process(delta: float) -> void:',
    '    var step_x: float = move_speed * delta',
    '    velocity.y -= gravity_accel * gravity_scale * delta',
    '    position.x += step_x',
    '    if score > 0:',
    '        velocity.z = 0.0',
    '    move_and_slide()',
  ].join('\n');

  const strictControllerOracle = (src) => {
    if (!/var\s+gravity_scale\s*:\s*float\s*=\s*1\.0\b/.test(src)) return false;
    if (!/var\s+grounded_ready\s*:\s*bool\s*=\s*true\b/.test(src)) return false;
    if (!/move_speed\s*\*\s*delta\b/.test(src)) return false;
    if (!/velocity\.y\s*-=\s*gravity_accel\s*\*\s*gravity_scale\s*\*\s*delta\b/.test(src)) return false;
    if (!/position\.x\s*\+=\s*step_x\b/.test(src)) return false;
    if (!/if\s+score\s*>\s*0\s*:/.test(src)) return false;
    if (!/^\s*move_and_slide\(\)\s*$/m.test(src)) return false;
    return true;
  };

  const mutRes = runGdscriptMutationKillHarness(sampleGd, strictControllerOracle);
  assert.equal(mutRes.ok, true, `Expected 100% mutant kill, survivors: ${JSON.stringify(mutRes.survivors)}`);
  assert.ok(mutRes.mutants_generated >= 7, `Expected >=7 mutants, got ${mutRes.mutants_generated}`);
  assert.equal(mutRes.kill_rate_pct, 100);

  const summary = {
    ok: true,
    module: 'gdmutant_and_gjk_epa_oracle',
    gjk_floating_gap_m: gapRes.floating_gap_m,
    gjk_rotated_obb_capsule_gap_m: capGapRes.floating_gap_m,
    epa_obb_penetration_m: penRes.penetration_depth_m,
    epa_poly_sphere_penetration_m: polyPen.penetration_depth_m,
    gdscript_mutants_generated: mutRes.mutants_generated,
    gdscript_mutants_killed: mutRes.mutants_killed,
    gdscript_kill_rate_pct: mutRes.kill_rate_pct,
  };
  console.log('GDMUTANT_GJK_EPA_SELFTEST_OK', JSON.stringify(summary));
  return summary;
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  if (process.argv.includes('--self-test')) {
    runSelfTest();
  } else {
    runSelfTest();
  }
}
