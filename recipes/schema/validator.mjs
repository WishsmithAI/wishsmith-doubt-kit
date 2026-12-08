#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const GENRE_STYLES = new Set(['voxel_builder', 'creature_collector', 'cozy_village', 'bridge_engineer', 'garden_alchemy']);
const RATINGS = new Set(['kids_5', 'kids_7', 'family_10']);
const CHAR_ROLES = new Set(['player', 'mentor', 'companion', 'villager', 'creature']);
const ANIM_KINDS = new Set(['idle_bob', 'walk_swing', 'hop', 'wave', 'celebrate']);
const OBJ_KINDS = new Set(['complete_stations', 'collect_clues', 'build_blocks']);
const PROP_KINDS = new Set(['desk', 'bookshelf', 'lamp', 'rug', 'crate', 'workbench', 'plant', 'pedestal', 'chair', 'table']);
const LANDMARK_KINDS = new Set(['cottage', 'arch', 'quarry_block', 'bridge_pad', 'tall_grass', 'pond', 'lantern', 'tree', 'banner']);
const PLATFORMS = new Set(['windows', 'linux', 'macos', 'web']);
const RENDERERS = new Set(['gl_compatibility', 'forward_plus']);

const FORBIDDEN_KEYS = new Set(['script', 'code', 'exec', 'eval', 'shell', 'command', 'cmd']);
const FORBIDDEN_STR_PATTERNS = [
  /res:\/\//i,
  /[a-z]+:\/\//i,
  /\.\./,
  /\\/,
  /\.(gd|js|mjs|cjs|py|sh|exe|dll|bat|cmd|ps1)\b/i,
];
const BANNED_KID_WORDS = ['kill', 'murder', 'blood', 'gun', 'weapon', 'stupid', 'hate', 'ugly', 'dumb', 'hell', 'damn'];

const HEX_RE = /^#[0-9A-Fa-f]{6}$/;
const ID_RE = /^[a-z][a-z0-9_]{1,47}$/;
const TOP_ID_RE = /^[a-z][a-z0-9_]{2,63}$/;

function isObj(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function isVec3(v) {
  return Array.isArray(v) && v.length === 3 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
}

function scanInjectionAndSafety(node, path, errors, depth = 0) {
  if (depth > 16) {
    errors.push({ code: 'RC-BU-01', path, detail: 'nesting depth exceeds 16' });
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, idx) => scanInjectionAndSafety(item, `${path}[${idx}]`, errors, depth + 1));
    return;
  }
  if (isObj(node)) {
    for (const [k, v] of Object.entries(node)) {
      if (FORBIDDEN_KEYS.has(k.toLowerCase())) {
        errors.push({ code: 'RC-NC-01', path: `${path}.${k}`, detail: `forbidden executable key '${k}'` });
      }
      scanInjectionAndSafety(v, `${path}.${k}`, errors, depth + 1);
    }
    return;
  }
  if (typeof node === 'string') {
    for (const rx of FORBIDDEN_STR_PATTERNS) {
      if (rx.test(node)) {
        errors.push({ code: 'RC-NC-01', path, detail: `forbidden code/path pattern in string '${node.slice(0, 48)}'` });
        break;
      }
    }
    const lower = node.toLowerCase();
    for (const bad of BANNED_KID_WORDS) {
      if (new RegExp(`\\b${bad}\\b`, 'i').test(lower)) {
        errors.push({ code: 'RC-KS-01', path, detail: `kid-safety banned word '${bad}'` });
      }
    }
  }
}

export function validateRecipe(recipe) {
  const errors = [];
  const push = (code, path, detail) => errors.push({ code, path, detail });

  if (!isObj(recipe)) {
    push('RC-ENV-01', '$', 'recipe must be a JSON object');
    return { ok: false, errors };
  }

  scanInjectionAndSafety(recipe, '$', errors);

  const requiredTop = ['schema_version', 'id', 'game', 'chars', 'anims', 'arc', 'rooms', 'towns', 'export_target'];
  for (const key of requiredTop) {
    if (!(key in recipe)) push('RC-ENV-02', `$.${key}`, `missing required section '${key}'`);
  }
  if (recipe.schema_version !== 'wishsmith.recipe/1' && recipe.schema_version !== 'wishsmith.recipe/2') {
    push('RC-ENV-03', '$.schema_version', `expected 'wishsmith.recipe/1' or 'wishsmith.recipe/2', got '${recipe.schema_version}'`);
  }
  if (typeof recipe.id !== 'string' || !TOP_ID_RE.test(recipe.id)) {
    push('RC-ENV-04', '$.id', 'id must match ^[a-z][a-z0-9_]{2,63}$');
  }

  // Towns first so we know ground_y for grounding checks
  let groundY = 0;
  let townRadius = 40;
  if (Array.isArray(recipe.towns) && recipe.towns.length > 0) {
    recipe.towns.forEach((town, ti) => {
      const tp = `$.towns[${ti}]`;
      if (!isObj(town)) return push('RC-TOWN-01', tp, 'town must be an object');
      if (!ID_RE.test(String(town.id || ''))) push('RC-TOWN-01', `${tp}.id`, 'invalid town id');
      if (typeof town.ground_y !== 'number') push('RC-TOWN-02', `${tp}.ground_y`, 'ground_y must be a number');
      else if (ti === 0) groundY = town.ground_y;
      if (typeof town.radius_m !== 'number' || town.radius_m < 12 || town.radius_m > 200) {
        push('RC-TOWN-03', `${tp}.radius_m`, 'radius_m must be between 12 and 200');
      } else if (ti === 0) {
        townRadius = town.radius_m;
      }
      for (const ck of ['sky_top', 'sky_horizon', 'ground_color']) {
        if (!HEX_RE.test(String(town[ck] || ''))) push('RC-COL-01', `${tp}.${ck}`, `invalid hex color '${town[ck]}'`);
      }
      if (!Array.isArray(town.landmarks) || town.landmarks.length === 0) {
        push('RC-TOWN-04', `${tp}.landmarks`, 'town must have at least 1 landmark');
      } else {
        town.landmarks.forEach((lm, li) => {
          const lp = `${tp}.landmarks[${li}]`;
          if (!LANDMARK_KINDS.has(lm?.kind)) push('RC-TOWN-05', `${lp}.kind`, `unknown landmark kind '${lm?.kind}'`);
          if (!isVec3(lm?.at)) push('RC-TOWN-06', `${lp}.at`, 'landmark.at must be [x,y,z]');
          else {
            const tGround = typeof town.ground_y === 'number' ? town.ground_y : 0;
            if (Math.abs(lm.at[1] - tGround) > 0.15) {
              push('RC-GROUND-01', `${lp}.at[1]`, `landmark '${lm.id}' y=${lm.at[1]} differs from ground_y=${tGround} by > 0.15m`);
            }
          }
          if (!isVec3(lm?.size_m) || lm.size_m.some((n) => n <= 0)) {
            push('RC-SIZE-01', `${lp}.size_m`, 'size_m values must all be > 0');
          }
          if (!HEX_RE.test(String(lm?.color || ''))) push('RC-COL-01', `${lp}.color`, 'invalid hex color');
        });
      }
    });
  } else if ('towns' in recipe) {
    push('RC-TOWN-00', '$.towns', 'towns must be a non-empty array');
  }

  // Game & curriculum stations
  const stationIds = new Set();
  if (isObj(recipe.game)) {
    const g = recipe.game;
    if (typeof g.title !== 'string' || g.title.length < 3) push('RC-GAME-01', '$.game.title', 'title min length 3');
    if (!GENRE_STYLES.has(g.genre_style)) push('RC-GAME-02', '$.game.genre_style', `unsupported genre_style '${g.genre_style}'`);
    if (!Number.isInteger(g.seed) || g.seed < 0) push('RC-GAME-03', '$.game.seed', 'seed must be non-negative integer');
    if (!RATINGS.has(g.rating)) push('RC-KS-02', '$.game.rating', `rating must be kids_5, kids_7, or family_10 (got '${g.rating}')`);
    if (typeof g.calm_default !== 'boolean') push('RC-GAME-04', '$.game.calm_default', 'calm_default must be boolean');

    if (!isObj(g.curriculum) || !Array.isArray(g.curriculum.stations) || g.curriculum.stations.length === 0) {
      push('RC-CURR-01', '$.game.curriculum.stations', 'must define at least 1 curriculum station');
    } else {
      g.curriculum.stations.forEach((st, si) => {
        const sp = `$.game.curriculum.stations[${si}]`;
        if (!ID_RE.test(String(st?.id || ''))) push('RC-CURR-02', `${sp}.id`, 'invalid station id');
        else if (stationIds.has(st.id)) push('RC-CURR-03', `${sp}.id`, `duplicate station id '${st.id}'`);
        else stationIds.add(st.id);

        if (!Array.isArray(st?.choices) || st.choices.length !== 3) push('RC-CURR-04', `${sp}.choices`, 'must have exactly 3 choices');
        if (!Number.isInteger(st?.answer_index) || st.answer_index < 0 || st.answer_index > 2) {
          push('RC-CURR-05', `${sp}.answer_index`, 'answer_index must be 0, 1, or 2');
        }
        if (!isVec3(st?.at)) push('RC-CURR-06', `${sp}.at`, 'station.at must be [x,y,z]');
        else {
          if (Math.abs(st.at[1] - groundY) > 0.15) {
            push('RC-GROUND-02', `${sp}.at[1]`, `station '${st.id}' y=${st.at[1]} not grounded at ground_y=${groundY}`);
          }
          if (Math.hypot(st.at[0], st.at[2]) > townRadius) {
            push('RC-BOUNDS-01', `${sp}.at`, `station '${st.id}' outside town radius ${townRadius}m`);
          }
        }
        if (!HEX_RE.test(String(st?.color || ''))) push('RC-COL-01', `${sp}.color`, 'invalid station hex color');
      });
    }
  }

  // Characters
  const charIds = new Set();
  let hasPlayer = false;
  if (Array.isArray(recipe.chars) && recipe.chars.length > 0) {
    recipe.chars.forEach((ch, ci) => {
      const cp = `$.chars[${ci}]`;
      if (!ID_RE.test(String(ch?.id || ''))) push('RC-CHAR-01', `${cp}.id`, 'invalid char id');
      else if (charIds.has(ch.id)) push('RC-CHAR-02', `${cp}.id`, `duplicate char id '${ch.id}'`);
      else charIds.add(ch.id);

      if (!CHAR_ROLES.has(ch?.role)) push('RC-CHAR-03', `${cp}.role`, `invalid role '${ch?.role}'`);
      if (ch?.role === 'player') hasPlayer = true;
      if (typeof ch?.height_m !== 'number' || ch.height_m < 0.4 || ch.height_m > 3.0) {
        push('RC-CHAR-04', `${cp}.height_m`, 'height_m must be between 0.4 and 3.0');
      }
      if (!isVec3(ch?.spawn)) push('RC-CHAR-05', `${cp}.spawn`, 'spawn must be [x,y,z]');
      else if (ch.grounded === true && Math.abs(ch.spawn[1] - groundY) > 0.15) {
        push('RC-GROUND-03', `${cp}.spawn[1]`, `grounded char '${ch.id}' spawn y=${ch.spawn[1]} != ground_y=${groundY}`);
      }
      if (!isObj(ch?.palette) || !HEX_RE.test(String(ch.palette.primary || '')) || !HEX_RE.test(String(ch.palette.secondary || '')) || !HEX_RE.test(String(ch.palette.accent || ''))) {
        push('RC-COL-01', `${cp}.palette`, 'char palette primary/secondary/accent must be #RRGGBB');
      }
    });
    if (!hasPlayer) push('RC-CHAR-06', '$.chars', 'at least one character must have role "player"');
  } else if ('chars' in recipe) {
    push('RC-CHAR-00', '$.chars', 'chars must be a non-empty array');
  }

  // Animations
  if (Array.isArray(recipe.anims) && recipe.anims.length > 0) {
    recipe.anims.forEach((an, ai) => {
      const ap = `$.anims[${ai}]`;
      if (!ID_RE.test(String(an?.id || ''))) push('RC-ANIM-01', `${ap}.id`, 'invalid anim id');
      if (!charIds.has(an?.target_char_id)) push('RC-ANIM-02', `${ap}.target_char_id`, `unknown target_char_id '${an?.target_char_id}'`);
      if (!ANIM_KINDS.has(an?.kind)) push('RC-ANIM-03', `${ap}.kind`, `unknown anim kind '${an?.kind}'`);
      if (!Number.isInteger(an?.fps) || an.fps < 12 || an.fps > 60) push('RC-ANIM-04', `${ap}.fps`, 'fps must be 12..60');
      if (typeof an?.amplitude_m !== 'number' || an.amplitude_m < 0.01 || an.amplitude_m > 0.5) {
        push('RC-ANIM-05', `${ap}.amplitude_m`, 'amplitude_m must be 0.01..0.5');
      }
    });
  } else if ('anims' in recipe) {
    push('RC-ANIM-00', '$.anims', 'anims must be a non-empty array');
  }

  // Story Arc
  if (isObj(recipe.arc)) {
    if (!Array.isArray(recipe.arc.acts) || recipe.arc.acts.length === 0) {
      push('RC-ARC-01', '$.arc.acts', 'arc must contain at least 1 act');
    } else {
      recipe.arc.acts.forEach((act, ai) => {
        const ap = `$.arc.acts[${ai}]`;
        if (!OBJ_KINDS.has(act?.objective_kind)) push('RC-ARC-02', `${ap}.objective_kind`, 'invalid objective_kind');
        if (!Array.isArray(act?.station_ids) || act.station_ids.length === 0) {
          push('RC-ARC-03', `${ap}.station_ids`, 'act must reference at least 1 station_id');
        } else {
          for (const sid of act.station_ids) {
            if (!stationIds.has(sid)) push('RC-ARC-04', `${ap}.station_ids`, `unknown station_id '${sid}'`);
          }
        }
      });
    }
  }

  // Rooms
  if (Array.isArray(recipe.rooms) && recipe.rooms.length > 0) {
    recipe.rooms.forEach((rm, ri) => {
      const rp = `$.rooms[${ri}]`;
      if (!isVec3(rm?.size_m) || rm.size_m.some((n) => n <= 0)) push('RC-ROOM-01', `${rp}.size_m`, 'room size_m must be > 0');
      if (typeof rm?.floor_y !== 'number') push('RC-ROOM-02', `${rp}.floor_y`, 'floor_y must be a number');
      if (!isVec3(rm?.entry_spawn)) push('RC-ROOM-03', `${rp}.entry_spawn`, 'entry_spawn must be [x,y,z]');
      else if (typeof rm?.floor_y === 'number' && Math.abs(rm.entry_spawn[1] - rm.floor_y) > 0.15) {
        push('RC-GROUND-04', `${rp}.entry_spawn[1]`, `room entry_spawn y=${rm.entry_spawn[1]} != floor_y=${rm.floor_y}`);
      }
      if (!Array.isArray(rm?.props) || rm.props.length === 0) {
        push('RC-ROOM-04', `${rp}.props`, 'room must have at least 1 prop');
      } else {
        rm.props.forEach((pr, pi) => {
          const pp = `${rp}.props[${pi}]`;
          if (!PROP_KINDS.has(pr?.kind)) push('RC-ROOM-05', `${pp}.kind`, `unknown prop kind '${pr?.kind}'`);
          if (!isVec3(pr?.at)) push('RC-ROOM-06', `${pp}.at`, 'prop.at must be [x,y,z]');
          else if (typeof rm.floor_y === 'number' && Math.abs(pr.at[1] - rm.floor_y) > 0.15) {
            push('RC-GROUND-05', `${pp}.at[1]`, `prop '${pr.id}' y=${pr.at[1]} != floor_y=${rm.floor_y}`);
          }
          if (!isVec3(pr?.size_m) || pr.size_m.some((n) => n <= 0)) push('RC-SIZE-01', `${pp}.size_m`, 'prop size_m must be > 0');
          if (!HEX_RE.test(String(pr?.color || ''))) push('RC-COL-01', `${pp}.color`, 'invalid prop hex color');
        });
      }
    });
  } else if ('rooms' in recipe) {
    push('RC-ROOM-00', '$.rooms', 'rooms must be a non-empty array');
  }

  // Export Target
  if (isObj(recipe.export_target)) {
    const et = recipe.export_target;
    if (et.engine !== 'godot-4.4.1') push('RC-ENG-01', '$.export_target.engine', `must be 'godot-4.4.1', got '${et.engine}'`);
    if (!Array.isArray(et.platforms) || et.platforms.length === 0 || et.platforms.some((p) => !PLATFORMS.has(p))) {
      push('RC-ENG-02', '$.export_target.platforms', 'platforms must be subset of windows|linux|macos');
    }
    if (!RENDERERS.has(et.renderer)) push('RC-ENG-03', '$.export_target.renderer', 'renderer must be gl_compatibility or forward_plus');
    if (!Array.isArray(et.viewport) || et.viewport.length !== 2 || et.viewport[0] < 640 || et.viewport[1] < 360) {
      push('RC-ENG-04', '$.export_target.viewport', 'viewport must be [w >= 640, h >= 360]');
    }
  }

  // Optional wishsmith.recipe/2 Technique Kit validation
  if (recipe.technique_kit !== undefined) {
    const tk = recipe.technique_kit;
    if (!isObj(tk) || !GENRE_STYLES.has(tk.kind)) {
      push('RC-KIT-01', '$.technique_kit.kind', 'technique_kit.kind must be voxel_builder|creature_collector|cozy_village');
    } else if (tk.kind === 'voxel_builder') {
      if (!Array.isArray(tk.palette) || tk.palette.length < 2) {
        push('RC-KIT-02', '$.technique_kit.palette', 'voxel_builder requires >= 2 palette pigments');
      }
      if (!Array.isArray(tk.missions) || tk.missions.length < 1) {
        push('RC-KIT-03', '$.technique_kit.missions', 'voxel_builder requires >= 1 build mission');
      }
    } else if (tk.kind === 'creature_collector') {
      if (!Array.isArray(tk.token_types) || tk.token_types.length < 2) {
        push('RC-KIT-04', '$.technique_kit.token_types', 'creature_collector requires >= 2 habitat token_types');
      }
      if (!Array.isArray(tk.habitats) || tk.habitats.length < 1) {
        push('RC-KIT-05', '$.technique_kit.habitats', 'creature_collector requires >= 1 habitat zone');
      }
    } else if (tk.kind === 'cozy_village') {
      if (!Array.isArray(tk.mail_route) || tk.mail_route.length < 1) {
        push('RC-KIT-06', '$.technique_kit.mail_route', 'cozy_village requires >= 1 mail_route delivery step');
      }
    } else if (tk.kind === 'bridge_engineer') {
      if (!Array.isArray(tk.materials) || tk.materials.length < 2) {
        push('RC-KIT-07', '$.technique_kit.materials', 'bridge_engineer requires >= 2 structural materials');
      }
      if (!Array.isArray(tk.spans) || tk.spans.length < 1) {
        push('RC-KIT-08', '$.technique_kit.spans', 'bridge_engineer requires >= 1 bridge span challenge');
      } else if (Array.isArray(tk.materials)) {
        const matIds = new Set(tk.materials.map((m) => m?.id).filter(Boolean));
        tk.spans.forEach((sp, si) => {
          if (sp?.required_material && !matIds.has(sp.required_material)) {
            push('RC-KIT-01', `$.technique_kit.spans[${si}].required_material`, `unknown bridge material '${sp.required_material}'`);
          }
        });
      }
    } else if (tk.kind === 'garden_alchemy') {
      if (!Array.isArray(tk.tools) || tk.tools.length < 2) {
        push('RC-KIT-09', '$.technique_kit.tools', 'garden_alchemy requires >= 2 gardening tools');
      }
      if (!Array.isArray(tk.beds) || tk.beds.length < 1) {
        push('RC-KIT-10', '$.technique_kit.beds', 'garden_alchemy requires >= 1 garden planter bed');
      }
    }
  }

  // Optional custom_assets bespoke .glb override map
  if (recipe.custom_assets !== undefined) {
    if (!isObj(recipe.custom_assets)) {
      push('RC-AST-01', '$.custom_assets', 'custom_assets must be an object mapping role -> relative .glb path');
    } else {
      for (const [roleKey, glbRel] of Object.entries(recipe.custom_assets)) {
        if (typeof glbRel !== 'string' || !glbRel.toLowerCase().endsWith('.glb')) {
          push('RC-AST-02', `$.custom_assets.${roleKey}`, 'custom asset override must point to a relative .glb file');
        }
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

export function validateRecipeFile(filePath) {
  let raw;
  try {
    raw = readFileSync(filePath, 'utf8');
  } catch (err) {
    return { ok: false, errors: [{ code: 'RC-IO-01', path: filePath, detail: err.message }] };
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    return { ok: false, errors: [{ code: 'RC-JSON-01', path: '$', detail: `JSON parse failed: ${err.message}` }] };
  }
  return { ...validateRecipe(parsed), recipe: parsed };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  const fileArg = args.find((a) => !a.startsWith('--'));
  if (!fileArg) {
    console.error('Usage: validator.mjs <recipe.json> [--json]');
    process.exit(2);
  }
  const result = validateRecipeFile(resolve(fileArg));
  if (jsonFlag) {
    console.log(JSON.stringify({ ok: result.ok, file: fileArg, errors: result.errors }, null, 2));
  } else {
    for (const err of result.errors.slice(0, 12)) {
      console.log(`${err.code} ${err.path} ${err.detail}`);
    }
    console.log(result.ok ? 'RECIPE_CHECK ok' : `RECIPE_CHECK fail ${result.errors.length}`);
  }
  process.exit(result.ok ? 0 : 1);
}
