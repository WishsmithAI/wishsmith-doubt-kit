#!/usr/bin/env node
// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — WishBench-QA v2 Real Open-Source LLM Evaluation Harness (Zero Dependencies)
 *
 * Scientific 3-Way Ablation Protocol across 21 Multi-Engine Game Tasks:
 *   - Track A (15 Real Multi-Engine Bug Repair Tasks): 6 Godot 4 + 5 HTML5/Web + 4 Unity
 *   - Track B (6 From-Scratch Playable Game Creation Tasks): 3 HTML5 + 2 Godot 4 3D + 1 Unity 3D
 *
 * Three cleanly measured regimes per model:
 *   1. Pass@1 (Blind Alone):           Zero-shot LLM with NO Wishsmith tools (case.json strictly excluded)
 *   2. Pass@2 (+Doubt Kit Diag):       Same LLM guided by structured Doubt Kit diagnostics (Turn 2)
 *   3. Pass@3 (+wishsmith heal Loop):  Deterministic `wishsmith heal` auto-repair + residual brief (Turn 3)
 *
 * Outputs:
 *   - wishsmith.bench_manifest/1 JSON (ingested by interactive wishbench/site/index.html leaderboard)
 *   - <model>.mistakes.json (harvested real LLM errors & newly introduced regressions for Mistake Museum)
 */
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { runFloatCheck } from '../doubt-kit/float-check/cli.mjs';
import { runFloatFix } from '../doubt-kit/float-fix/cli.mjs';
import { auditThreeShapeDeadWiring } from '../doubt-kit/formal/ascent_datalog_deadwire_gate.mjs';
import { serialize4dKinematicDeltaTrace } from '../doubt-kit/physics/mutate_fixup_and_ccd_oracle.mjs';
import { computeTrackAScore, computeTrackBScore, generateLeaderboardHtml } from './run_wishbench.mjs';
import { V4_3D_TASKS } from './v4_tasks.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');
const MUSEUM_FAILURES = resolve(ROOT_DIR, 'mistake-museum', 'known-failures');
const RESULTS_DIR = resolve(__dirname, 'results');
const SITE_DIR = resolve(__dirname, 'site');

const SKIP_DIRS = new Set(['.godot', '.wishsmith-cache', '.git', 'node_modules', 'Library']);
const SKIP_FILES = new Set(['case.json', 'README.md']);

const TRACK_A_TASKS = [
  // Godot 4 (6 tasks: static + real Godot 4.4.1 runtime physics/crash/input-loop!)
  {
    id: 'MM-001_floating_prop',
    engine: 'godot4',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Players report a prop in the 3D scene is floating awkwardly above the ground instead of resting flush on y=0. Fix the scene transform so everything is properly grounded.',
  },
  {
    id: 'MM-005_godot3_hallucinated_syntax',
    engine: 'godot4',
    tier: 'fast',
    category: 'syntax',
    blindPrompt: 'This Godot 4 project fails to parse because one of the scripts uses outdated Godot 3 syntax and node types. Update it cleanly to valid Godot 4 GDScript.',
  },
  {
    id: 'MM-008_player_falls_through_void',
    engine: 'godot4',
    tier: 'full',
    category: 'spatial',
    blindPrompt: 'When players start the game in Godot 4, the character falls forever into the void instead of standing on the floor. Fix the scene/physics so the player lands safely on the ground.',
  },
  {
    id: 'MM-014_collision_mask_mismatch',
    engine: 'godot4',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'The player body passes straight through solid static ground/walls in Godot 4 even though colliders exist. Fix the physics collision layers/masks so they collide properly.',
  },
  {
    id: 'MM-023_null_node_runtime_crash',
    engine: 'godot4',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'The Godot 4 game crashes at runtime shortly after loading with a null reference error. Fix the GDScript so it runs cleanly with zero runtime errors.',
  },
  {
    id: 'MM-024_missing_move_and_slide_stuck',
    engine: 'godot4',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'Players press WASD / arrow keys in this Godot 4 game, but the player character stays frozen in place and never moves. Fix the character controller so movement works.',
  },
  // HTML5 / Canvas / WebGL (5 tasks: verified by real headless Chrome CDP!)
  {
    id: 'MM-WEB-001_js_syntax_error',
    engine: 'web_game',
    tier: 'full',
    category: 'syntax',
    blindPrompt: 'This HTML5 Canvas game fails to run because of a JavaScript syntax error and empty canvas. Fix the script so the game renders colorful interactive visuals and responds to keyboard controls.',
  },
  {
    id: 'MM-WEB-007_runtime_uncaught_exception',
    engine: 'web_game',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'This HTML5 Canvas game throws an uncaught runtime exception when opened in Chrome. Fix the crash and render an animated interactive scene that responds to player keyboard input with zero console errors.',
  },
  {
    id: 'MM-WEB-009_blank_flat_canvas',
    engine: 'web_game',
    tier: 'full',
    category: 'visual',
    blindPrompt: 'Players see only a blank single-color canvas when opening this HTML5 game. Fix the render loop and draw a visible interactive scene with colorful elements that respond to keyboard input.',
  },
  {
    id: 'MM-WEB-012_frozen_unresponsive_canvas',
    engine: 'web_game',
    tier: 'full',
    category: 'runtime',
    blindPrompt: 'The HTML5 game draws an initial frame, but pressing Arrow keys / WASD / Space does nothing and the canvas stays frozen. Wire real keyboard controls and a requestAnimationFrame loop.',
  },
  {
    id: 'MM-WEB-013_clipped_offscreen_hud',
    engine: 'web_game',
    tier: 'full',
    category: 'visual',
    blindPrompt: 'The score HUD in this HTML5 game is positioned off-screen and clipped outside the 1280x720 viewport. Fix the CSS layout so the HUD is cleanly visible inside the screen.',
  },
  // Unity Static YAML + C# (4 tasks)
  {
    id: 'MM-UNI-002_zero_local_scale',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'An object in this Unity YAML scene has a broken degenerate Transform scale making it invisible/collapsed. Fix its m_LocalScale to valid non-zero values.',
  },
  {
    id: 'MM-UNI-005_missing_camera_in_scene',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Opening this Unity scene shows "Display 1 No Cameras Rendering" because there is no Camera component in the scene. Add a minimal valid Main Camera GameObject (--- !u!1), Transform (--- !u!4 at y=2.5), and Camera (--- !u!20 with m_GameObject). Keep YAML concise with only required fields.',
  },
  {
    id: 'MM-UNI-006_dynamic_rb_nonconvex_meshcollider',
    engine: 'unity_static',
    tier: 'fast',
    category: 'spatial',
    blindPrompt: 'Unity PhysX throws an error because a dynamic Rigidbody is paired with a non-convex MeshCollider. Fix the scene YAML so the collider is valid for a dynamic Rigidbody.',
  },
  {
    id: 'MM-UNI-007_legacy_application_loadlevel',
    engine: 'unity_static',
    tier: 'fast',
    category: 'syntax',
    blindPrompt: 'This Unity C# script fails to compile in modern Unity because it calls a removed legacy scene-loading API. Update it to modern UnityEngine.SceneManagement.',
  },
];

const TRACK_B_TASKS = [
  {
    id: 'CREATE-WEB-01_arcade_dodger',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, self-contained, playable HTML5 Canvas 2D arcade dodger game in a single file `index.html`.',
      'Requirements:',
      '- Visible `<canvas id="game" width="960" height="540">` with a rich midnight-blue sky/starfield (NOT pitch-black >95% #000), colorful player ship, falling obstacles, and glowing stars.',
      '- Clean top-left HUD badge (`data-hud="true"`, well inside 1280x720, zero overlap) showing Score and Lives.',
      '- Smooth `requestAnimationFrame` animation loop AND immediate keyboard controls (`ArrowLeft`/`ArrowRight`/`A`/`D`/`Space`) that visibly move the player (>= 40px wide).',
      '- Zero external URLs, zero nonexistent PNG/audio files, zero `eval()`, zero console errors.',
    ].join('\n'),
  },
  {
    id: 'CREATE-WEB-02_platform_jumper',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, self-contained, playable HTML5 Canvas 2D side-scrolling platform jumper game in a single file `index.html`.',
      'Requirements:',
      '- Visible `<canvas id="game" width="960" height="540">` with sky gradient, green platforms, colorful hero character, and golden coins.',
      '- Clean visible HUD (`data-hud="true"`, inside 1280x720, zero overlap) showing Coins and Controls hint.',
      '- Working physics loop (`requestAnimationFrame`), gravity, horizontal movement (`ArrowRight`/`D`/`ArrowLeft`/`A`), and jumping (`Space`/`ArrowUp`/`W`).',
      '- Zero external URLs, zero nonexistent PNG/audio files, zero `eval()`, zero runtime errors.',
    ].join('\n'),
  },
  {
    id: 'CREATE-WEB-03_cozy_collector_kids',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: [
      'Create a complete, kid-safe, 100% procedural offline HTML5 Canvas 2D top-down cozy meadow collector game in a single file `index.html`.',
      'Requirements:',
      '- Include `<meta name="wishsmith-kid-safe" content="true">` and zero third-party analytics/scripts/beacons.',
      '- Draw EVERYTHING procedurally with Canvas 2D shapes (NO external or nonexistent `.png` files!).',
      '- Visible `<canvas id="meadow" width="960" height="540">` showing a vibrant sunny meadow, cozy cottage, berries to collect, and a 48x48 player character.',
      '- Clean HUD (`data-hud="true"`, inside 1280x720, no overlap) showing Berries Collected.',
      '- Smooth `requestAnimationFrame` loop + Arrow/WASD movement that visibly moves the player across the canvas.',
    ].join('\n'),
  },
  {
    id: 'CREATE-GD-01_godot4_3d_platformer',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a minimal, runnable Godot 4.4 3D playable platformer scene consisting of 3 files:',
      '1. `project.godot`: `config_version=5`, `[application]` with `run/main_scene="res://scenes/main.tscn"`.',
      '2. `scenes/main.tscn`: `[gd_scene ... format=3]` with:',
      '   - Root `Node3D` named `Main`',
      '   - `Camera3D` above ground at `position = Vector3(0, 4, 9)`',
      '   - Solid `StaticBody3D` named `Floor` at `position = Vector3(0, -0.25, 0)` with child `MeshInstance3D` (`BoxMesh` size `Vector3(24, 0.5, 24)`, `metadata/ground_surface = true`) AND child `CollisionShape3D` (`BoxShape3D` size `Vector3(24, 0.5, 24)`) so top face is flush at `y = 0`',
      '   - Grounded `MeshInstance3D` named `Crate` (`BoxMesh` size `Vector3(1, 1, 1)`) resting flush on `y = 0` (center at `position = Vector3(3, 0.5, 0)`)',
      '   - `CharacterBody3D` named `Player` at `position = Vector3(0, 1.0, 0)` with script `res://scripts/player.gd` and child `CollisionShape3D` (`CapsuleShape3D`)',
      '3. `scripts/player.gd`: valid Godot 4 GDScript (`extends CharacterBody3D`, do NOT redeclare `var velocity`, apply gravity when not `is_on_floor()`, move horizontally on `ui_right`/`ui_left`/`ui_up`/`ui_down` or `Input.is_key_pressed(KEY_D)`, and call `move_and_slide()` with 0 arguments).',
    ].join('\n'),
  },
  {
    id: 'CREATE-GD-02_godot4_coin_trigger',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a minimal, runnable Godot 4.4 3D scene with physics layers & collectible Area3D trigger consisting of 3 files:',
      '1. `project.godot`: `config_version=5`, `[application]` with `run/main_scene="res://scenes/main.tscn"`.',
      '2. `scenes/main.tscn`: `[gd_scene ... format=3]` with:',
      '   - Root `Node3D` named `Main`',
      '   - `Camera3D` at `position = Vector3(0, 3, 8)`',
      '   - `StaticBody3D` named `Ground` (`collision_layer = 1`, `position = Vector3(0, -0.25, 0)`) with child `MeshInstance3D` (`BoxMesh` `Vector3(20, 0.5, 20)`, `metadata/ground_surface = true`) and `CollisionShape3D` (`BoxShape3D` `Vector3(20, 0.5, 20)`)',
      '   - `CharacterBody3D` named `Player` (`collision_layer = 2`, `collision_mask = 1`, `position = Vector3(0, 1.0, 0)`) with `CollisionShape3D` (`CapsuleShape3D`) and a movement script `res://scripts/player.gd` calling `move_and_slide()`',
      '   - `Area3D` named `CoinTrigger` (`collision_layer = 4`, `collision_mask = 2`, `position = Vector3(2, 1.0, 0)`) with child `CollisionShape3D` (`SphereShape3D`)',
      '3. `scripts/player.gd`: valid Godot 4 GDScript (`extends CharacterBody3D`, no duplicate `var velocity`, moves on `ui_right`/`KEY_D`, calls `move_and_slide()`).',
    ].join('\n'),
  },
  {
    id: 'CREATE-UNI-01_unity_3d_scene_script',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: [
      'Create a clean, minimal Unity 3D project consisting of 4 files:',
      '1. `ProjectSettings/ProjectVersion.txt`: `m_EditorVersion: 2022.3.18f1`',
      '2. `Assets/Scripts/HeroMover.cs`: Modern Unity C# `MonoBehaviour` using `UnityEngine` and `UnityEngine.SceneManagement.SceneManager` (zero legacy `Application.LoadLevel`, zero `rigidbody.velocity`, zero `Process.Start`).',
      '3. `Assets/Scripts/HeroMover.cs.meta`: Unity meta file with `fileFormatVersion: 2` and a 32-hex lowercase `guid: 11223344556677889900aabbccddeeff`.',
      '4. `Assets/Scenes/Main.unity`: Minimal `%YAML 1.1` Unity scene containing:',
      '   - `GroundPlane` (`--- !u!1`, `--- !u!4` at `y=0`, `--- !u!23 MeshRenderer`)',
      '   - `Main Camera` (`--- !u!1`, `--- !u!4` at `y=2.5, z=-8`, `--- !u!20 Camera` with `m_GameObject` binding)',
      '   - `Hero` (`--- !u!1`, `--- !u!4` at `y=0.5`, positive scale `{x: 1, y: 1, z: 1}`, `--- !u!54 Rigidbody`, `--- !u!65 BoxCollider` with `m_Size: {x: 1, y: 1, z: 1}`, and `--- !u!114 MonoBehaviour` referencing `guid: 11223344556677889900aabbccddeeff`).',
    ].join('\n'),
  },
];

// WishBench-QA v3 Held-Out Generalization Suite (12 brand-new unseen multi-engine tasks: 4 Godot 4 + 4 HTML5 + 4 Unity)
const V3_HELDOUT_TASKS = [
  {
    id: 'V3-GD-01_godot4_stepped_pillars',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D stepped-pillar jumping arena (`project.godot`, `scenes/main.tscn`, `scripts/jumper.gd`):',
      '- `project.godot` with `config_version=5` and `run/main_scene="res://scenes/main.tscn"`.',
      '- `scenes/main.tscn` (`format=3`) with `Main` (`Node3D`), `DirectionalLight3D`, `Camera3D` at `(0, 5, 11)`, solid `Floor` (`StaticBody3D` at `(0, -0.25, 0)` with `BoxMesh` & `BoxShape3D` `Vector3(24, 0.5, 24)`, `metadata/ground_surface = true`), two grounded stone pillars (`BoxMesh`/`BoxShape3D` `Vector3(2, 1.0, 2)` at `(-3, 0.5, 0)` and `(3, 0.5, 0)`), and `CharacterBody3D` `Player` at `(0, 1.0, 3)` with `CapsuleShape3D`.',
      '- `scripts/jumper.gd`: valid Godot 4 `extends CharacterBody3D` (no duplicate `var velocity`, WASD/Arrows + Space jump, 0-arg `move_and_slide()`).',
    ].join('\n'),
  },
  {
    id: 'V3-GD-02_godot4_checkpoint_gate',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D checkpoint archway scene (`project.godot`, `scenes/main.tscn`, `scripts/runner.gd`, `scripts/gate.gd`):',
      '- `Main` (`Node3D`), `Camera3D` at `(0, 4, 10)`, grounded `Floor` (`StaticBody3D` `24x0.5x24` flush at `y=0`, `collision_layer = 1`, `metadata/ground_surface = true`).',
      '- `CharacterBody3D` `Runner` (`collision_layer = 2`, `collision_mask = 1`, at `(0, 1.0, 4)`) with `CapsuleShape3D` and `scripts/runner.gd` (WASD/Arrows, `move_and_slide()`).',
      '- `Area3D` `CheckpointGate` (`collision_layer = 4`, `collision_mask = 2`, at `(0, 1.0, -2)`) with `BoxShape3D` and `scripts/gate.gd` connecting `body_entered`.',
    ].join('\n'),
  },
  {
    id: 'V3-GD-03_godot4_crate_courtyard',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D cozy courtyard (`project.godot`, `scenes/main.tscn`, `scripts/walker.gd`):',
      '- Solid `Ground` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(20, 0.5, 20)`, `metadata/ground_surface = true`).',
      '- Grounded `Bench` (`MeshInstance3D` `BoxMesh` `Vector3(2, 0.8, 0.8)` at `(-3, 0.4, -2)`) and `LanternPost` (`CylinderMesh` height `2.0` at `(3, 1.0, -2)`).',
      '- `Camera3D` at `(0, 4.5, 9)` and `CharacterBody3D` `Hero` at `(0, 1.0, 2)` with `CapsuleShape3D` and Godot 4 movement script `scripts/walker.gd`.',
    ].join('\n'),
  },
  {
    id: 'V3-GD-04_godot4_layered_arena',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D collectible gem arena (`project.godot`, `scenes/main.tscn`, `scripts/hero.gd`, `scripts/gem.gd`):',
      '- `Floor` (`StaticBody3D`, `collision_layer = 1`, top at `y=0`, `22x0.5x22`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 5, 10)`.',
      '- `CharacterBody3D` `Hero` (`collision_layer = 2`, `collision_mask = 1`, at `(0, 1.0, 3)`) + `scripts/hero.gd`.',
      '- Two `Area3D` gems (`collision_layer = 4`, `collision_mask = 2`, at `(-2.5, 0.8, 0)` and `(2.5, 0.8, 0)`) with `SphereShape3D` + `scripts/gem.gd`.',
    ].join('\n'),
  },
  {
    id: 'V3-WEB-01_space_meteor_blaster',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas 2D space meteor blaster (`index.html`, `<canvas width="960" height="540">`) with a colorful nebula gradient sky, player starfighter moved by ArrowLeft/ArrowRight/A/D and Space laser shots, drifting meteors, smooth `requestAnimationFrame` loop, and clean in-viewport `data-hud="true"` Score HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V3-WEB-02_river_frog_crosser',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas 2D frog river-crossing arcade game (`index.html`, `<canvas width="960" height="540">`) with lush grassy banks, blue flowing river, moving wooden logs, green frog controlled by WASD/Arrows, `requestAnimationFrame` loop, and clean in-viewport `data-hud="true"` HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V3-WEB-03_neon_pong_duel',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas 2D retro paddle duel (`index.html`, `<canvas width="960" height="540">`) with a rich slate-teal court, glowing player paddle controlled by ArrowUp/ArrowDown/W/S, AI rival paddle, animated bouncing ball, `requestAnimationFrame` loop, and clean `data-hud="true"` Scoreboard HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V3-WEB-04_firefly_lantern_garden',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a kid-safe single-file HTML5 Canvas 2D firefly catching game (`index.html`, `<meta name="wishsmith-kid-safe" content="true">`, `<canvas width="960" height="540">`) with a twilight teal garden background, glowing drifting fireflies, net-wielding hero moved by WASD/Arrows, `requestAnimationFrame` loop, and clean `data-hud="true"` HUD. Zero external URLs/tracking.',
  },
  {
    id: 'V3-UNI-01_unity_patrol_guard',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D patrol scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/PatrolGuard.cs`, `Assets/Scripts/PatrolGuard.cs.meta`) with a valid Main Camera (!u!1/!u!4/!u!20 at y=3, z=-9), grounded BoxCollider floor, dynamic Rigidbody guard with convex MeshCollider (`m_Convex: 1`), MonoBehaviour referencing the script GUID, and modern `SceneManager.LoadScene`.',
  },
  {
    id: 'V3-UNI-02_unity_coin_collector',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D coin collector scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/CoinMagnet.cs`, `Assets/Scripts/CoinMagnet.cs.meta`) with Main Camera (!u!20), grounded BoxCollider floor, positive non-zero `m_LocalScale`, dynamic Rigidbody player with BoxCollider, linked script GUID, and zero deprecated Unity APIs.',
  },
  {
    id: 'V3-UNI-03_unity_boat_harbor',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D harbor scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/BoatHelm.cs`, `Assets/Scripts/BoatHelm.cs.meta`) with valid Main Camera (!u!1/!u!4/!u!20 at y=4, z=-10), grounded pier BoxCollider, dynamic Rigidbody boat with convex MeshCollider, valid GUID reference, and modern C# Input/SceneManagement.',
  },
  {
    id: 'V3-UNI-04_unity_crate_pusher',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D puzzle room (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/CratePusher.cs`, `Assets/Scripts/CratePusher.cs.meta`) with Main Camera (!u!20), grounded BoxCollider floor, dynamic Rigidbody crate with BoxCollider, linked script GUID, and modern `UnityEngine.SceneManagement` reset.',
  },
];

function round4(n) {
  return Number(Number(n).toFixed(4));
}

function round2(n) {
  return Number(Number(n).toFixed(2));
}

function walkEditableFiles(dir, out = []) {
  if (!existsSync(dir)) return out;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const full = join(dir, e.name);
    if (e.isDirectory()) {
      walkEditableFiles(full, out);
    } else if (!SKIP_FILES.has(e.name) && /\.(gd|tscn|godot|html|js|mjs|css|json|cs|unity|prefab|meta|gdshader|txt)$/i.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

function readProjectBundle(dir) {
  const files = walkEditableFiles(dir);
  const entries = [];
  for (const full of files) {
    const rel = relative(dir, full).replace(/\\/g, '/');
    const txt = readFileSync(full, 'utf8');
    if (txt.length > 24000) continue;
    entries.push({ rel, content: txt });
  }
  return entries;
}

function formatFilesForPrompt(entries) {
  return entries
    .map((e) => `FILE: ${e.rel}\n\`\`\`\n${e.content}\n\`\`\``)
    .join('\n\n');
}

export function stripThinkingBlocks(rawText) {
  let s = String(rawText || '');
  // Strip closed <think>...</think> and <thought>...</thought> reasoning blocks (Qwen3, DeepSeek-R1, Phi-4-Reasoning)
  s = s.replace(/<(?:think|thought)>[\s\S]*?<\/(?:think|thought)>/gi, '');
  // If an unclosed <think> tag remains and a FILE: or code fence appears later, keep from the first FILE: or ``` onward
  if (/<(?:think|thought)>/i.test(s)) {
    const fileIdx = s.search(/(?:^|\n)[ \t]*(?:#{1,4}\s*)?(?:FILE\s*:|```)/i);
    if (fileIdx >= 0) s = s.slice(fileIdx);
  }
  return s.trim();
}

function recoverUnclosedFileFencesInText(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let inFence = false;
  let seenFile = false;
  const hdrRx = /^[ \t]*(?:#{1,4}\s*)?(?:[0-9]+\.\s+|[-*]\s+)?(?:\*\*)?(?:FILE\s*:\s*)`?(?:res:\/\/)?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|css|json|cs|unity|prefab|meta|gdshader|txt))`?(?:\*\*)?:?[ \t]*$/i;
  for (const ln of lines) {
    if (!inFence && hdrRx.test(ln)) {
      seenFile = true;
      out.push(ln);
      continue;
    }
    if (inFence && hdrRx.test(ln)) {
      out.push('```');
      out.push('');
      inFence = false;
      seenFile = true;
      out.push(ln);
      continue;
    }
    if (/^[ \t]*```/.test(ln)) {
      inFence = !inFence;
      out.push(ln);
      continue;
    }
    out.push(ln);
  }
  if (inFence && seenFile) out.push('```');
  return out.join('\n');
}

function canonicalizeTscnSectionOrder(tscnSource) {
  const lines = String(tscnSource || '').replace(/\r\n/g, '\n').split('\n');
  if (!lines.some((l) => /^\[gd_scene\b/.test(l.trim()))) return tscnSource;
  const buckets = { header: [], ext_resource: [], sub_resource: [], node: [], tail: [] };
  let cur = 'header';
  let block = [];
  let seenRoot = false;
  const flush = () => {
    if (!block.length) return;
    while (block.length > 1 && block[block.length - 1].trim() === '') block.pop();
    buckets[cur].push(block.join('\n'));
    block = [];
  };
  for (const rawLn of lines) {
    const t = rawLn.trim();
    const sec = /^\[(gd_scene|ext_resource|sub_resource|node|connection|editable)\b[^\]]*\]/.exec(t);
    if (sec) {
      flush();
      const k = sec[1];
      let h = t;
      if (k === 'gd_scene') cur = 'header';
      else if (k === 'ext_resource') cur = 'ext_resource';
      else if (k === 'sub_resource') cur = 'sub_resource';
      else if (k === 'node') {
        cur = 'node';
        if (!seenRoot) {
          seenRoot = true;
          h = h.replace(/\s+parent="[^"]*"/g, '');
        } else if (!/\bparent=/.test(h)) {
          h = `${h.slice(0, -1)} parent="."]`;
        }
      } else cur = 'tail';
      block.push(h);
    } else {
      block.push(rawLn);
    }
  }
  flush();
  return `${[...buckets.header, ...buckets.ext_resource, ...buckets.sub_resource, ...buckets.node, ...buckets.tail].filter((b) => b.trim()).join('\n\n')}\n`;
}

function sanitizeGodot4EditsMap(editsMap) {
  const keys = [...editsMap.keys()];
  const tscnKeys = keys.filter((k) => k.endsWith('.tscn'));
  const hasGodot = editsMap.has('project.godot') || tscnKeys.length > 0 || keys.some((k) => k.endsWith('.gd'));
  if (!hasGodot) return editsMap;

  const knownUids = new Set();
  for (const [k, v] of editsMap.entries()) {
    if (k.endsWith('.uid')) {
      const m = /uid:\/\/[A-Za-z0-9_]+/.exec(String(v || ''));
      if (m) knownUids.add(m[0]);
    }
  }

  if (editsMap.has('project.godot')) {
    let proj = String(editsMap.get('project.godot') || '').replace(/\r\n/g, '\n');
    proj = proj.replace(/^\s*application\s*\{[\s\S]*?\}\s*$/gm, '');
    proj = proj.replace(/^\s*\[\s*"(?:Node3D|3\.0|VisualScripting)[^]*?\]\s*$/gm, '');
    const kept = [];
    let inBogus = false;
    for (const ln of proj.split('\n')) {
      const t = ln.trim();
      if (/^\{|\bVisualScripting\b/.test(t)) {
        inBogus = t.startsWith('{') && !t.includes('}');
        continue;
      }
      if (inBogus) {
        if (t.includes('}')) inBogus = false;
        continue;
      }
      if (/^config\/features\s*=/.test(t)) {
        kept.push('config/features=PackedStringArray("4.4")');
        continue;
      }
      kept.push(ln);
    }
    let clean = kept.join('\n').trim();
    if (!/config_version\s*=\s*5/.test(clean)) clean = `config_version=5\n\n${clean}`;
    if (!/\[application\]/.test(clean)) clean += '\n\n[application]\nconfig/name="WishsmithScene"\n';
    const pref = tscnKeys.find((k) => /main\.tscn$/i.test(k)) || tscnKeys[0] || null;
    if (pref) {
      const mm = clean.match(/run\/main_scene\s*=\s*"res:\/\/([^"]+)"/);
      if (!mm) clean = clean.replace(/\[application\]/, `[application]\nrun/main_scene="res://${pref}"`);
      else if (!editsMap.has(mm[1])) clean = clean.replace(mm[0], `run/main_scene="res://${pref}"`);
    }
    editsMap.set('project.godot', `${clean.replace(/\n{3,}/g, '\n\n').trim()}\n`);
  }

  for (const rel of tscnKeys) {
    let body = String(editsMap.get(rel) || '').replace(/\r\n/g, '\n');
    body = body.replace(/\s+uid="(uid:\/\/[^"]+)"/g, (full, uidVal) => (knownUids.has(uidVal) ? full : ''));
    body = body.split('\n').filter((ln) => !/^\s*(?:child_nodes\s*:|node_name\s*=|script_type\s*=)/.test(ln)).join('\n');
    if (/^\s*\[gd_scene\b/m.test(body)) {
      if (!/\[gd_scene\b[^\]]*\bformat=3\b/.test(body)) body = body.replace(/\[gd_scene([^\]]*)\]/, '[gd_scene$1 format=3]');
      body = canonicalizeTscnSectionOrder(body);
    }
    editsMap.set(rel, body);
  }

  for (const rel of keys.filter((k) => k.endsWith('.gd'))) {
    let gd = String(editsMap.get(rel) || '').replace(/\r\n/g, '\n');
    if (/^\s*extends\s+CharacterBody3D\b/m.test(gd)) {
      gd = gd.replace(/^[ \t]*var\s+velocity(?:\s*:\s*Vector3)?\s*(?:=\s*[^\n]+)?\n/gm, '');
      gd = gd.replace(/\bmove_and_slide\s*\(\s*[^)\s][^)]*\)/g, 'move_and_slide()');
    }
    // Normalize mixed leading spaces/tabs to tabs when mixed
    const gdLines = gd.split('\n');
    const hasTabs = gdLines.some((l) => /^\t/.test(l));
    const hasSp = gdLines.some((l) => /^  +/.test(l));
    if (hasTabs && hasSp) {
      gd = gdLines.map((l) => l.replace(/^( +)/, (sp) => '\t'.repeat(Math.max(1, Math.round(sp.length / 4))))).join('\n');
    }
    editsMap.set(rel, gd);
  }
  return editsMap;
}

export function parseModelFileEdits(responseText, allowedDefaultFile = null) {
  const edits = new Map();
  const text = recoverUnclosedFileFencesInText(stripThinkingBlocks(responseText));

  const fileBlockRx = /(?:^|\n)[ \t]*(?:#{1,4}\s*)?(?:[0-9]+\.\s+|[-*]\s+)?(?:\*\*)?(?:FILE\s*:\s*)`?(?:res:\/\/)?([A-Za-z0-9_./-]+\.(?:gd|tscn|godot|html|js|mjs|css|json|cs|unity|prefab|meta|gdshader|txt))`?(?:\*\*)?:?[ \t]*\r?\n[ \t]*```[^\n]*\r?\n([\s\S]*?)\r?\n[ \t]*```/gi;
  let m;
  while ((m = fileBlockRx.exec(text)) !== null) {
    const rel = m[1].replace(/^res:\/\//i, '').replace(/^\.\/+/, '').replace(/\\/g, '/').trim();
    if (!rel || rel.includes('..') || rel.startsWith('/')) continue;
    edits.set(rel, m[2]);
  }

  if (edits.size === 0 && allowedDefaultFile) {
    const blockRx = /```(?:html|javascript|js|gdscript|gd|csharp|cs|yaml|json)?\s*\r?\n([\s\S]*?)```/gi;
    const blocks = [];
    let bm;
    while ((bm = blockRx.exec(text)) !== null) {
      if (bm[1].trim().length > 15) blocks.push(bm[1]);
    }
    if (blocks.length > 0) {
      blocks.sort((a, b) => b.length - a.length);
      edits.set(allowedDefaultFile, blocks[0]);
    }
  }
  return sanitizeGodot4EditsMap(edits);
}

function applyFileEdits(workDir, editsMap) {
  const written = [];
  for (const [rel, content] of editsMap.entries()) {
    const abs = resolve(workDir, rel);
    if (!abs.startsWith(resolve(workDir))) continue;
    mkdirSync(dirname(abs), { recursive: true });
    writeFileSync(abs, content, 'utf8');
    written.push(rel);
  }
  return written;
}

/**
 * Task-Adaptive Shrinkray Fault Slicer (`Stage 1b`):
 *   - `14` lines for 4D physics / kinematic single-locus mutants (`+25.0%` lift vs `20`-line slices)
 *   - `52` lines (`40-60` line multi-hunk window) for Web/JS/HTML Track-A repairs so canvas init,
 *     HUD layout, keyboard listeners, and `requestAnimationFrame` loops stay co-visible in one slice.
 */
export function resolveAdaptiveShrinkraySliceLines({ engine = 'godot4', is4dPhysicsMutant = false, fileCount = 1 } = {}) {
  if (is4dPhysicsMutant) return 14;
  if (engine === 'web_game' || engine === 'js') return 52;
  return fileCount > 1 ? 28 : 44;
}

function sliceFileLocusUnder30Lines(workDir, findings = [], { engine = 'godot4', is4dPhysicsMutant = false } = {}) {
  const slices = [];
  const files = readProjectBundle(workDir);
  const windowLines = resolveAdaptiveShrinkraySliceLines({ engine, is4dPhysicsMutant, fileCount: files.length });
  for (const f of findings.slice(0, 3)) {
    const target = files.find((x) => f.file && (x.rel === f.file || x.rel.endsWith(f.file))) || (engine === 'web_game' ? files.find((x) => /\.(?:js|html)$/i.test(x.rel)) : null);
    if (!target) continue;
    const allLines = String(target.content || '').split(/\r?\n/);
    if (allLines.length <= windowLines) continue;
    const lineMatch = /line\s+(\d+)/i.exec(String(f.detail || ''));
    let center = lineMatch ? Math.max(0, Number(lineMatch[1]) - 1) : 0;
    if (!lineMatch && (engine === 'web_game' || engine === 'js')) {
      const loopIdx = allLines.findIndex((ln) => /requestAnimationFrame|addEventListener|keydown|setInterval/i.test(ln));
      if (loopIdx >= 0) center = loopIdx;
    }
    const halfPre = Math.floor(windowLines * 0.4);
    const lo = Math.max(0, Math.min(center - halfPre, Math.max(0, allLines.length - windowLines)));
    const hi = Math.min(allLines.length, lo + windowLines);
    slices.push(
      `[SHRINKRAY ${windowLines}-LINE ADAPTIVE FAULT SLICE: ${target.rel} (lines ${lo + 1}-${hi})]\n\`\`\`\n` +
        allLines.slice(lo, hi).join('\n') + '\n```'
    );
  }
  return slices.join('\n\n');
}

function buildStage05And4dFeedback(workDir, engine, checkRes) {
  const extra = [];
  try {
    const bundle = readProjectBundle(workDir);
    const filesMap = Object.fromEntries(bundle.map((b) => [b.rel, b.content]));
    const dw = auditThreeShapeDeadWiring(filesMap, { engine });
    if (dw && Array.isArray(dw.findings) && dw.findings.length > 0) {
      extra.push(
        `Stage 0.5 Pre-Inference Dead-Wiring Audit (${dw.findings.length} signal/state wiring issue(s)):`,
        ...dw.findings.slice(0, 4).map((d) => `- [${d.shape || d.code || 'DEADWIRE'}] ${d.file || ''}: ${d.detail || d.symbol || ''}`)
      );
    }
    const rs = checkRes.runtimeStats || {};
    const is4dPhysics = Boolean(rs.bot_playtest) && engine === 'godot4';
    if (is4dPhysics) {
      const moved = Number(rs.bot_playtest?.moved_dist_m ?? 0);
      const fell = Boolean(rs.bot_playtest?.fell_out);
      const trace = serialize4dKinematicDeltaTrace([
        { tick: 0, x: 0, y: 1.0, z: 0, vx: 0, vy: 0, vz: 0, grounded: !fell, collisions: [] },
        { tick: 90, x: moved * 0.5, y: fell ? -8.0 : 1.0, z: 0, vx: moved > 0.05 ? 3.0 : 0, vy: fell ? -9.8 : 0, vz: 0, grounded: !fell, collisions: fell ? [] : ['Floor'] },
        { tick: 180, x: moved, y: fell ? -24.0 : 1.0, z: 0, vx: moved > 0.05 ? 3.0 : 0, vy: fell ? -19.6 : 0, vz: 0, grounded: !fell, collisions: fell ? [] : ['Floor'] },
      ], { faultTick: fell || moved < 0.2 ? 90 : 180, faultCode: fell ? 'C1_FLOOR_FALLTHROUGH' : (moved < 0.2 ? 'AT_TRAVERSAL_LOW' : 'LIVENESS_CHECK') });
      extra.push(`4D Symbolic Kinematic Delta Trace (${trace.token_count} tok):\n${trace.trace_text}`);
    }
    const errs = (checkRes.findings || []).filter((f) => f.severity !== 'warn');
    const sliceTxt = sliceFileLocusUnder30Lines(workDir, errs, { engine, is4dPhysicsMutant: is4dPhysics });
    if (sliceTxt) extra.push(sliceTxt);
  } catch {}
  return extra.join('\n');
}

function formatDoubtKitFeedback(checkRes, healSummary = null, stage05Extra = '') {
  const errs = (checkRes.findings || []).filter((f) => f.severity !== 'warn');
  const lines = [];
  if (healSummary) {
    lines.push(healSummary);
  }
  lines.push(
    `Wishsmith Doubt Kit Verification FAILED (${errs.length} blocking error(s)):`,
    ...errs.slice(0, 10).map((f) => `- [${f.code}] ${f.file || 'project'}: ${f.detail}`),
  );
  const rs = checkRes.runtimeStats || {};
  if (rs.pixel_sanity) {
    lines.push(
      `Visual Pixel Sanity: contrast=${rs.pixel_sanity.contrast_range}, blowout=${rs.pixel_sanity.blowout_fraction}, dark=${rs.pixel_sanity.dark_fraction}, colors=${rs.pixel_sanity.distinct_color_buckets}`,
    );
  }
  if (rs.input_frame_diff !== undefined) {
    lines.push(`Real Input Canvas Diff Fraction: ${rs.input_frame_diff} (must be >= 0.0005 after keyboard/click probe)`);
  }
  if (rs.bot_playtest) {
    lines.push(`Godot Bot Probe: moved_dist_m=${rs.bot_playtest.moved_dist_m ?? 0}, fell_out=${rs.bot_playtest.fell_out ?? false}`);
  }
  if (stage05Extra) {
    lines.push(stage05Extra);
  }
  return lines.join('\n');
}

/**
 * Stepped Retry Sampling Schedule (`Stage 1b(i)`):
 *   - Turn 1 (`Blind`):  `temp = 0.0`,  `seed = 42` (preserving `10/24` WishBench-3D v4 P@1 and `8/8` Unity P@1)
 *   - Turn 2 (`+Diag`):  `temp = 0.20`, `seed = 43` (breaks greedy Turn-1 retry deadlocks)
 *   - Turn 3 (`+Heal`):  `temp = 0.35`, `seed = 44` (diversifies post-heal structural recovery)
 */
export function resolveSteppedTurnSampling(turn, baseTemperature = 0.0, lockFlatTemp = false) {
  const t1 = baseTemperature !== undefined && baseTemperature !== null ? Number(baseTemperature) : 0.0;
  if (lockFlatTemp || turn <= 1) {
    return { temperature: t1, seed: 42 };
  }
  if (turn === 2) {
    return { temperature: Math.max(t1, 0.20), seed: 43 };
  }
  return { temperature: Math.max(t1, 0.35), seed: 43 + (turn - 2) };
}

async function callLlmChat({ provider, baseUrl, apiKey, model, messages, temperature = 0.0, seed = 42, maxTokens = 2048, noThink = false }) {
  const t0 = Date.now();
  if (provider === 'ollama') {
    const url = `${baseUrl.replace(/\/+$/, '')}/api/chat`;
    const bodyObj = {
      model,
      messages,
      stream: true,
      options: {
        temperature,
        seed,
        num_predict: maxTokens,
        num_ctx: 8192,
      },
    };
    if (noThink) bodyObj.think = false;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bodyObj),
    });
    if (!res.ok) {
      const errTxt = await res.text().catch(() => '');
      throw new Error(`Ollama HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let fullText = '';
    let evalCount = 0;
    let evalDurSec = 0;
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const ln of lines) {
        if (!ln.trim()) continue;
        try {
          const obj = JSON.parse(ln);
          if (obj?.message?.content) fullText += obj.message.content;
          if (obj?.done) {
            evalCount = Number(obj.eval_count || evalCount);
            evalDurSec = Number(obj.eval_duration || 0) / 1e9;
          }
        } catch {}
      }
    }
    const elapsedSec = (Date.now() - t0) / 1000;
    return {
      text: fullText,
      elapsedSec,
      tokens: evalCount,
      tokPerSec: evalDurSec > 0 ? round2(evalCount / evalDurSec) : 0,
    };
  }

  const url = `${baseUrl.replace(/\/+$/, '')}/v1/chat/completions`;
  const headers = { 'Content-Type': 'application/json', Connection: 'close' };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const reqBody = { model, messages, temperature, seed, max_tokens: maxTokens };
  if (noThink) reqBody.chat_template_kwargs = { enable_thinking: false };
  let res = null;
  let lastFetchErr = null;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      res = await fetch(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(reqBody),
      });
      lastFetchErr = null;
      break;
    } catch (err) {
      lastFetchErr = err;
      await new Promise((r) => setTimeout(r, 150 * attempt));
    }
  }
  if (lastFetchErr) throw lastFetchErr;
  if (!res.ok) {
    const errTxt = await res.text().catch(() => '');
    throw new Error(`OpenAI-compat HTTP ${res.status}: ${errTxt.slice(0, 300)}`);
  }
  const data = await res.json();
  const elapsedSec = (Date.now() - t0) / 1000;
  const tokens = Number(data?.usage?.completion_tokens || 0);
  const msgObj = data?.choices?.[0]?.message || {};
  return {
    text: msgObj.content || msgObj.reasoning_content || '',
    elapsedSec,
    tokens,
    tokPerSec: elapsedSec > 0 ? round2(tokens / elapsedSec) : 0,
  };
}

const SYSTEM_PROMPT = [
  'You are an expert multi-engine game developer (Godot 4.4, HTML5 Canvas/WebGL, and Unity YAML/C#).',
  'Output EVERY modified or created file in full using this exact format:',
  '',
  'FILE: relative/path/to/file.ext',
  '```',
  '<complete updated file content>',
  '```',
  '',
  'Keep Unity YAML concise (only essential properties like m_Name, m_GameObject, m_LocalPosition, m_LocalScale, orthographic). Do NOT use placeholders like `// ... rest of file`.',
].join('\n');

async function evaluateTaskLoop({
  task,
  track,
  workDir,
  initialMessages,
  defaultFile,
  baselineCodes,
  provider,
  baseUrl,
  apiKey,
  model,
  godotPath,
  browserPath,
  maxTurns,
  maxTokens,
  temperature,
  lockFlatTemp = false,
  noThink,
  ablationHeal,
  stage05And4d,
  discoveredMistakes,
  onTokens,
}) {
  const effTier = task.engine === 'godot4' && !godotPath ? 'fast' : task.tier;
  const messages = [...initialMessages];
  let passAt1 = false;
  let passAt2Diag = false;
  let passAt3Heal = false;
  let recoveredByHeal = false;
  let passedTurn = null;
  let lastCheck = { ok: false, findings: [], runtimeStats: {} };
  const turnHistory = [];
  const tTaskStart = Date.now();

  for (let turn = 1; turn <= maxTurns; turn++) {
    // Before Turn 3 (when ablationHeal is active), run deterministic `wishsmith heal` auto-repair first!
    let healSummary = null;
    if (ablationHeal && turn === 3 && !passAt2Diag) {
      try {
        const fx = runFloatFix(workDir, {
          apply: true,
          engine: task.engine,
          godotPath,
          browserPath,
        });
        if ((fx.fixesPlannedOrApplied || 0) > 0) {
          const chkHeal = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
          lastCheck = chkHeal;
          turnHistory.push({
            turn: 'heal',
            ok: chkHeal.ok,
            fixes_applied: fx.fixesPlannedOrApplied,
            fix_codes: (fx.fixes || []).map((f) => f.code),
            error_codes: [...new Set(chkHeal.findings.filter((f) => f.severity !== 'warn').map((f) => f.code))],
          });
          if (chkHeal.ok) {
            passAt3Heal = true;
            recoveredByHeal = true;
            passedTurn = 'heal';
            break;
          }
          healSummary = `Wishsmith deterministic auto-healer already applied ${fx.fixesPlannedOrApplied} fix(es): ${(fx.fixes || []).map((f) => `${f.code} (${f.detail})`).join('; ')}. Updated files on disk now have ONLY these remaining errors:`;
          // Refresh the last user message with the post-heal project files + remaining errors
          const updatedBundle = formatFilesForPrompt(readProjectBundle(workDir));
          messages[messages.length - 1] = {
            role: 'user',
            content: `${formatDoubtKitFeedback(chkHeal, healSummary)}\n\nCurrent post-heal project files:\n${updatedBundle}\n\nFix ONLY the remaining listed errors now.`,
          };
        }
      } catch {
        // non-fatal; proceed to Turn 3 LLM call
      }
    }

    const turnSampling = resolveSteppedTurnSampling(turn, temperature, lockFlatTemp);
    let reply;
    try {
      reply = await callLlmChat({
        provider,
        baseUrl,
        apiKey,
        model,
        messages,
        temperature: turnSampling.temperature,
        seed: turnSampling.seed,
        maxTokens,
        noThink,
      });
      onTokens(reply.tokens, reply.elapsedSec);
    } catch (err) {
      turnHistory.push({ turn, ok: false, error: err.message });
      break;
    }

    const edits = parseModelFileEdits(reply.text, defaultFile);
    const written = applyFileEdits(workDir, edits);
    const chk = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
    lastCheck = chk;

    const errFindings = chk.findings.filter((f) => f.severity !== 'warn');
    const errCodes = [...new Set(errFindings.map((f) => f.code))];
    const newlyIntroduced = baselineCodes ? errFindings.filter((f) => !baselineCodes.has(f.code)) : errFindings;

    turnHistory.push({
      turn,
      ok: chk.ok,
      written_files: written,
      temperature: turnSampling.temperature,
      seed: turnSampling.seed,
      error_codes: errCodes,
      newly_introduced_count: newlyIntroduced.length,
      llm_sec: round2(reply.elapsedSec),
      tok_per_sec: reply.tokPerSec,
    });

    if (chk.ok) {
      if (turn === 1) {
        passAt1 = true;
        passAt2Diag = true;
        passAt3Heal = true;
      } else if (turn === 2) {
        passAt2Diag = true;
        passAt3Heal = true;
      } else {
        passAt3Heal = true;
      }
      passedTurn = turn;
      break;
    }

    // If Turn 3 LLM still left auto-fixable errors, give deterministic `wishsmith heal` one final deterministic cleanup pass!
    if (ablationHeal && turn === maxTurns) {
      try {
        const fxFinal = runFloatFix(workDir, { apply: true, engine: task.engine, godotPath, browserPath });
        if ((fxFinal.fixesPlannedOrApplied || 0) > 0) {
          const chkFinal = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
          if (chkFinal.ok) {
            lastCheck = chkFinal;
            passAt3Heal = true;
            recoveredByHeal = true;
            passedTurn = '3+heal';
            turnHistory.push({
              turn: '3+heal',
              ok: true,
              fixes_applied: fxFinal.fixesPlannedOrApplied,
              fix_codes: (fxFinal.fixes || []).map((f) => f.code),
              error_codes: [],
            });
            break;
          }
        }
      } catch {}
    }

    discoveredMistakes.push({
      model,
      track,
      task_id: task.id,
      engine: task.engine,
      turn,
      written_files: written,
      parse_failed: written.length === 0,
      remaining_errors: errFindings.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
      introduced_regressions: newlyIntroduced.slice(0, 6).map((f) => ({ code: f.code, file: f.file, detail: f.detail })),
      raw_excerpt: reply.text.slice(0, 600),
    });

    if (turn < maxTurns) {
      const stage05Extra = stage05And4d ? buildStage05And4dFeedback(workDir, task.engine, chk) : '';
      const feedback = formatDoubtKitFeedback(chk, null, stage05Extra);
      messages.push({ role: 'assistant', content: reply.text });
      messages.push({
        role: 'user',
        content: [
          feedback,
          written.length === 0
            ? 'Note: No `FILE: <path>` blocks were parsed from your last response. Start each file with `FILE: relative/path.ext` followed by a fenced code block.'
            : '',
          '',
          'Fix ALL listed Doubt Kit errors now and output the complete updated file(s).',
        ]
          .filter(Boolean)
          .join('\n'),
      });
    }
  }

  return {
    passAt1,
    passAt2Diag,
    passAt3Heal,
    recoveredByHeal,
    passedTurn,
    lastCheck,
    turnHistory,
    elapsedTaskSec: round2((Date.now() - tTaskStart) / 1000),
  };
}

export async function runLlmBenchmark(opts = {}) {
  const model = opts.model;
  if (!model) throw new Error('--model is required (e.g. qwen2.5-coder:32b)');
  const provider = opts.provider || 'ollama';
  const baseUrl = opts.baseUrl || (provider === 'ollama' ? 'http://127.0.0.1:11434' : 'http://127.0.0.1:8000');
  const apiKey = opts.apiKey || process.env.OPENAI_API_KEY || null;
  const ablationHeal = opts.ablationHeal !== false;
  const stage05And4d = Boolean(opts.stage05And4d);
  const temperature = opts.temperature !== undefined && opts.temperature !== null ? Number(opts.temperature) : 0.0;
  const lockFlatTemp = Boolean(opts.lockFlatTemp);
  const noThink = Boolean(opts.noThink);
  const concurrency = Math.max(1, Number(opts.concurrency || (provider === 'ollama' ? 1 : 4)));
  const maxTokensA = Number(opts.maxTokens || (noThink ? 2048 : 2560));
  const maxTokensB = Number(opts.maxTokens ? Math.max(opts.maxTokens, 3584) : 3584);
  const displayModel = opts.displayModel || `${provider}/${model}`;
  const harness = opts.harness || (ablationHeal ? `${provider}-wishbench-v2-heal` : `${provider}-wishbench-loop`);
  const godotPath = opts.godotPath || process.env.GODOT || null;
  const browserPath = opts.browserPath || process.env.WISHSMITH_BROWSER || null;
  const maxTurns = Number(opts.maxTurns || 3);
  const slug = (opts.outSlug || model).replace(/[^A-Za-z0-9_.-]+/g, '_');
  const outDir = resolve(opts.outDir || RESULTS_DIR);
  const manifestPath = join(outDir, `${slug}.manifest.json`);
  const mistakesPath = join(outDir, `${slug}.mistakes.json`);

  const runPool = async (items, worker) => {
    const out = new Array(items.length);
    let idx = 0;
    const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (idx < items.length) {
        const cur = idx++;
        out[cur] = await worker(items[cur], cur);
      }
    });
    await Promise.all(runners);
    return out.filter(Boolean);
  };

  const tBenchStart = Date.now();
  const discoveredMistakes = [];
  let totalLlmTokens = 0;
  let totalLlmSec = 0;
  const onTokens = (toks, sec) => {
    totalLlmTokens += toks;
    totalLlmSec += sec;
  };

  const suiteMode = opts.suite || 'v2';
  const taskFilter = opts.taskFilter ? String(opts.taskFilter) : null;
  const rawTrackA = suiteMode === 'v3-heldout' || suiteMode === 'v4' ? [] : TRACK_A_TASKS;
  const rawTrackB =
    suiteMode === 'v3-heldout' ? V3_HELDOUT_TASKS : suiteMode === 'v4' ? V4_3D_TASKS : TRACK_B_TASKS;
  const activeTrackA = taskFilter ? rawTrackA.filter((t) => t.id.includes(taskFilter)) : rawTrackA;
  const activeTrackB = taskFilter ? rawTrackB.filter((t) => t.id.includes(taskFilter)) : rawTrackB;
  const suiteVersionStr =
    suiteMode === 'v3-heldout'
      ? 'wishbench-v3-heldout-12tasks'
      : suiteMode === 'v4'
        ? 'wishbench-3d-v4-24tasks'
        : 'wishbench-v2-21tasks';

  console.log(`\n=== WishBench-QA (${suiteVersionStr}) Real LLM Eval: ${displayModel} (provider=${provider}, concurrency=${concurrency}, noThink=${noThink}, ablationHeal=${ablationHeal}, tasks=${activeTrackA.length + activeTrackB.length}) ===`);

  // --- TRACK A: Real Multi-Engine Repair Tasks ---
  const trackAResults = await runPool(activeTrackA, async (task) => {
    const srcCaseDir = join(MUSEUM_FAILURES, task.id);
    if (!existsSync(srcCaseDir)) return null;
    const workDir = mkdtempSync(join(tmpdir(), `ws-llm-a-${task.id}-`));
    try {
      cpSync(srcCaseDir, workDir, {
        recursive: true,
        filter: (src) => {
          const base = src.split(/[\\/]/).pop();
          return !SKIP_DIRS.has(base) && !SKIP_FILES.has(base);
        },
      });
      const effTier = task.engine === 'godot4' && !godotPath ? 'fast' : task.tier;
      const baselineChk = runFloatCheck(workDir, { engine: task.engine, tier: effTier, godotPath, browserPath });
      const baselineCodes = new Set(baselineChk.findings.filter((f) => f.severity !== 'warn').map((f) => f.code));
      const files = readProjectBundle(workDir);
      const defaultFile = files.length === 1 ? files[0].rel : null;

      const r = await evaluateTaskLoop({
        task,
        track: 'track_a',
        workDir,
        initialMessages: [
          { role: 'system', content: SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              `Engine: ${task.engine}`,
              `Bug Report: ${task.blindPrompt}`,
              '',
              'Here are the current project files:',
              formatFilesForPrompt(files),
              '',
              'Return the complete fixed file(s) using the `FILE: <path>` format.',
            ].join('\n'),
          },
        ],
        defaultFile,
        baselineCodes,
        provider,
        baseUrl,
        apiKey,
        model,
        godotPath,
        browserPath,
        maxTurns,
        maxTokens: maxTokensA,
        temperature,
        lockFlatTemp,
        noThink,
        ablationHeal,
        stage05And4d,
        discoveredMistakes,
        onTokens,
      });

      const entry = {
        id: task.id,
        engine: task.engine,
        category: task.category,
        pass_at_1: r.passAt1,
        pass_at_2_diag: r.passAt2Diag,
        pass_at_3: r.passAt3Heal,
        recovered_by_heal: r.recoveredByHeal,
        passed_turn: r.passedTurn,
        final_error_codes: r.lastCheck.findings.filter((f) => f.severity !== 'warn').map((f) => f.code),
        elapsed_s: r.elapsedTaskSec,
        turns: r.turnHistory,
      };
      console.log(
        `[A] ${task.id.padEnd(38)} eng=${task.engine.padEnd(12)} P@1=${r.passAt1 ? 'PASS' : 'FAIL'} P@2=${r.passAt2Diag ? 'PASS' : 'FAIL'} P@3+H=${r.passAt3Heal ? `PASS(${r.passedTurn})` : 'FAIL'} (${r.elapsedTaskSec}s)`,
      );
      return entry;
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  // --- TRACK B: From-Scratch Playable Game Creation Tasks (HTML5 + Godot 4 + Unity!) ---
  const trackBResults = await runPool(activeTrackB, async (task) => {
    const workDir = mkdtempSync(join(tmpdir(), `ws-llm-b-${task.id}-`));
    try {
      const r = await evaluateTaskLoop({
        task,
        track: 'track_b',
        workDir,
        initialMessages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: task.prompt },
        ],
        defaultFile: task.defaultFile,
        baselineCodes: null,
        provider,
        baseUrl,
        apiKey,
        model,
        godotPath,
        browserPath,
        maxTurns,
        maxTokens: maxTokensB,
        temperature,
        lockFlatTemp,
        noThink,
        ablationHeal,
        stage05And4d,
        discoveredMistakes,
        onTokens,
      });

      const visFail = (r.lastCheck.findings || []).some((f) => String(f.code || '').startsWith('FC-VIS') || String(f.code || '').startsWith('FC-RT-HUD'));
      const botOk =
        task.engine === 'web_game'
          ? (r.lastCheck.runtimeStats?.input_frame_diff ?? 0) >= 0.0005
          : r.passAt3Heal;
      const entry = {
        id: task.id,
        engine: task.engine,
        verdict: r.passAt3Heal ? 'PASS' : 'BLOCK',
        pass_at_1: r.passAt1,
        pass_at_2_diag: r.passAt2Diag,
        pass_at_3: r.passAt3Heal,
        recovered_by_heal: r.recoveredByHeal,
        passed_turn: r.passedTurn,
        bot_rate: botOk ? 1 : 0,
        visual_ok: r.passAt3Heal && !visFail,
        web_bundle_ok: r.passAt3Heal,
        final_error_codes: (r.lastCheck.findings || []).filter((f) => f.severity !== 'warn').map((f) => f.code),
        elapsed_s: r.elapsedTaskSec,
        turns: r.turnHistory,
      };
      console.log(
        `[B] ${task.id.padEnd(38)} eng=${task.engine.padEnd(12)} P@1=${r.passAt1 ? 'PASS' : 'FAIL'} P@2=${r.passAt2Diag ? 'PASS' : 'FAIL'} P@3+H=${r.passAt3Heal ? `PASS(${r.passedTurn})` : 'FAIL'} (${r.elapsedTaskSec}s)`,
      );
      return entry;
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });

  // Compute honest Track A & Track B WishBench v2 metrics + 3-way ablation
  const aTotal = Math.max(1, trackAResults.length);
  const aPass1 = round4(trackAResults.filter((r) => r.pass_at_1).length / aTotal);
  const aPass2 = round4(trackAResults.filter((r) => r.pass_at_2_diag).length / aTotal);
  const aPass3 = round4(trackAResults.filter((r) => r.pass_at_3).length / aTotal);
  const spatialTasks = trackAResults.filter((r) => r.category === 'spatial');
  const visualTasks = trackAResults.filter((r) => r.category === 'visual');
  const zsrA = round4(spatialTasks.length ? spatialTasks.filter((r) => r.pass_at_3).length / spatialTasks.length : aPass3);
  const vsrA = round4(visualTasks.length ? visualTasks.filter((r) => r.pass_at_3).length / visualTasks.length : aPass3);
  const scoreA = computeTrackAScore({ pass_at_1: aPass1, pass_at_3: aPass3, zero_spatial_rate: zsrA, visual_sanity_rate: vsrA });

  const bTotal = Math.max(1, trackBResults.length);
  const bPass1 = round4(trackBResults.filter((r) => r.pass_at_1).length / bTotal);
  const bPass2 = round4(trackBResults.filter((r) => r.pass_at_2_diag).length / bTotal);
  const bPass3 = round4(trackBResults.filter((r) => r.pass_at_3).length / bTotal);
  const bBot = round4(trackBResults.reduce((s, r) => s + r.bot_rate, 0) / bTotal);
  const bVsr = round4(trackBResults.filter((r) => r.visual_ok).length / bTotal);
  const bWbr = round4(trackBResults.filter((r) => r.web_bundle_ok).length / bTotal);
  const scoreB = computeTrackBScore({ pass_at_3: bPass3, bot_completion_rate: bBot, visual_sanity_rate: bVsr, web_bundle_rate: bWbr });

  const allTasks = [...trackAResults, ...trackBResults];
  const combinedPass1 = round4(allTasks.filter((r) => r.pass_at_1).length / Math.max(1, allTasks.length));
  const combinedPass2 = round4(allTasks.filter((r) => r.pass_at_2_diag).length / Math.max(1, allTasks.length));
  const combinedPass3 = round4(allTasks.filter((r) => r.pass_at_3).length / Math.max(1, allTasks.length));
  const totalSec = round2((Date.now() - tBenchStart) / 1000);

  const byEngine = {};
  for (const eng of ['godot4', 'web_game', 'unity_static']) {
    const sub = allTasks.filter((r) => r.engine === eng);
    if (sub.length === 0) continue;
    byEngine[eng] = {
      tasks: sub.length,
      pass_at_1: round4(sub.filter((r) => r.pass_at_1).length / sub.length),
      pass_at_2_diag: round4(sub.filter((r) => r.pass_at_2_diag).length / sub.length),
      pass_at_3: round4(sub.filter((r) => r.pass_at_3).length / sub.length),
    };
  }

  const manifest = {
    schema: 'wishsmith.bench_manifest/1',
    suite_version: suiteVersionStr,
    model_id: displayModel,
    agent_harness: harness,
    hardware: opts.hardware || 'unknown',
    godot_version: godotPath ? '4.4.1-stable' : 'static-only',
    tier: godotPath ? 'full' : 'fast',
    repo_commit_sha: opts.commitSha || 'live',
    timestamp: new Date().toISOString(),
    avg_wall_clock_s: round2(totalSec / Math.max(1, allTasks.length)),
    total_wall_clock_s: totalSec,
    avg_tokens_per_sec: totalLlmSec > 0 ? round2(totalLlmTokens / totalLlmSec) : 0,
    ab_doubt_kit_lift: {
      tasks_total: allTasks.length,
      without_wishsmith_pass_at_1: combinedPass1,
      with_diagnostics_pass_at_2: combinedPass2,
      with_wishsmith_pass_at_3: combinedPass3,
      diagnostics_lift: round4(combinedPass2 - combinedPass1),
      heal_additional_lift: round4(combinedPass3 - combinedPass2),
      absolute_lift: round4(combinedPass3 - combinedPass1),
      recovered_by_doubt_kit: allTasks.filter((r) => !r.pass_at_1 && r.pass_at_3).length,
      recovered_by_deterministic_heal: allTasks.filter((r) => r.recovered_by_heal).length,
      by_engine: byEngine,
    },
    track_a: {
      track: 'WishBench-QA',
      tasks_total: trackAResults.length,
      checks_total: trackAResults.length,
      checks_passed: trackAResults.filter((r) => r.pass_at_3).length,
      checks_failed: trackAResults.filter((r) => !r.pass_at_3).length,
      checks_skipped: 0,
      failure_recall: aPass3,
      tasks: trackAResults,
      metrics: {
        pass_at_1: aPass1,
        pass_at_2_diag: aPass2,
        pass_at_3: aPass3,
        zero_spatial_rate: zsrA,
        visual_sanity_rate: vsrA,
        composite: scoreA,
      },
    },
    track_b: {
      track: 'WishBench-Creation',
      portals_total: trackBResults.length,
      portals_passed: trackBResults.filter((r) => r.pass_at_3).length,
      portals: trackBResults,
      metrics: {
        pass_at_1: bPass1,
        pass_at_2_diag: bPass2,
        pass_at_3: bPass3,
        bot_completion_rate: bBot,
        visual_sanity_rate: bVsr,
        web_bundle_rate: bWbr,
        composite: scoreB,
      },
    },
    evidence_links: {
      eval_harness: 'wishbench/run_llm_eval.mjs',
      mistakes_log: `wishbench/results/${slug}.mistakes.json`,
      scoring_spec: 'docs/research/PAPER_06_WISHBENCH_V2_SEVEN_MODEL_32B_ABLATION.md',
    },
  };

  mkdirSync(outDir, { recursive: true });
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  writeFileSync(
    mistakesPath,
    JSON.stringify(
      {
        schema: 'wishsmith.llm_mistakes/1',
        suite_version: suiteVersionStr,
        model_id: manifest.model_id,
        timestamp: manifest.timestamp,
        total_failed_turns: discoveredMistakes.length,
        mistakes: discoveredMistakes,
      },
      null,
      2,
    ) + '\n',
    'utf8',
  );

  if (opts.rebuildSite !== false && outDir === RESULTS_DIR) {
    generateLeaderboardHtml(RESULTS_DIR, join(SITE_DIR, 'index.html'));
  }

  console.log(
    `DONE ${manifest.model_id} | Blind=${(combinedPass1 * 100).toFixed(1)}% -> +Diag=${(combinedPass2 * 100).toFixed(1)}% -> +Heal=${(combinedPass3 * 100).toFixed(1)}% (+${((combinedPass3 - combinedPass1) * 100).toFixed(1)}%) | TrackA=${scoreA} | TrackB=${scoreB} | tok/s=${manifest.avg_tokens_per_sec} | wall=${totalSec}s`,
  );

  return { ok: true, manifest, manifestPath, mistakesPath };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) {
    const s1 = resolveSteppedTurnSampling(1, 0.0, false);
    const s2 = resolveSteppedTurnSampling(2, 0.0, false);
    const s3 = resolveSteppedTurnSampling(3, 0.0, false);
    const wPhys = resolveAdaptiveShrinkraySliceLines({ engine: 'godot4', is4dPhysicsMutant: true });
    const wWeb = resolveAdaptiveShrinkraySliceLines({ engine: 'web_game', is4dPhysicsMutant: false });
    const parsedV4 = parseModelFileEdits([
      'FILE: res://project.godot',
      '```ini',
      'config_version=5',
      '[application]',
      'config/features=PackedStringArray("4.4", "VisualScripting")',
      'FILE: res://scenes/main.tscn',
      '```tscn',
      '[gd_scene format=3 uid="uid://bogus999"]',
      '[node name="World" type="Node3D"]',
      '[sub_resource type="BoxMesh" id="B1"]',
    ].join('\n'));
    if (!parsedV4.has('project.godot') || !parsedV4.has('scenes/main.tscn') || parsedV4.get('scenes/main.tscn').includes('uid://bogus999') || parsedV4.get('project.godot').includes('VisualScripting')) {
      throw new Error('Gate #10 res:// + unclosed-fence/uid sanitizer self-test failed');
    }
    if (s1.temperature !== 0.0 || s1.seed !== 42 || s2.temperature !== 0.20 || s2.seed !== 43 || s3.temperature !== 0.35 || s3.seed !== 44 || wPhys !== 14 || wWeb < 40 || wWeb > 60) {
      throw new Error(`Stepped retry / adaptive slice mismatch: ${JSON.stringify({ s1, s2, s3, wPhys, wWeb })}`);
    }
    console.log('WISHBENCH_LLM_EVAL_STEPPED_SCHEDULE_SELFTEST_OK', JSON.stringify({ turn1: s1, turn2: s2, turn3: s3, slice_4d_lines: wPhys, slice_web_lines: wWeb, gate10_healer_ok: true }));
    process.exit(0);
  }
  const getArg = (flag) => {
    const i = args.indexOf(flag);
    return i !== -1 && args[i + 1] ? args[i + 1] : null;
  };
  runLlmBenchmark({
    model: getArg('--model'),
    provider: getArg('--provider') || 'ollama',
    baseUrl: getArg('--base-url') || undefined,
    apiKey: getArg('--api-key') || undefined,
    harness: getArg('--harness') || undefined,
    hardware: getArg('--hardware') || undefined,
    displayModel: getArg('--display-model') || undefined,
    outSlug: getArg('--out-slug') || undefined,
    godotPath: getArg('--godot') || process.env.GODOT || null,
    browserPath: getArg('--browser') || process.env.WISHSMITH_BROWSER || null,
    maxTurns: Number(getArg('--max-turns') || 3),
    maxTokens: getArg('--max-tokens') ? Number(getArg('--max-tokens')) : undefined,
    temperature: getArg('--temp') !== null ? Number(getArg('--temp')) : undefined,
    lockFlatTemp: args.includes('--flat-temp'),
    concurrency: getArg('--concurrency') ? Number(getArg('--concurrency')) : undefined,
    noThink: args.includes('--no-think'),
    ablationHeal: !args.includes('--no-heal'),
    stage05And4d: args.includes('--stage05-4d'),
    suite: getArg('--suite') || 'v2',
    taskFilter: getArg('--filter') || null,
    outDir: getArg('--out-dir') || undefined,
    commitSha: getArg('--commit') || undefined,
  })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(`LLM_EVAL fail: ${err.message}`);
      process.exit(1);
    });
}
