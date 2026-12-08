#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectGlbFile } from '../../doubt-kit/float-check/checks/pantry_check.mjs';
import { validateRecipeFile } from '../schema/validator.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..', '..');

function escapeHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function makeCurriculumCard(recipe) {
  const g = recipe.game || {};
  const curr = g.curriculum || {};
  const goals = (curr.learning_goals || []).map((x, i) => `${i + 1}. ${x}`).join('\n');
  const kitKind = recipe.technique_kit?.kind || g.genre_style || 'stations';
  const solutions = [];
  if (recipe.technique_kit?.kind === 'voxel_builder') {
    for (const m of recipe.technique_kit.missions || []) solutions.push(`- **${m.id}:** ${m.prompt} (${JSON.stringify(m.validator)})`);
  } else if (recipe.technique_kit?.kind === 'creature_collector') {
    for (const h of recipe.technique_kit.habitats || []) solutions.push(`- **${h.species_name}:** ${h.clue} -> Token: \`${h.required_token}\``);
  } else if (recipe.technique_kit?.kind === 'cozy_village') {
    for (const s of recipe.technique_kit.mail_route || []) solutions.push(`- **Step ${s.step_order} (${s.event_tag}):** "${s.parcel_text}" -> Deliver to **${s.target_label}**`);
  } else if (recipe.technique_kit?.kind === 'bridge_engineer') {
    for (const sp of recipe.technique_kit.spans || []) solutions.push(`- **${sp.title}:** ${sp.clue} -> Structure: \`${sp.required_material}\``);
  } else if (recipe.technique_kit?.kind === 'garden_alchemy') {
    for (const bd of recipe.technique_kit.beds || []) solutions.push(`- **${bd.plant_name}:** Care sequence -> \`${(bd.care_steps || []).join(' -> ')}\``);
  } else {
    for (const st of curr.stations || []) {
      const ans = (st.choices || [])[st.answer_index] ?? '';
      solutions.push(`- **${st.title}:** ${ans} — ${st.explanation || ''}`);
    }
  }
  return `# Parent Curriculum Card — ${g.title || recipe.id} (Instant Web Build)

- **Age Rating:** \`${g.rating || 'kids_7'}\` · **Grade Band:** ${curr.grade_band || 'Elementary'} · **Runtime:** Zero-Install Offline HTML5 Canvas
- **Subject Focus:** ${curr.subject || 'General'} · **Gameplay Kit:** \`${kitKind}\`
- **Privacy & COPPA-Minimal Guarantee:** 100% static client-side HTML5. Zero accounts, zero ads, zero purchases, zero external CDNs, zero telemetry.

## Learning Goals
${goals}

## Controls (Keyboard)
- **Move:** \`WASD\` or Arrow Keys
- **Primary Action (Place / Toss / Deliver / Build / Tend):** \`E\` or \`Space\`
- **Select Pigment / Token / Structure / Tool:** \`1\`, \`2\`, \`3\`
- **Remove Voxel Block (Quarry):** \`Q\`
- **Visit Indoor Study Room / Nook / Workshop:** \`R\`

## Parent Solution Key
${solutions.join('\n')}
`;
}

function makeWebIndexHtml(recipe) {
  const title = escapeHtml(recipe.game?.title || recipe.id);
  const isKidSafe = String(recipe.game?.rating || '').startsWith('kids_');
  const kidMeta = isKidSafe ? '\n  <meta name="wishsmith-kid-safe" content="true" />' : '';
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />${kidMeta}
  <title>${title} — Wishsmith Instant Web Build</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #0f172a; font-family: system-ui, -apple-system, Segoe UI, sans-serif; color: #f8fafc; }
    canvas { display: block; width: 1280px; height: 720px; }
    #hud-title { position: fixed; top: 14px; left: 18px; max-width: 820px; background: rgba(15, 23, 42, 0.86); border: 2px solid rgba(56, 189, 248, 0.65); border-radius: 12px; padding: 8px 16px; }
    #hud-title .main { font-size: 19px; font-weight: 700; color: #fef9c3; }
    #hud-title .sub { font-size: 13px; color: #bae6fd; margin-top: 2px; }
    #hud-progress { position: fixed; top: 14px; right: 18px; background: rgba(15, 23, 42, 0.86); border: 2px solid rgba(251, 191, 36, 0.8); border-radius: 12px; padding: 10px 18px; font-size: 18px; font-weight: 700; color: #fde047; }
    #hud-hint { position: fixed; bottom: 14px; left: 160px; right: 160px; text-align: center; background: rgba(15, 23, 42, 0.84); border-radius: 10px; padding: 9px 16px; font-size: 15px; color: #f1f5f9; }
  </style>
</head>
<body>
  <canvas id="game-canvas" width="1280" height="720"></canvas>
  <div id="hud-title" data-hud="true"><div class="main" id="title-main">${title}</div><div class="sub" id="title-sub"></div></div>
  <div id="hud-progress" data-hud="true">Goals: 0 / 3</div>
  <div id="hud-hint" data-hud="true">WASD / Arrows: Move · 1-3: Select · E / Space: Interact · R: Toggle Room</div>
  <script src="./recipe_data.js"></script>
  <script src="./engine.js"></script>
</body>
</html>
`;
}

function makeWebEngineJs() {
  return `(() => {
  const RECIPE = window.__WISHSMITH_RECIPE__;
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const titleMain = document.getElementById('title-main');
  const titleSub = document.getElementById('title-sub');
  const progEl = document.getElementById('hud-progress');
  const hintEl = document.getElementById('hud-hint');

  const town = (RECIPE.towns && RECIPE.towns[0]) || { name: 'Plaza', ground_color: '#5E9E56', sky_top: '#4EA8DE', sky_horizon: '#CAF0F8', landmarks: [] };
  const room = (RECIPE.rooms && RECIPE.rooms[0]) || { name: 'Study Room', wall_color: '#EAE2B7', floor_color: '#8D99AE', props: [] };
  const roomProps = (room.props || []).map((p) => ({ ...p }));
  const kitCfg = RECIPE.technique_kit || null;
  const kitKind = kitCfg ? kitCfg.kind : 'stations';
  const hasCustomObelisk = Boolean(RECIPE.custom_assets && RECIPE.custom_assets.quarry_block);

  // World-to-screen mapping (clean 2.5D top-tilted projection centered on plaza; horizon at y=126)
  const SCALE = 27;
  const SCALE_Z = 15.2;
  const ORIGIN_X = 640;
  const ORIGIN_Y = 480;
  function toScreen(wx, wz) {
    return { x: ORIGIN_X + wx * SCALE, y: ORIGIN_Y + wz * SCALE_Z };
  }

  // Player & NPCs
  const playerCfg = (RECIPE.chars || []).find((c) => c.role === 'player') || { name: 'Hero', palette: { primary: '#3A86FF', secondary: '#FFD166', accent: '#264653' }, spawn: [0, 0, 4], speed_mps: 6 };
  const npcs = (RECIPE.chars || []).filter((c) => c.role !== 'player').map((c) => ({
    ...c,
    x: (c.spawn && c.spawn[0]) || 2,
    z: (c.spawn && c.spawn[2]) || 0,
  }));

  const player = {
    x: (playerCfg.spawn && playerCfg.spawn[0]) || 0,
    z: (playerCfg.spawn && playerCfg.spawn[2]) || 4,
    speed: Math.max(4.5, Number(playerCfg.speed_mps || 6.0)),
    palette: playerCfg.palette || { primary: '#3A86FF', secondary: '#FFD166', accent: '#264653' },
    inRoom: false,
    carrying: false,
    activeChoice: 0,
  };

  // Technique Kit Runtime State
  const state = {
    done: 0,
    total: 3,
    hint: '',
    // voxel_builder
    voxelMissionIdx: 0,
    voxels: new Map(), // "gx,gz" -> { paletteId, hex }
    // creature_collector
    befriended: new Set(),
    flyingOrbs: [],
    // cozy_village
    mailIdx: 0,
    // bridge_engineer
    builtSpans: new Set(),
    // garden_alchemy
    bedStages: new Map(),
    // legacy stations
    solvedStations: new Set(),
  };

  if (kitKind === 'voxel_builder') state.total = (kitCfg.missions || []).length;
  else if (kitKind === 'creature_collector') state.total = (kitCfg.habitats || []).length;
  else if (kitKind === 'cozy_village') state.total = (kitCfg.mail_route || []).length;
  else if (kitKind === 'bridge_engineer') state.total = (kitCfg.spans || []).length;
  else if (kitKind === 'garden_alchemy') state.total = (kitCfg.beds || []).length;
  else state.total = ((RECIPE.game && RECIPE.game.curriculum && RECIPE.game.curriculum.stations) || []).length;

  function setHint(msg) {
    state.hint = msg;
    hintEl.textContent = msg;
  }

  function refreshHud() {
    const place = player.inRoom ? (room.name || 'Study Room') : (town.name || 'Town Plaza');
    titleMain.textContent = (RECIPE.game?.title || RECIPE.id) + ' — ' + place;
    const unitMap = { voxel_builder: 'Builds', creature_collector: 'Album', cozy_village: 'Deliveries', bridge_engineer: 'Bridges', garden_alchemy: 'Blooms', stations: 'Stations' };
    progEl.textContent = (unitMap[kitKind] || 'Goals') + ': ' + state.done + ' / ' + state.total;

    if (state.done >= state.total && state.total > 0) {
      titleSub.textContent = RECIPE.arc?.ending_celebration || 'All goals complete!';
      return;
    }
    if (kitKind === 'voxel_builder') {
      const m = (kitCfg.missions || [])[state.voxelMissionIdx];
      const pal = (kitCfg.palette || [])[player.activeChoice] || { label: 'Stone' };
      titleSub.textContent = m ? ('Build ' + (state.voxelMissionIdx + 1) + '/' + state.total + ': ' + m.prompt + ' [1-3: ' + pal.label + ']') : '';
    } else if (kitKind === 'creature_collector') {
      const tok = (kitCfg.token_types || [])[player.activeChoice] || { label: 'Token' };
      titleSub.textContent = 'Field Album: ' + state.done + '/' + state.total + ' [1-3 Token: ' + tok.label + ' | E/Space: Toss]';
    } else if (kitKind === 'cozy_village') {
      const st = (kitCfg.mail_route || [])[state.mailIdx];
      titleSub.textContent = st ? (player.carrying ? ('Carrying "' + st.event_tag + '" -> Deliver to ' + st.target_label) : ('Pick up "' + st.event_tag + '" Postcard at Pedestal #' + st.step_order)) : '';
    } else if (kitKind === 'bridge_engineer') {
      const mat = (kitCfg.materials || [])[player.activeChoice] || { label: 'Beam' };
      titleSub.textContent = 'Bridges Certified: ' + state.done + '/' + state.total + ' [1-3 Structure: ' + mat.label + ' | E/Space: Build]';
    } else if (kitKind === 'garden_alchemy') {
      const tl = (kitCfg.tools || [])[player.activeChoice] || { label: 'Tool' };
      titleSub.textContent = 'Blooms: ' + state.done + '/' + state.total + ' [1-3 Tool: ' + tl.label + ' | E/Space: Tend Bed]';
    } else {
      titleSub.textContent = RECIPE.arc?.opening_prompt || 'Explore and interact!';
    }
  }

  function nearestVoxelCell(wantEmpty) {
    const orig = (kitCfg?.grid?.origin) || [-1.5, 0, -5.5];
    const sz = (kitCfg?.grid?.size) || [4, 1, 4];
    const gw = sz[0], gd = sz[2];
    let best = null, bestD = 999;
    for (let gx = 0; gx < gw; gx++) {
      for (let gz = 0; gz < gd; gz++) {
        const key = gx + ',' + gz;
        const occ = state.voxels.has(key);
        if (wantEmpty && occ) continue;
        if (!wantEmpty && !occ) continue;
        const cx = orig[0] + gx, cz = orig[2] + gz;
        const d = Math.hypot(player.x - cx, player.z - cz);
        if (d < bestD) { bestD = d; best = { gx, gz, key, cx, cz }; }
      }
    }
    return bestD <= 7.0 ? best : null;
  }

  function handleInteract() {
    if (player.inRoom) {
      setHint('Inside ' + (room.name || 'Study Room') + ' — press R to step back outdoors!');
      return;
    }
    if (kitKind === 'voxel_builder') {
      if (state.voxelMissionIdx >= state.total) return;
      const cell = nearestVoxelCell(true);
      if (!cell) { setHint('Walk onto the 4x4 quarry blueprint pad to place blocks!'); return; }
      const pal = (kitCfg.palette || [])[player.activeChoice] || { id: 'gold', hex: '#F4A261', label: 'Gold Stone' };
      state.voxels.set(cell.key, { paletteId: pal.id, hex: pal.hex });
      const m = kitCfg.missions[state.voxelMissionIdx];
      const val = m.validator || {};
      const reqTotal = Number(val.total_blocks || 4);
      let solved = state.voxels.size === reqTotal;
      if (solved && val.ratios) {
        const counts = {};
        for (const v of state.voxels.values()) counts[v.paletteId] = (counts[v.paletteId] || 0) + 1;
        for (const [k, frac] of Object.entries(val.ratios)) {
          if ((counts[k] || 0) !== Math.round(Number(frac) * reqTotal)) solved = false;
        }
      }
      if (solved) {
        state.voxelMissionIdx++;
        state.done = state.voxelMissionIdx;
        setHint('Mission Verified! ' + (m.success_text || 'Great fraction build!'));
        if (state.voxelMissionIdx < state.total) state.voxels.clear();
      } else {
        setHint('Placed ' + pal.label + ' block (' + state.voxels.size + '/' + reqTotal + ' on pad)');
      }
      refreshHud();
      return;
    }
    if (kitKind === 'creature_collector') {
      const habitats = kitCfg.habitats || [];
      let best = null, bestD = 5.2;
      for (const h of habitats) {
        const d = Math.hypot(player.x - h.at[0], player.z - h.at[2]);
        if (d < bestD) { bestD = d; best = h; }
      }
      if (!best) { setHint('Walk near a glowing meadow habitat pad and press E or Space!'); return; }
      const tok = (kitCfg.token_types || [])[player.activeChoice] || { id: '', label: 'Token', color: '#FFD166' };
      state.flyingOrbs.push({ fx: player.x, fz: player.z, tx: best.at[0], tz: best.at[2], color: tok.color || '#FFD166', t: 0 });
      if (state.befriended.has(best.zone_id)) {
        setHint(best.species_name + ' is already recorded in your Field Album!');
      } else if (tok.id === best.required_token) {
        state.befriended.add(best.zone_id);
        state.done = state.befriended.size;
        setHint('Befriended ' + best.species_name + '! ' + (best.fact || ''));
      } else {
        setHint(best.species_name + ' sniffed the ' + tok.label + ' — check its clue and try 1, 2, or 3!');
      }
      refreshHud();
      return;
    }
    if (kitKind === 'cozy_village') {
      const route = kitCfg.mail_route || [];
      if (state.mailIdx >= route.length) return;
      const cur = route[state.mailIdx];
      if (!player.carrying) {
        if (Math.hypot(player.x - cur.pickup_at[0], player.z - cur.pickup_at[2]) <= 4.5) {
          player.carrying = true;
          setHint('Picked up "' + cur.event_tag + '" -> Deliver to ' + cur.target_label + '!');
        } else {
          setHint('Walk to Postcard Pedestal #' + cur.step_order + ' and press E or Space!');
        }
      } else {
        if (Math.hypot(player.x - cur.mailbox_at[0], player.z - cur.mailbox_at[2]) <= 4.5) {
          player.carrying = false;
          if (cur.unlock_prop) roomProps.push(cur.unlock_prop);
          state.mailIdx++;
          state.done = state.mailIdx;
          setHint('Delivered "' + cur.event_tag + '"! Unlocked cozy furniture inside Reading Nook (press R)!');
        } else {
          setHint('Deliver "' + cur.event_tag + '" to ' + cur.target_label + '!');
        }
      }
      refreshHud();
      return;
    }
    if (kitKind === 'bridge_engineer') {
      const spans = kitCfg.spans || [];
      let best = null, bestD = 5.2;
      for (const sp of spans) {
        const d = Math.hypot(player.x - sp.at[0], player.z - sp.at[2]);
        if (d < bestD) { bestD = d; best = sp; }
      }
      if (!best) { setHint('Walk near a creek bridge bay and press E or Space!'); return; }
      const mat = (kitCfg.materials || [])[player.activeChoice] || { id: '', label: 'Beam' };
      if (state.builtSpans.has(best.span_id)) {
        setHint(best.title + ' is already load-certified!');
      } else if (mat.id === best.required_material) {
        state.builtSpans.add(best.span_id);
        state.done = state.builtSpans.size;
        setHint('Bridge Certified: ' + best.title + '! ' + (best.fact || ''));
      } else {
        setHint(best.title + ' wobbled with ' + mat.label + ' — switch design with 1, 2, or 3!');
      }
      refreshHud();
      return;
    }
    if (kitKind === 'garden_alchemy') {
      const beds = kitCfg.beds || [];
      let best = null, bestD = 5.0;
      for (const b of beds) {
        const d = Math.hypot(player.x - b.at[0], player.z - b.at[2]);
        if (d < bestD) { bestD = d; best = b; }
      }
      if (!best) { setHint('Walk near a raised garden bed and press E or Space!'); return; }
      const stg = state.bedStages.get(best.bed_id) || 0;
      const steps = best.care_steps || ['water', 'sun'];
      if (stg >= steps.length) { setHint(best.plant_name + ' is already in full bloom!'); return; }
      const tool = (kitCfg.tools || [])[player.activeChoice] || { id: '', label: 'Tool' };
      if (tool.id === steps[stg]) {
        const nextStg = stg + 1;
        state.bedStages.set(best.bed_id, nextStg);
        let bloomed = 0;
        for (const b of beds) if ((state.bedStages.get(b.bed_id) || 0) >= (b.care_steps || []).length) bloomed++;
        state.done = bloomed;
        setHint(nextStg >= steps.length ? (best.plant_name + ' bloomed! ' + (best.fact || '')) : ('Applied ' + tool.label + ' to ' + best.plant_name + ' (' + nextStg + '/' + steps.length + ')'));
      } else {
        setHint(best.plant_name + ' needs "' + steps[stg] + '" next — press 1, 2, or 3!');
      }
      refreshHud();
    }
  }

  function handleRemoveBlock() {
    if (kitKind !== 'voxel_builder' || player.inRoom) return;
    const cell = nearestVoxelCell(false);
    if (cell) {
      state.voxels.delete(cell.key);
      setHint('Removed block (' + state.voxels.size + ' left on pad)');
      refreshHud();
    }
  }

  const keys = new Set();
  window.addEventListener('keydown', (e) => {
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    if (e.code === 'Digit1') { player.activeChoice = 0; refreshHud(); }
    else if (e.code === 'Digit2') { player.activeChoice = 1; refreshHud(); }
    else if (e.code === 'Digit3') { player.activeChoice = 2; refreshHud(); }
    else if (e.code === 'KeyE' || e.code === 'Space') handleInteract();
    else if (e.code === 'KeyQ') handleRemoveBlock();
    else if (e.code === 'KeyR') { player.inRoom = !player.inRoom; refreshHud(); }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));

  window.__wishsmith_web_state = () => ({
    id: RECIPE.id,
    kit: kitKind,
    done: state.done,
    total: state.total,
    inRoom: player.inRoom,
    playerPos: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))],
    customObelisk: hasCustomObelisk,
  });

  function drawShadow(x, y, rx, ry) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawIsoBox(cx, cy, w, d, h, topCol, sideCol) {
    ctx.fillStyle = sideCol;
    ctx.fillRect(cx - w * 0.5, cy - h, w, h);
    ctx.fillStyle = topCol;
    ctx.fillRect(cx - w * 0.5, cy - h - d * 0.35, w, d * 0.45);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cx - w * 0.5, cy - h, w, h);
  }

  function drawCharacter(x, z, pal, name, t, carrying = false) {
    const p = toScreen(x, z);
    const bob = Math.sin(t * 4.2 + x) * 2.5;
    drawShadow(p.x, p.y + 4, 16, 8);
    // Legs
    ctx.fillStyle = pal.accent || '#264653';
    ctx.fillRect(p.x - 9, p.y - 12, 7, 14);
    ctx.fillRect(p.x + 2, p.y - 12, 7, 14);
    // Torso
    ctx.fillStyle = pal.primary || '#3A86FF';
    ctx.fillRect(p.x - 13, p.y - 34 + bob, 26, 24);
    // Head
    ctx.fillStyle = pal.secondary || '#FFD166';
    ctx.fillRect(p.x - 10, p.y - 52 + bob, 20, 18);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(p.x - 5, p.y - 45 + bob, 3, 4);
    ctx.fillRect(p.x + 3, p.y - 45 + bob, 3, 4);
    if (carrying) {
      ctx.fillStyle = '#FFD166';
      ctx.fillRect(p.x - 12, p.y - 66 + bob, 24, 10);
    }
    ctx.fillStyle = '#fef9c3';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(name, p.x, p.y - 58 + bob);
  }

  function drawLandmark(lm, t) {
    const p = toScreen(lm.at[0], lm.at[2]);
    const col = lm.color || '#D4A373';
    if (lm.kind === 'pond') {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 92, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(p.x + Math.sin(t * 2) * 6, p.y, 55, 20, 0, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    if (lm.kind === 'cottage') {
      drawShadow(p.x, p.y + 8, 56, 22);
      drawIsoBox(p.x, p.y, 84, 52, 54, '#f8fafc', col);
      // Pitched terracotta roof
      ctx.fillStyle = '#e07a5f';
      ctx.beginPath();
      ctx.moveTo(p.x - 50, p.y - 54);
      ctx.lineTo(p.x, p.y - 96);
      ctx.lineTo(p.x + 50, p.y - 54);
      ctx.closePath();
      ctx.fill();
      // Door & windows
      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x - 10, p.y - 28, 20, 28);
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(p.x - 32, p.y - 42, 16, 14);
      ctx.fillRect(p.x + 16, p.y - 42, 16, 14);
      return;
    }
    if (lm.kind === 'tree') {
      drawShadow(p.x, p.y + 6, 36, 14);
      ctx.fillStyle = '#7f5539';
      ctx.fillRect(p.x - 7, p.y - 26, 14, 28);
      for (let tier = 0; tier < 3; tier++) {
        const r = 38 - tier * 8;
        const ty = p.y - 24 - tier * 20;
        ctx.fillStyle = tier === 1 ? '#40916c' : '#2d6a4f';
        ctx.beginPath();
        ctx.moveTo(p.x - r, ty);
        ctx.lineTo(p.x, ty - 34);
        ctx.lineTo(p.x + r, ty);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    if (lm.kind === 'arch') {
      drawShadow(p.x, p.y + 6, 70, 16);
      drawIsoBox(p.x - 44, p.y, 20, 20, 74, '#fef3c7', col);
      drawIsoBox(p.x + 44, p.y, 20, 20, 74, '#fef3c7', col);
      drawIsoBox(p.x, p.y - 62, 118, 22, 18, '#334155', '#1e293b');
      return;
    }
    if (lm.kind === 'lantern') {
      drawShadow(p.x, p.y + 4, 14, 7);
      ctx.fillStyle = '#334155';
      ctx.fillRect(p.x - 4, p.y - 54, 8, 56);
      ctx.fillStyle = 'rgba(253, 224, 71, 0.25)';
      ctx.beginPath();
      ctx.arc(p.x, p.y - 60, 28 + Math.sin(t * 4) * 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fde047';
      ctx.fillRect(p.x - 9, p.y - 68, 18, 16);
      return;
    }
    if (lm.kind === 'tall_grass') {
      ctx.fillStyle = col;
      for (let i = -2; i <= 2; i++) {
        const sway = Math.sin(t * 3 + i) * 3;
        ctx.beginPath();
        ctx.moveTo(p.x + i * 9 - 4, p.y);
        ctx.lineTo(p.x + i * 9 + sway, p.y - 26);
        ctx.lineTo(p.x + i * 9 + 4, p.y);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }
    if (lm.kind === 'quarry_block' && hasCustomObelisk) {
      // Bespoke Creator Starlight Obelisk visual representation
      drawShadow(p.x, p.y + 6, 28, 12);
      drawIsoBox(p.x, p.y, 44, 24, 18, '#7c3aed', '#5b21b6');
      drawIsoBox(p.x, p.y - 18, 28, 18, 56, '#a78bfa', '#6d28d9');
      ctx.fillStyle = '#fbbf24';
      ctx.fillRect(p.x - 18, p.y - 78, 36, 8);
      ctx.beginPath();
      ctx.moveTo(p.x - 14, p.y - 78);
      ctx.lineTo(p.x, p.y - 102);
      ctx.lineTo(p.x + 14, p.y - 78);
      ctx.closePath();
      ctx.fill();
      return;
    }
    drawShadow(p.x, p.y + 6, 36, 14);
    drawIsoBox(p.x, p.y, 58, 32, 42, '#fde68a', col);
  }

  function renderKit(t) {
    if (kitKind === 'voxel_builder') {
      const orig = kitCfg.grid?.origin || [-1.5, 0, -5.5];
      const gw = kitCfg.grid?.size?.[0] || 4, gd = kitCfg.grid?.size?.[2] || 4;
      const topL = toScreen(orig[0] - 0.6, orig[2] - 0.6);
      ctx.fillStyle = '#475569';
      ctx.fillRect(topL.x, topL.y, (gw + 0.2) * SCALE, (gd + 0.2) * SCALE_Z);
      const cursor = nearestVoxelCell(true);
      for (let gx = 0; gx < gw; gx++) {
        for (let gz = 0; gz < gd; gz++) {
          const tp = toScreen(orig[0] + gx, orig[2] + gz);
          ctx.fillStyle = (gx + gz) % 2 === 0 ? '#64748b' : '#526071';
          ctx.fillRect(tp.x - 12, tp.y - 7, 24, 14);
          if (cursor && cursor.gx === gx && cursor.gz === gz && state.voxelMissionIdx < state.total) {
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 3;
            ctx.strokeRect(tp.x - 12, tp.y - 7, 24, 14);
          }
          const placed = state.voxels.get(gx + ',' + gz);
          if (placed) drawIsoBox(tp.x, tp.y + 5, 22, 13, 20, placed.hex, placed.hex);
        }
      }
      return;
    }
    if (kitKind === 'creature_collector') {
      for (const h of kitCfg.habitats || []) {
        const p = toScreen(h.at[0], h.at[2]);
        const done = state.befriended.has(h.zone_id);
        ctx.fillStyle = h.color || '#52B788';
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, 44, 24, 0, 0, Math.PI * 2);
        ctx.fill();
        // Cute multi-part critter
        const hop = Math.abs(Math.sin(t * 3 + h.at[0])) * 4;
        ctx.fillStyle = done ? '#86efac' : '#f8fafc';
        ctx.fillRect(p.x - 14, p.y - 24 - hop, 28, 20);
        ctx.fillRect(p.x - 12, p.y - 34 - hop, 7, 12);
        ctx.fillRect(p.x + 5, p.y - 34 - hop, 7, 12);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(p.x - 6, p.y - 18 - hop, 4, 4);
        ctx.fillRect(p.x + 3, p.y - 18 - hop, 4, 4);
        ctx.fillStyle = done ? '#86efac' : '#fef9c3';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(h.species_name + (done ? ' (OK)' : ''), p.x, p.y - 42);
      }
      for (const orb of state.flyingOrbs) {
        const x = orb.fx + (orb.tx - orb.fx) * orb.t;
        const z = orb.fz + (orb.tz - orb.fz) * orb.t;
        const op = toScreen(x, z);
        const arc = Math.sin(orb.t * Math.PI) * 55;
        ctx.fillStyle = orb.color;
        ctx.beginPath();
        ctx.arc(op.x, op.y - 20 - arc, 9, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    if (kitKind === 'cozy_village') {
      for (const s of kitCfg.mail_route || []) {
        const pp = toScreen(s.pickup_at[0], s.pickup_at[2]);
        const mp = toScreen(s.mailbox_at[0], s.mailbox_at[2]);
        drawIsoBox(pp.x, pp.y, 28, 18, 26, '#e9c46a', '#b07d4f');
        if (s.step_order - 1 >= state.mailIdx && !(s.step_order - 1 === state.mailIdx && player.carrying)) {
          ctx.fillStyle = '#ffd166';
          ctx.fillRect(pp.x - 10, pp.y - 34, 20, 10);
        }
        drawIsoBox(mp.x, mp.y, 24, 16, 36, '#f28482', '#6d597a');
        ctx.fillStyle = s.step_order - 1 < state.mailIdx ? '#86efac' : '#fef9c3';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('#' + s.step_order + ' ' + s.target_label, mp.x, mp.y - 46);
      }
      return;
    }
    if (kitKind === 'bridge_engineer') {
      for (const sp of kitCfg.spans || []) {
        const p = toScreen(sp.at[0], sp.at[2]);
        const built = state.builtSpans.has(sp.span_id);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(p.x - 52, p.y - 18, 104, 36);
        drawIsoBox(p.x - 54, p.y + 8, 22, 22, 20, '#94a3b8', '#64748b');
        drawIsoBox(p.x + 54, p.y + 8, 22, 22, 20, '#94a3b8', '#64748b');
        if (built) {
          drawIsoBox(p.x, p.y + 2, 106, 22, 14, '#fde047', '#e09f3e');
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 3;
          ctx.strokeRect(p.x - 50, p.y - 26, 100, 18);
        }
        ctx.fillStyle = built ? '#86efac' : '#fef9c3';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(sp.title + (built ? ' (Certified)' : ''), p.x, p.y - 36);
      }
      return;
    }
    if (kitKind === 'garden_alchemy') {
      for (const b of kitCfg.beds || []) {
        const p = toScreen(b.at[0], b.at[2]);
        const stg = state.bedStages.get(b.bed_id) || 0;
        const tot = (b.care_steps || []).length;
        drawIsoBox(p.x, p.y + 8, 66, 36, 16, '#4a3525', '#9c6644');
        if (stg > 0) {
          const sh = stg >= tot ? 38 : 20;
          ctx.fillStyle = '#2d6a4f';
          ctx.fillRect(p.x - 3, p.y - 8 - sh, 6, sh);
          ctx.fillStyle = '#52b788';
          ctx.fillRect(p.x - 16, p.y - 14 - sh * 0.4, 14, 6);
          ctx.fillRect(p.x + 2, p.y - 16 - sh * 0.5, 14, 6);
          if (stg >= tot) {
            ctx.fillStyle = b.bloom_color || '#ffbe0b';
            ctx.beginPath();
            ctx.arc(p.x, p.y - 12 - sh, 14, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.fillStyle = stg >= tot ? '#86efac' : '#fef9c3';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(b.plant_name + ' (' + stg + '/' + tot + ')', p.x, p.y - 58);
      }
    }
  }

  function renderRoom() {
    ctx.fillStyle = room.wall_color || '#EAE2B7';
    ctx.fillRect(0, 0, 1280, 320);
    ctx.fillStyle = room.floor_color || '#8D99AE';
    ctx.fillRect(0, 320, 1280, 400);
    ctx.strokeStyle = 'rgba(15,23,42,0.28)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, 320);
    ctx.lineTo(1280, 320);
    ctx.stroke();

    for (const pr of roomProps) {
      const rx = 640 + ((pr.at && pr.at[0]) || 0) * 62;
      const ry = 480 + ((pr.at && pr.at[2]) || 0) * 44;
      const col = pr.color || '#B07D4F';
      if (pr.kind === 'rug') {
        ctx.fillStyle = col;
        ctx.fillRect(rx - 120, ry - 48, 240, 96);
        ctx.fillStyle = '#fef3c7';
        ctx.fillRect(rx - 94, ry - 34, 188, 68);
      } else if (pr.kind === 'bookshelf') {
        drawIsoBox(rx, ry, 86, 26, 110, '#6d4c3d', col);
        const cols = ['#e76f51', '#2a9d8f', '#e9c46a', '#457b9d'];
        for (let r = 0; r < 3; r++) {
          for (let b = 0; b < 4; b++) {
            ctx.fillStyle = cols[(r + b) % 4];
            ctx.fillRect(rx - 34 + b * 18, ry - 98 + r * 30, 12, 22);
          }
        }
      } else if (pr.kind === 'lamp') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(rx - 4, ry - 68, 8, 68);
        ctx.fillStyle = 'rgba(253,224,71,0.32)';
        ctx.beginPath();
        ctx.arc(rx, ry - 78, 34, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = col;
        ctx.fillRect(rx - 18, ry - 92, 36, 24);
      } else {
        drawIsoBox(rx, ry, 76, 36, 46, '#fef3c7', col);
      }
    }
    drawCharacter(player.x * 0.45, Math.max(-2, Math.min(3, player.z * 0.45)), player.palette, playerCfg.name || 'Hero', performance.now() / 1000, player.carrying);
  }

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    const t = now / 1000;

    let mx = 0, mz = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) mx -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) mx += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) mz -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) mz += 1;
    if (mx || mz) {
      const len = Math.hypot(mx, mz);
      player.x = Math.max(-18, Math.min(18, player.x + (mx / len) * player.speed * dt));
      player.z = Math.max(-18, Math.min(7, player.z + (mz / len) * player.speed * dt));
    }

    for (const orb of state.flyingOrbs) orb.t += dt * 2.8;
    state.flyingOrbs = state.flyingOrbs.filter((o) => o.t < 1.0);

    if (player.inRoom) {
      renderRoom();
    } else {
      // Sky + distant horizon hills + ground + central plaza (all landmarks grounded below y=126)
      const sky = ctx.createLinearGradient(0, 0, 0, 134);
      sky.addColorStop(0, town.sky_top || '#4EA8DE');
      sky.addColorStop(1, town.sky_horizon || '#CAF0F8');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, 1280, 134);

      // Gentle drifting sky clouds (and stars for twilight skies)
      const skyHex = String(town.sky_top || '#4EA8DE').replace('#', '');
      const skyLum = skyHex.length === 6 ? (parseInt(skyHex.slice(0, 2), 16) + parseInt(skyHex.slice(2, 4), 16) + parseInt(skyHex.slice(4, 6), 16)) / 3 : 160;
      if (skyLum < 90) {
        ctx.fillStyle = 'rgba(254, 249, 195, 0.85)';
        for (let s = 0; s < 18; s++) {
          const sx = (s * 73 + 42) % 1240 + 20;
          const sy = 22 + ((s * 37) % 86);
          const sr = 1.2 + Math.abs(Math.sin(t * 2 + s)) * 1.4;
          ctx.beginPath();
          ctx.arc(sx, sy, sr, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = skyLum < 90 ? 'rgba(226,232,240,0.32)' : 'rgba(255,255,255,0.78)';
      for (let i = 0; i < 3; i++) {
        const cx = ((240 + i * 380 + t * (8 + i * 3)) % 1400) - 60;
        const cy = 62 + i * 16;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 48, 14, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // Soft rolling hills along horizon line
      ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.beginPath();
      ctx.moveTo(0, 126);
      ctx.quadraticCurveTo(220, 96, 460, 126);
      ctx.quadraticCurveTo(760, 88, 1020, 126);
      ctx.quadraticCurveTo(1160, 104, 1280, 126);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = town.ground_color || '#5E9E56';
      ctx.fillRect(0, 126, 1280, 594);

      // Plaza pad with crisp cobblestone outline
      const pl = toScreen(-6.5, -10.5);
      const pw = 13 * SCALE;
      const ph = 13.0 * SCALE_Z;
      ctx.fillStyle = '#c8b8a6';
      ctx.fillRect(pl.x, pl.y, pw, ph);
      ctx.strokeStyle = 'rgba(15,23,42,0.22)';
      ctx.lineWidth = 3;
      ctx.strokeRect(pl.x, pl.y, pw, ph);

      // Depth-sorted landmarks + kit + characters
      const sortedLandmarks = [...(town.landmarks || [])].sort((a, b) => (a.at?.[2] || 0) - (b.at?.[2] || 0));
      for (const lm of sortedLandmarks) drawLandmark(lm, t);
      renderKit(t);
      for (const npc of npcs) drawCharacter(npc.x, npc.z, npc.palette || {}, npc.name || npc.id, t, false);
      drawCharacter(player.x, player.z, player.palette, playerCfg.name || 'Hero', t, player.carrying);
    }

    requestAnimationFrame(frame);
  }

  refreshHud();
  requestAnimationFrame(frame);
})();
`;
}

/**
 * Compiles any wishsmith.recipe/1 or /2 directly into an instant zero-install offline HTML5 game.
 */
export function compileWebRecipe(recipePath, outDir) {
  const absRecipe = resolve(recipePath);
  const absOut = resolve(outDir);
  const validation = validateRecipeFile(absRecipe);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, outDir: absOut, target: 'web' };
  }
  const recipe = validation.recipe;

  // Fail-fast on any declared custom_assets GLB missing/corrupt/unembedded
  const assetErrors = [];
  for (const [role, rel] of Object.entries(recipe.custom_assets || {})) {
    const src = resolve(ROOT_DIR, rel);
    if (!existsSync(src)) {
      assetErrors.push({ code: 'RC-AST-03', path: `$.custom_assets.${role}`, detail: `custom GLB not found: ${rel}` });
      continue;
    }
    const info = inspectGlbFile(src);
    if (!info.ok || (info.externalImages && info.externalImages.length > 0)) {
      assetErrors.push({ code: 'RC-AST-03', path: `$.custom_assets.${role}`, detail: `invalid custom GLB '${rel}': ${info.error || 'external image URI'}` });
    }
  }
  if (assetErrors.length > 0) {
    return { ok: false, errors: assetErrors, outDir: absOut, target: 'web' };
  }

  const canonicalJson = JSON.stringify(recipe, null, 2) + '\n';
  const recipeSha256 = createHash('sha256').update(canonicalJson, 'utf8').digest('hex');

  mkdirSync(join(absOut, 'data'), { recursive: true });
  const baked = {
    ...recipe,
    _meta: {
      recipe_sha256: recipeSha256,
      compiler: 'wishsmith-doubt-kit/compile_web.mjs',
      target: 'html5-canvas-zero-dep',
    },
  };

  writeFileSync(join(absOut, 'data', 'recipe_baked.json'), JSON.stringify(baked, null, 2) + '\n', 'utf8');
  writeFileSync(join(absOut, 'recipe_data.js'), `window.__WISHSMITH_RECIPE__ = ${JSON.stringify(baked)};\n`, 'utf8');
  writeFileSync(join(absOut, 'index.html'), makeWebIndexHtml(recipe), 'utf8');
  writeFileSync(join(absOut, 'engine.js'), makeWebEngineJs(), 'utf8');
  writeFileSync(join(absOut, 'CURRICULUM_CARD.md'), makeCurriculumCard(recipe), 'utf8');

  return {
    ok: true,
    target: 'web',
    id: recipe.id,
    title: recipe.game.title,
    technique_kit: recipe.technique_kit?.kind || null,
    recipe_sha256: recipeSha256,
    outDir: absOut,
    files: ['index.html', 'engine.js', 'recipe_data.js', 'CURRICULUM_CARD.md', 'data/recipe_baked.json'],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  let outDir = null;
  let recipePath = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) outDir = args[++i];
    else if (!args[i].startsWith('--') && !recipePath) recipePath = args[i];
  }
  if (!recipePath) {
    console.error('Usage: compile_web.mjs <recipe.json> --out <dir> [--json]');
    process.exit(2);
  }
  const raw = JSON.parse(readFileSync(resolve(recipePath), 'utf8'));
  const targetDir = outDir || `dist-web/${raw?.id || 'game'}`;
  const res = compileWebRecipe(recipePath, targetDir);
  if (jsonFlag) console.log(JSON.stringify(res, null, 2));
  else if (res.ok) console.log(`COMPILE_WEB ok id=${res.id} kit=${res.technique_kit || 'classic'} sha=${res.recipe_sha256.slice(0, 12)} out=${res.outDir}`);
  else {
    for (const e of res.errors.slice(0, 12)) console.log(`${e.code} ${e.path} ${e.detail}`);
    console.log(`COMPILE_WEB fail ${res.errors.length}`);
  }
  process.exit(res.ok ? 0 : 1);
}
