#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR CC0-1.0
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectGlbFile } from '../../doubt-kit/float-check/checks/pantry_check.mjs';
import { validateRecipeFile } from '../schema/validator.mjs';
import { compileWebRecipe } from './compile_web.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..', '..');
const TEMPLATES_DIR = resolve(__dirname, 'gd_templates');
const PANTRY_DIR = resolve(ROOT_DIR, 'assets', 'pantry');

function makeProjectGodot(recipe) {
  const title = String(recipe.game.title).replace(/"/g, "'");
  const renderer = recipe.export_target.renderer || 'gl_compatibility';
  const [vw, vh] = recipe.export_target.viewport || [1280, 720];
  return `; Engine configuration file.
; Compiled by Wishsmith AI Doubt Kit Recipe Compiler (wishsmithai.ai).

config_version=5

[application]

config/name="${title}"
run/main_scene="res://scenes/main.tscn"
config/features=PackedStringArray("4.4", "GL Compatibility")

[display]

window/size/viewport_width=${vw}
window/size/viewport_height=${vh}

[input]

move_left={
"deadzone": 0.2,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":65,"key_label":0,"unicode":97,"location":0,"echo":false,"script":null)
, Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":4194319,"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadMotion,"resource_local_to_scene":false,"resource_name":"","device":-1,"axis":0,"axis_value":-1.0,"script":null)
]
}
move_right={
"deadzone": 0.2,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":68,"key_label":0,"unicode":100,"location":0,"echo":false,"script":null)
, Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":4194321,"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadMotion,"resource_local_to_scene":false,"resource_name":"","device":-1,"axis":0,"axis_value":1.0,"script":null)
]
}
move_forward={
"deadzone": 0.2,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":87,"key_label":0,"unicode":119,"location":0,"echo":false,"script":null)
, Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":4194320,"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadMotion,"resource_local_to_scene":false,"resource_name":"","device":-1,"axis":1,"axis_value":-1.0,"script":null)
]
}
move_back={
"deadzone": 0.2,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":83,"key_label":0,"unicode":115,"location":0,"echo":false,"script":null)
, Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":4194322,"key_label":0,"unicode":0,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadMotion,"resource_local_to_scene":false,"resource_name":"","device":-1,"axis":1,"axis_value":1.0,"script":null)
]
}
jump={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":32,"key_label":0,"unicode":32,"location":0,"echo":false,"script":null)
]
}
interact={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":69,"key_label":0,"unicode":101,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadButton,"resource_local_to_scene":false,"resource_name":"","device":-1,"button_index":0,"pressure":0.0,"pressed":false,"script":null)
]
}
remove_block={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":81,"key_label":0,"unicode":113,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadButton,"resource_local_to_scene":false,"resource_name":"","device":-1,"button_index":1,"pressure":0.0,"pressed":false,"script":null)
]
}
toggle_room={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":82,"key_label":0,"unicode":114,"location":0,"echo":false,"script":null)
, Object(InputEventJoypadButton,"resource_local_to_scene":false,"resource_name":"","device":-1,"button_index":3,"pressure":0.0,"pressed":false,"script":null)
]
}
choice_1={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":49,"key_label":0,"unicode":49,"location":0,"echo":false,"script":null)
]
}
choice_2={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":50,"key_label":0,"unicode":50,"location":0,"echo":false,"script":null)
]
}
choice_3={
"deadzone": 0.5,
"events": [Object(InputEventKey,"resource_local_to_scene":false,"resource_name":"","device":-1,"window_id":0,"alt_pressed":false,"shift_pressed":false,"ctrl_pressed":false,"meta_pressed":false,"pressed":false,"keycode":0,"physical_keycode":51,"key_label":0,"unicode":51,"location":0,"echo":false,"script":null)
]
}

[rendering]

renderer/rendering_method="${renderer}"
renderer/rendering_method.mobile="${renderer}"
`;
}

function makeMainTscn() {
  return `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]

[node name="Main" type="Node3D"]
script = ExtResource("1_main")
`;
}

function makeWebExportPresets() {
  return `[preset.0]

name="Web"
platform="Web"
runnable=true
dedicated_server=false
custom_features=""
export_filter="all_resources"
include_filter=""
exclude_filter=".wishsmith-cache/*,*.tmp"
export_path="dist/index.html"
encryption_include_filters=""
encryption_exclude_filters=""
encrypt_pck=false
encrypt_directory=false

[preset.0.options]

variant/thread_support=false
variant/extensions_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=false
html/canvas_resize_policy=2
html/focus_canvas_on_start=true
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
`;
}

function makeCurriculumCard(recipe) {
  const g = recipe.game || {};
  const curr = g.curriculum || {};
  const goals = (curr.learning_goals || []).map((x, i) => `${i + 1}. ${x}`).join('\n');
  const kitKind = recipe.technique_kit?.kind || g.genre_style || 'stations';

  const solutions = [];
  if (recipe.technique_kit?.kind === 'voxel_builder') {
    for (const m of recipe.technique_kit.missions || []) {
      solutions.push(`- **${m.id}:** ${m.prompt} (${JSON.stringify(m.validator)})`);
    }
  } else if (recipe.technique_kit?.kind === 'creature_collector') {
    for (const h of recipe.technique_kit.habitats || []) {
      solutions.push(`- **${h.species_name}:** ${h.clue} -> Token: \`${h.required_token}\``);
    }
  } else if (recipe.technique_kit?.kind === 'cozy_village') {
    for (const s of recipe.technique_kit.mail_route || []) {
      solutions.push(`- **Step ${s.step_order} (${s.event_tag}):** "${s.parcel_text}" -> Deliver to **${s.target_label}**`);
    }
  } else if (recipe.technique_kit?.kind === 'bridge_engineer') {
    for (const sp of recipe.technique_kit.spans || []) {
      solutions.push(`- **${sp.title}:** ${sp.clue} -> Structure: \`${sp.required_material}\``);
    }
  } else if (recipe.technique_kit?.kind === 'garden_alchemy') {
    for (const bd of recipe.technique_kit.beds || []) {
      solutions.push(`- **${bd.plant_name}:** Care sequence -> \`${(bd.care_steps || []).join(' -> ')}\``);
    }
  } else {
    for (const st of curr.stations || []) {
      const ans = (st.choices || [])[st.answer_index] ?? '';
      solutions.push(`- **${st.title}:** ${ans} — ${st.explanation || ''}`);
    }
  }

  return `# Parent Curriculum Card — ${g.title || recipe.id}

- **Age Rating:** \`${g.rating || 'kids_7'}\` · **Grade Band:** ${curr.grade_band || 'Elementary'} · **Est. Play Time:** 10–15 min
- **Subject Focus:** ${curr.subject || 'General'} · **Gameplay Kit:** \`${kitKind}\`
- **Privacy & COPPA-Minimal Guarantee:** 100% static client-side WebAssembly / offline desktop. Zero accounts, zero ads, zero purchases, zero third-party scripts, zero telemetry.

## Learning Goals
${goals}

## Controls (Keyboard & Xbox Controller)
- **Move:** \`WASD\` / Arrow Keys / Left Stick · **Jump:** \`Space\`
- **Primary Action (Place Block / Toss Token / Pick Up & Deliver / Inspect):** \`E\` / \`A\`
- **Select Pigment or Habitat Token (1 / 2 / 3):** \`1\`, \`2\`, \`3\`
- **Remove Voxel Block (Quarry):** \`Q\` / \`B\`
- **Visit Study Room / Reading Nook:** \`R\` / \`Y\`

## Parent Solution Key
${solutions.join('\n')}
`;
}

function stagePantryAndCustomAssets(recipe, absOut) {
  const map = {};
  const assetErrors = [];
  const modelsOutDir = join(absOut, 'assets', 'models');
  mkdirSync(modelsOutDir, { recursive: true });

  const pantryIndexPath = join(PANTRY_DIR, 'index.json');
  const pantryByRole = new Map();
  if (existsSync(pantryIndexPath)) {
    const pantry = JSON.parse(readFileSync(pantryIndexPath, 'utf8'));
    for (const a of pantry.assets || []) {
      if (!pantryByRole.has(a.role)) pantryByRole.set(a.role, []);
      pantryByRole.get(a.role).push(a);
    }
  }

  const wantedRoles = new Set(['cottage', 'tree', 'tall_grass', 'quarry_block', 'bridge_pad', 'banner', 'sky']);
  for (const customRole of Object.keys(recipe.custom_assets || {})) {
    wantedRoles.add(customRole);
  }
  for (const role of wantedRoles) {
    // Check bespoke creator custom_assets override first (fail fast if explicitly declared but missing/corrupt!)
    const customRel = recipe.custom_assets?.[role];
    if (customRel) {
      const customSrc = resolve(ROOT_DIR, customRel);
      if (!existsSync(customSrc)) {
        assetErrors.push({ code: 'RC-AST-03', path: `$.custom_assets.${role}`, detail: `custom GLB not found: ${customRel}` });
        continue;
      }
      const info = inspectGlbFile(customSrc);
      if (!info.ok) {
        assetErrors.push({ code: 'RC-AST-03', path: `$.custom_assets.${role}`, detail: `invalid custom GLB '${customRel}': ${info.error}` });
        continue;
      }
      if (info.externalImages && info.externalImages.length > 0) {
        assetErrors.push({
          code: 'RC-AST-03',
          path: `$.custom_assets.${role}`,
          detail: `custom GLB '${customRel}' references unembedded external image(s): ${info.externalImages.join(', ')}`,
        });
        continue;
      }
      const fname = `custom_${role}_${basename(customSrc)}`;
      const dst = join(modelsOutDir, fname);
      copyFileSync(customSrc, dst);
      const item = {
        res_path: `res://assets/models/${fname}`,
        max_y: Math.max(0.25, info.maxY),
        pivot_y_offset: Math.abs(info.minY) > 0.02 ? Number((-info.minY).toFixed(4)) : 0.0,
        custom: true,
      };
      map[role] = { ...item, variants: [item] };
      continue;
    }

    const entries = (pantryByRole.get(role) || []).slice(0, 4);
    const stagedVariants = [];
    for (const entry of entries) {
      const src = join(PANTRY_DIR, entry.file);
      if (existsSync(src)) {
        const fname = basename(entry.file);
        copyFileSync(src, join(modelsOutDir, fname));
        stagedVariants.push({
          res_path: `res://assets/models/${fname}`,
          max_y: Math.max(0.25, Number(entry.max_y || 1.0)),
          pivot_y_offset: Number(entry.pivot_y_offset || 0.0),
          license: entry.license,
          custom: false,
        });
      }
    }
    if (stagedVariants.length > 0) {
      map[role] = { ...stagedVariants[0], variants: stagedVariants };
    }
  }

  writeFileSync(join(absOut, 'data', 'pantry_map.json'), JSON.stringify(map, null, 2) + '\n', 'utf8');
  return { map, assetErrors };
}

export function compileRecipe(recipePath, outDir) {
  const absRecipe = resolve(recipePath);
  const absOut = resolve(outDir);
  const validation = validateRecipeFile(absRecipe);
  if (!validation.ok) {
    return { ok: false, errors: validation.errors, outDir: absOut };
  }
  const recipe = validation.recipe;
  const canonicalJson = JSON.stringify(recipe, null, 2) + '\n';
  const recipeSha256 = createHash('sha256').update(canonicalJson, 'utf8').digest('hex');

  mkdirSync(join(absOut, 'data'), { recursive: true });
  mkdirSync(join(absOut, 'scenes'), { recursive: true });
  mkdirSync(join(absOut, 'scripts', 'kits'), { recursive: true });

  const baked = {
    ...recipe,
    _meta: {
      recipe_sha256: recipeSha256,
      compiler: 'wishsmith-doubt-kit/compile_recipe.mjs',
      engine: 'godot-4.4.1',
    },
  };

  writeFileSync(join(absOut, 'project.godot'), makeProjectGodot(recipe), 'utf8');
  writeFileSync(join(absOut, 'export_presets.cfg'), makeWebExportPresets(), 'utf8');
  writeFileSync(join(absOut, 'CURRICULUM_CARD.md'), makeCurriculumCard(recipe), 'utf8');
  writeFileSync(join(absOut, 'data', 'recipe_baked.json'), JSON.stringify(baked, null, 2) + '\n', 'utf8');
  writeFileSync(join(absOut, 'scenes', 'main.tscn'), makeMainTscn(), 'utf8');

  const gdFiles = ['main.gd', 'world_builder.gd', 'char_rig.gd', 'player_controller.gd', 'hud.gd'];
  for (const f of gdFiles) {
    copyFileSync(join(TEMPLATES_DIR, f), join(absOut, 'scripts', f));
  }
  const kitFiles = ['voxel_kit.gd', 'creature_kit.gd', 'cozy_kit.gd', 'bridge_kit.gd', 'garden_kit.gd'];
  for (const kf of kitFiles) {
    const src = join(TEMPLATES_DIR, 'kits', kf);
    if (existsSync(src)) copyFileSync(src, join(absOut, 'scripts', 'kits', kf));
  }

  const { map: pantryMap, assetErrors } = stagePantryAndCustomAssets(recipe, absOut);
  if (assetErrors.length > 0) {
    return { ok: false, errors: assetErrors, outDir: absOut };
  }

  return {
    ok: true,
    id: recipe.id,
    title: recipe.game.title,
    genre_style: recipe.game.genre_style,
    technique_kit: recipe.technique_kit?.kind || null,
    pantry_models_staged: Object.keys(pantryMap).length,
    recipe_sha256: recipeSha256,
    outDir: absOut,
    files: [
      'project.godot',
      'export_presets.cfg',
      'CURRICULUM_CARD.md',
      'data/recipe_baked.json',
      'data/pantry_map.json',
      'scenes/main.tscn',
      ...gdFiles.map((f) => `scripts/${f}`),
      ...kitFiles.map((f) => `scripts/kits/${f}`),
    ],
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes('--json');
  let outDir = null;
  let target = 'godot';
  let recipePath = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' && args[i + 1]) {
      outDir = args[++i];
    } else if (args[i] === '--target' && args[i + 1]) {
      target = args[++i];
    } else if (!args[i].startsWith('--') && !recipePath) {
      recipePath = args[i];
    }
  }
  if (!recipePath) {
    console.error('Usage: compile_recipe.mjs <recipe.json> [--target godot|web] --out <dir> [--json]');
    process.exit(2);
  }
  const parsedRaw = JSON.parse(readFileSync(resolve(recipePath), 'utf8'));
  const targetDir =
    outDir ||
    (target === 'web'
      ? `build-web/${parsedRaw?.id || 'game'}`
      : parsedRaw?.export_target?.output_dir || `build/${parsedRaw?.id || 'game'}`);
  const res = target === 'web' ? compileWebRecipe(recipePath, targetDir) : compileRecipe(recipePath, targetDir);
  if (jsonFlag) {
    console.log(JSON.stringify(res, null, 2));
  } else if (res.ok) {
    console.log(
      target === 'web'
        ? `COMPILE ok target=web id=${res.id} kit=${res.technique_kit || 'classic'} sha=${res.recipe_sha256.slice(0, 12)} out=${res.outDir}`
        : `COMPILE ok target=godot id=${res.id} kit=${res.technique_kit || 'classic'} glbs=${res.pantry_models_staged} sha=${res.recipe_sha256.slice(0, 12)} out=${res.outDir}`,
    );
  } else {
    for (const err of res.errors.slice(0, 12)) {
      console.log(`${err.code} ${err.path} ${err.detail}`);
    }
    console.log(`COMPILE fail ${res.errors.length}`);
  }
  process.exit(res.ok ? 0 : 1);
}
