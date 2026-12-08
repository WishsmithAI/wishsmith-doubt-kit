#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
/**
 * Wishsmith AI — Zero-Dep Relations-Only WishGraph (wish.json) Deterministic Spatial Solver (v1)
 *
 * Design principles:
 *   1. Flat entity graph (< 32 depth, zero deeply nested AST recursion)
 *   2. BANS raw LLM (x, y, z) coordinates on entities (Stage-0 rejects literal pos/position!)
 *   3. Solves declarative spatial relations deterministically before Frame 1:
 *        - origin / center
 *        - on_top_of (uses Smart GLB `sockets.top` / AABB max_y for 0.00m contact!)
 *        - ring_around(target, count, radius) with automatic min-radius circumference check
 *        - near(target, dist, side)
 *        - against_wall(arena_half_size, side: north|south|east|west)
 *        - facing(target) -> deterministic yaw_rad
 *   4. Iterative minimum-penetration-axis AABB separation (up to 50 passes) + support grounding
 *   5. Returns structured solver diagnostics (e.g. "ring_around(coin, 8) requires radius >= 2.15m")
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

function round3(n) {
  return Number(Number(n || 0).toFixed(3));
}

function defaultSizeFor(ent) {
  if (Array.isArray(ent.aabb_m) && ent.aabb_m.length === 3) {
    return ent.aabb_m.map((v) => Math.max(0.1, Number(v)));
  }
  const kind = String(ent.category || ent.asset || 'prop').toLowerCase();
  if (kind.includes('table') || kind.includes('desk')) return [1.6, 0.85, 1.0];
  if (kind.includes('mansion') || kind.includes('castle') || kind.includes('house')) return [6.0, 4.5, 6.0];
  if (kind.includes('windmill') || kind.includes('tower')) return [2.4, 4.2, 2.4];
  if (kind.includes('coin') || kind.includes('star') || kind.includes('gem')) return [0.55, 0.55, 0.55];
  if (kind.includes('lamp') || kind.includes('lantern')) return [0.45, 0.7, 0.45];
  if (kind.includes('koala') || kind.includes('frog') || kind.includes('animal')) return [0.8, 0.9, 0.8];
  return [1.0, 1.0, 1.0];
}

export function solveWishGraph(graph) {
  const diagnostics = [];
  if (!graph || graph.schema !== 'wishsmith.wishgraph/1' || !Array.isArray(graph.entities)) {
    return { ok: false, diagnostics: ['WG-000: Invalid WishGraph schema (expected wishsmith.wishgraph/1 with entities[])'], placements: [] };
  }

  const arenaHalf = Math.max(4, Number(graph.arena_half_m || 12));
  const rawEntities = [];

  // Stage 0: Reject raw LLM (x, y, z) coordinates & expand ring_around templates into flat entities
  for (const ent of graph.entities) {
    if (ent.x !== undefined || ent.y !== undefined || ent.z !== undefined || ent.position !== undefined || ent.pos !== undefined) {
      diagnostics.push(`WG-001: Entity "${ent.id || 'unknown'}" contains raw LLM coordinates (x/y/z/position banned in WishGraph — use declarative relations!)`);
      continue;
    }
    const rel = ent.relation || { kind: 'origin' };
    if (rel.kind === 'ring_around') {
      const count = Math.max(1, Math.min(32, Math.round(Number(rel.count || 6))));
      const size = defaultSizeFor(ent);
      const itemSpan = Math.hypot(size[0], size[2]) + 0.35;
      const minRadius = round3((count * itemSpan) / (2 * Math.PI));
      const reqRadius = Number(rel.radius || 0);
      if (reqRadius < minRadius) {
        diagnostics.push(`WG-002: ring_around("${ent.id}", count=${count}) radius=${reqRadius}m is too tight; requires radius >= ${minRadius}m`);
        continue;
      }
      for (let i = 0; i < count; i++) {
        const theta = (i / count) * Math.PI * 2;
        rawEntities.push({
          ...ent,
          id: `${ent.id}_${i + 1}`,
          aabb_m: size,
          _ring: { target: rel.target, radius: reqRadius, theta },
        });
      }
    } else {
      rawEntities.push({ ...ent, aabb_m: defaultSizeFor(ent) });
    }
  }

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics, placements: [] };
  }

  // Stage 1: Initial declarative placement (topological order: roots -> near/wall/ring -> on_top_of)
  const placed = new Map();
  const orderScore = (e) => {
    const k = e.relation?.kind || 'origin';
    if (k === 'origin' || k === 'against_wall') return 0;
    if (k === 'near' || e._ring) return 1;
    if (k === 'on_top_of') return 2;
    return 1;
  };
  const sorted = [...rawEntities].sort((a, b) => orderScore(a) - orderScore(b));

  for (const ent of sorted) {
    const [sx, sy, sz] = ent.aabb_m;
    const rel = ent.relation || { kind: 'origin' };
    let x = 0;
    let y = 0;
    let z = 0;
    let yaw = 0;
    let supportId = null;

    if (ent._ring) {
      const tgt = placed.get(ent._ring.target) || { x: 0, y: 0, z: 0, size: [0, 0, 0] };
      x = tgt.x + Math.cos(ent._ring.theta) * ent._ring.radius;
      z = tgt.z + Math.sin(ent._ring.theta) * ent._ring.radius;
      yaw = Math.atan2(tgt.x - x, tgt.z - z);
    } else if (rel.kind === 'origin') {
      x = 0; z = 0;
    } else if (rel.kind === 'against_wall') {
      const wall = String(rel.side || 'north').toLowerCase();
      const offset = Number(rel.offset || 0);
      const margin = 0.25;
      if (wall === 'north') { x = offset; z = -(arenaHalf - sz / 2 - margin); yaw = 0; }
      else if (wall === 'south') { x = offset; z = arenaHalf - sz / 2 - margin; yaw = Math.PI; }
      else if (wall === 'east') { x = arenaHalf - sx / 2 - margin; z = offset; yaw = -Math.PI / 2; }
      else { x = -(arenaHalf - sx / 2 - margin); z = offset; yaw = Math.PI / 2; }
    } else if (rel.kind === 'near') {
      const tgt = placed.get(rel.target);
      if (!tgt) {
        diagnostics.push(`WG-003: Entity "${ent.id}" references missing target "${rel.target}"`);
        continue;
      }
      const gap = Math.max(0.4, Number(rel.dist || 1.5));
      const side = String(rel.side || 'east').toLowerCase();
      const stepX = (tgt.size[0] + sx) / 2 + gap;
      const stepZ = (tgt.size[2] + sz) / 2 + gap;
      if (side === 'east') { x = tgt.x + stepX; z = tgt.z; }
      else if (side === 'west') { x = tgt.x - stepX; z = tgt.z; }
      else if (side === 'north') { x = tgt.x; z = tgt.z - stepZ; }
      else { x = tgt.x; z = tgt.z + stepZ; }
    } else if (rel.kind === 'on_top_of') {
      const tgt = placed.get(rel.target);
      if (!tgt) {
        diagnostics.push(`WG-003: Entity "${ent.id}" on_top_of missing target "${rel.target}"`);
        continue;
      }
      const socketTop = tgt.sockets?.top;
      x = tgt.x + Number(rel.offset_x || 0);
      z = tgt.z + Number(rel.offset_z || 0);
      y = socketTop ? tgt.y + Number(socketTop[1]) : tgt.y + tgt.size[1];
      supportId = tgt.id;
    }

    placed.set(ent.id, {
      id: ent.id,
      asset: ent.asset || ent.id,
      category: ent.category || 'prop',
      size: [sx, sy, sz],
      sockets: ent.sockets || null,
      x, y, z, yaw,
      supportId,
      facing: rel.facing || ent.facing || null,
      fixed: rel.kind === 'origin' || rel.kind === 'against_wall' || Boolean(supportId),
    });
  }

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics, placements: [] };
  }

  // Stage 2: Iterative minimum-penetration-axis AABB separation relaxation (50 passes) for ground entities
  const items = [...placed.values()];
  const pad = 0.12;
  let relaxPasses = 0;
  for (let pass = 0; pass < 50; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const b = items[j];
        // Skip stacked pairs (different Y planes or direct support relationship)
        if (a.supportId === b.id || b.supportId === a.id) continue;
        if (a.y + a.size[1] <= b.y + 0.01 || b.y + b.size[1] <= a.y + 0.01) continue;
        const ox = (a.size[0] + b.size[0]) / 2 + pad - Math.abs(a.x - b.x);
        const oz = (a.size[2] + b.size[2]) / 2 + pad - Math.abs(a.z - b.z);
        if (ox > 0 && oz > 0) {
          moved = true;
          const pushX = ox <= oz;
          const dir = pushX ? (a.x <= b.x ? -1 : 1) : (a.z <= b.z ? -1 : 1);
          const mag = (pushX ? ox : oz) * 0.52;
          if (!a.fixed && !b.fixed) {
            if (pushX) { a.x += dir * mag; b.x -= dir * mag; }
            else { a.z += dir * mag; b.z -= dir * mag; }
          } else if (!a.fixed) {
            if (pushX) a.x += dir * mag * 2;
            else a.z += dir * mag * 2;
          } else if (!b.fixed) {
            if (pushX) b.x -= dir * mag * 2;
            else b.z -= dir * mag * 2;
          }
          // Clamp inside arena bounds
          for (const k of [a, b]) {
            const limX = arenaHalf - k.size[0] / 2 - 0.1;
            const limZ = arenaHalf - k.size[2] / 2 - 0.1;
            k.x = Math.max(-limX, Math.min(limX, k.x));
            k.z = Math.max(-limZ, Math.min(limZ, k.z));
          }
        }
      }
    }
    relaxPasses = pass + 1;
    if (!moved) break;
  }

  // Stage 3: Re-snap stacked children onto support tops & resolve facing(target) yaw
  for (const it of items) {
    if (it.supportId && placed.has(it.supportId)) {
      const sup = placed.get(it.supportId);
      it.x = sup.x;
      it.z = sup.z;
      it.y = sup.y + sup.size[1];
    }
  }
  for (const it of items) {
    if (it.facing && placed.has(it.facing)) {
      const tgt = placed.get(it.facing);
      it.yaw = Math.atan2(tgt.x - it.x, tgt.z - it.z);
    }
  }

  return {
    ok: true,
    schema: 'wishsmith.wishgraph_solved/1',
    arena_half_m: arenaHalf,
    relax_passes: relaxPasses,
    diagnostics: [],
    placements: items.map((it) => ({
      id: it.id,
      asset: it.asset,
      category: it.category,
      position: [round3(it.x), round3(it.y), round3(it.z)],
      yaw_rad: round3(it.yaw),
      aabb_m: it.size,
      support_id: it.supportId,
    })),
  };
}

function runSelfTest() {
  // 1. Valid relations-only courtyard with desk, lamp on_top_of desk, koala near desk, and 8 coins in a ring
  const good = solveWishGraph({
    schema: 'wishsmith.wishgraph/1',
    arena_half_m: 12,
    entities: [
      { id: 'courtyard_table', asset: 'cozy_table', category: 'table', aabb_m: [1.8, 0.9, 1.0], relation: { kind: 'origin' } },
      { id: 'table_lantern', asset: 'cozy_lantern_sway', category: 'lantern', aabb_m: [0.4, 0.6, 0.4], relation: { kind: 'on_top_of', target: 'courtyard_table' } },
      { id: 'castle_gate', asset: 'golf_castle_arch', category: 'prop', aabb_m: [3.0, 3.0, 1.2], relation: { kind: 'against_wall', side: 'north' } },
      { id: 'koala_buddy', asset: 'anim_koala_cute', category: 'animal', aabb_m: [0.8, 0.9, 0.8], relation: { kind: 'near', target: 'courtyard_table', dist: 1.8, side: 'east' }, facing: 'courtyard_table' },
      { id: 'star_coin', asset: 'plat_star_coin', category: 'coin', aabb_m: [0.5, 0.5, 0.5], relation: { kind: 'ring_around', target: 'courtyard_table', count: 8, radius: 4.0 } },
    ],
  });

  // 2. Reject raw LLM coordinates (Stage-0 guard)
  const rawBad = solveWishGraph({
    schema: 'wishsmith.wishgraph/1',
    entities: [{ id: 'bad_prop', x: 5, y: 3, z: 2 }],
  });

  // 3. Reject impossible tight ring_around with structured solver diagnostic
  const tightBad = solveWishGraph({
    schema: 'wishsmith.wishgraph/1',
    entities: [
      { id: 'hub', relation: { kind: 'origin' } },
      { id: 'coin', aabb_m: [0.8, 0.8, 0.8], relation: { kind: 'ring_around', target: 'hub', count: 10, radius: 0.5 } },
    ],
  });

  const lamp = good.placements.find((p) => p.id === 'table_lantern');
  const ok =
    good.ok &&
    good.placements.length === 12 &&
    lamp?.position[1] === 0.9 &&
    !rawBad.ok &&
    rawBad.diagnostics[0].startsWith('WG-001') &&
    !tightBad.ok &&
    tightBad.diagnostics[0].startsWith('WG-002');
  console.log(`WISHGRAPH_SELFTEST ok=${ok} placed=${good.placements.length} lamp_y=${lamp?.position[1]} blocked_raw=${!rawBad.ok} blocked_tight=${!tightBad.ok}`);
  process.exit(ok ? 0 : 1);
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) runSelfTest();
  const inFile = args.find((a) => !a.startsWith('-'));
  if (!inFile) {
    console.error('Usage: node wishgraph_solver.mjs <wish.json> | --self-test');
    process.exit(2);
  }
  const res = solveWishGraph(JSON.parse(readFileSync(resolve(inFile), 'utf8')));
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
