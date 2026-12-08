// SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
// SPDX-License-Identifier: MIT OR Apache-2.0
/**
 * Wishsmith AI — WishBench-3D v4 Unseen Multi-Genre Game Benchmark (24 Tasks)
 *
 * Strictly disjoint from WishBench-QA v2 (21 tasks) and v3-heldout (12 tasks) -> 57 total held-out tasks.
 * Covers 8 real game genres across Godot 4.4.1 (8), HTML5 Canvas/WebGL (8), and Unity YAML/C# (8):
 *   Mini-Golf, 3D Platformer, Kart Racer, Voxel Builder, Cozy Village, Party Arena, Physics Puzzle, Companion Showcase.
 */

export const V4_3D_TASKS = [
  // ── GODOT 4.4.1 (8 Unseen Multi-File 3D Game Tasks) ──────────────────────
  {
    id: 'V4-GD-01_minigolf_windmill_hole',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D mini-golf hole with a spinning windmill obstacle (`project.godot`, `scenes/main.tscn`, `scripts/golf_ball.gd`, `scripts/windmill.gd`):',
      '- `project.godot` with `config_version=5` and `run/main_scene="res://scenes/main.tscn"`.',
      '- `scenes/main.tscn` (`format=3`) with `Main` (`Node3D`), `DirectionalLight3D`, `Camera3D` at `(0, 6, 12)`, solid green `Fairway` (`StaticBody3D` at `(0, -0.25, 0)` with `BoxMesh` & `BoxShape3D` `Vector3(10, 0.5, 24)`, `metadata/ground_surface = true`), grounded `WindmillTower` (`StaticBody3D` at `(0, 1.5, -2)` with `scripts/windmill.gd` rotating child blades), and `CharacterBody3D` `GolfPlayer` at `(0, 0.5, 8)` with `SphereShape3D` (`radius = 0.5`) + `scripts/golf_ball.gd`.',
      '- `scripts/golf_ball.gd`: valid Godot 4 `extends CharacterBody3D` (WASD/Arrows + Space putt impulse, 0-arg `move_and_slide()`).',
    ].join('\n'),
  },
  {
    id: 'V4-GD-02_sky_platformer_spring_coins',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D sky platformer with bouncy spring pads and star coins (`project.godot`, `scenes/main.tscn`, `scripts/platformer.gd`, `scripts/spring_pad.gd`):',
      '- `Main` (`Node3D`), `DirectionalLight3D`, `Camera3D` at `(0, 5.5, 12)`.',
      '- Grounded `StartIsland` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(18, 0.5, 18)`, `collision_layer = 1`, `metadata/ground_surface = true`).',
      '- Grounded `SpringPad` (`Area3D` at `(0, 0.35, -3)`, `collision_layer = 4`, `collision_mask = 2`, `CylinderShape3D`, `scripts/spring_pad.gd` emitting boost on `body_entered`).',
      '- `CharacterBody3D` `Hero` at `(0, 1.0, 3)` (`collision_layer = 2`, `collision_mask = 1`, `CapsuleShape3D`) + `scripts/platformer.gd` with WASD/Arrows + Space jump and `move_and_slide()`.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-03_kart_checkpoint_circuit',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D kart racing track with boost gate (`project.godot`, `scenes/main.tscn`, `scripts/kart.gd`, `scripts/boost_gate.gd`):',
      '- Solid `TrackFloor` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(28, 0.5, 28)`, `collision_layer = 1`, `metadata/ground_surface = true`).',
      '- `Camera3D` at `(0, 6, 13)`, `DirectionalLight3D`.',
      '- `CharacterBody3D` `PlayerKart` (`collision_layer = 2`, `collision_mask = 1`, at `(0, 0.6, 6)`) with `BoxShape3D` (`Vector3(1.4, 1.2, 2.2)`) and `scripts/kart.gd` (accelerate/steer with WASD/Arrows, `move_and_slide()`).',
      '- `Area3D` `BoostGate` (`collision_layer = 4`, `collision_mask = 2`, at `(0, 0.75, -4)`) with `BoxShape3D` and `scripts/boost_gate.gd`.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-04_voxel_mansion_builder',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D voxel block builder with undo stack (`project.godot`, `scenes/main.tscn`, `scripts/builder.gd`):',
      '- Solid `MeadowGround` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(30, 0.5, 30)`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 7, 13)`.',
      '- `CharacterBody3D` `Architect` at `(0, 1.0, 5)` with `CapsuleShape3D` and `scripts/builder.gd` supporting WASD/Arrows movement, `place_block(pos: Vector3)` grounded to `y >= 0.5`, and `undo_last_block()` using an Array history stack.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-05_cozy_animal_sanctuary',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D cozy animal sanctuary (`project.godot`, `scenes/main.tscn`, `scripts/keeper.gd`, `scripts/companion_bob.gd`):',
      '- Grounded `GrassLawn` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(24, 0.5, 24)`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 5, 11)`.',
      '- Grounded `Cottage` (`MeshInstance3D` `BoxMesh` `Vector3(4, 3, 4)` at `(-5, 1.5, -4)`), grounded `CompanionKoala` (`Node3D` at `(3, 0, -2)` with child `MeshInstance3D` `SphereMesh` at `(0, 0.5, 0)` + `scripts/companion_bob.gd` gentle idle bobbing).',
      '- `CharacterBody3D` `Keeper` at `(0, 1.0, 4)` with `CapsuleShape3D` + `scripts/keeper.gd`.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-06_party_dice_trophy_arena',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D party board-game arena (`project.godot`, `scenes/main.tscn`, `scripts/party_hero.gd`, `scripts/dice_spinner.gd`):',
      '- Grounded `BoardFloor` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(22, 0.5, 22)`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 6, 12)`.',
      '- Grounded `Podium` (`MeshInstance3D` `CylinderMesh` height `1.0` at `(0, 0.5, -5)`) and `DiceBlock` (`MeshInstance3D` `BoxMesh` `Vector3(1.2, 1.2, 1.2)` at `(0, 2.0, -5)` with `scripts/dice_spinner.gd` spinning cleanly).',
      '- `CharacterBody3D` `Contestant` at `(0, 1.0, 4)` with `CapsuleShape3D` + `scripts/party_hero.gd`.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-07_animated_glb_loader_showcase',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D animated companion showcase (`project.godot`, `scenes/main.tscn`, `scripts/hero_viewer.gd`):',
      '- Grounded `StageFloor` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(20, 0.5, 20)`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 4, 9)`.',
      '- `CharacterBody3D` `Explorer` at `(0, 1.0, 3)` with `CapsuleShape3D`, child `AnimationPlayer`, and `scripts/hero_viewer.gd` that safely checks `has_animation("idle")` before calling `play()`, handles WASD/Arrows + `move_and_slide()`, and never crashes with null refs.',
    ].join('\n'),
  },
  {
    id: 'V4-GD-08_bridge_pressure_switch',
    engine: 'godot4',
    tier: 'full',
    defaultFile: null,
    prompt: [
      'Create a runnable Godot 4.4 3D pressure-plate puzzle courtyard (`project.godot`, `scenes/main.tscn`, `scripts/adventurer.gd`, `scripts/pressure_plate.gd`):',
      '- Grounded `StoneFloor` (`StaticBody3D` at `(0, -0.25, 0)`, `BoxMesh` & `BoxShape3D` `Vector3(24, 0.5, 24)`, `collision_layer = 1`, `metadata/ground_surface = true`), `DirectionalLight3D`, `Camera3D` at `(0, 5.5, 11)`.',
      '- `Area3D` `PressurePlate` (`collision_layer = 4`, `collision_mask = 2`, at `(0, 0.15, -1)`) with `BoxShape3D` (`Vector3(2, 0.3, 2)`) + `scripts/pressure_plate.gd` unlocking `GateDoor`.',
      '- `CharacterBody3D` `Adventurer` (`collision_layer = 2`, `collision_mask = 1`, at `(0, 1.0, 4)`) with `CapsuleShape3D` + `scripts/adventurer.gd`.',
    ].join('\n'),
  },

  // ── HTML5 CANVAS / 3D WEB (8 Unseen Multi-Genre Playable Web Games) ──────
  {
    id: 'V4-WEB-01_minigolf_windmill_putt',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas mini-golf game (`index.html`, `<canvas width="960" height="540">`) with a lush green fairway, rotating red windmill blades, sand bunker, aim/putt controls via Arrow keys/WASD + Space, smooth `requestAnimationFrame` loop, and clean in-viewport `data-hud="true"` Par/Strokes HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-02_sky_platformer_double_jump',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas Mario-style sky platformer (`index.html`, `<canvas width="960" height="540">`) with bright sky clouds, bouncy red-spotted mushrooms, spinning gold star coins, green warp pipe goal, WASD/Arrows + Space double-jump, `requestAnimationFrame` loop, and clean `data-hud="true"` Coins/Lives HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-03_kart_racer_ai_rival',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas top-down kart racer (`index.html`, `<canvas width="960" height="540">`) with an oval circuit, neon speed boost pads, player kart controlled by WASD/Arrows, an autonomous AI rival kart racing laps in real time, `requestAnimationFrame` loop, and clean `data-hud="true"` Lap/Position HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-04_voxel_mansion_architect',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas isometric voxel builder (`index.html`, `<canvas width="960" height="540">`) with a sunlit grass grid, movable builder cursor via WASD/Arrows, Space to place stone/wood/roof blocks, Z key to undo, a pre-built cozy starter cottage, `requestAnimationFrame` loop, and clean `data-hud="true"` Blocks/Undo HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-05_cozy_tower_defense',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas cozy tower defense game (`index.html`, `<canvas width="960" height="540">`) with a winding meadow path, auto-firing lantern towers, approaching crystal slimes, WASD/Arrows selector + Space to build towers, `requestAnimationFrame` loop, and clean `data-hud="true"` Wave/Gold HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-06_party_prize_wheel_clash',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 Canvas party minigame (`index.html`, `<canvas width="960" height="540">`) with a colorful spinning prize wheel, falling gift boxes, player collector moved by WASD/Arrows + Space spin boost, confetti particles, `requestAnimationFrame` loop, and clean `data-hud="true"` Score/Timer HUD. Zero external URLs or console errors.',
  },
  {
    id: 'V4-WEB-07_koala_sanctuary_care',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a kid-safe single-file HTML5 Canvas animal sanctuary game (`index.html`, `<meta name="wishsmith-kid-safe" content="true">`, `<canvas width="960" height="540">`) with eucalyptus trees, animated wandering koalas and rain frogs, player caretaker moved by WASD/Arrows feeding berries with Space, `requestAnimationFrame` loop, and clean `data-hud="true"` Happiness HUD. Zero external URLs/tracking.',
  },
  {
    id: 'V4-WEB-08_isometric_webgl_beacon_quest',
    engine: 'web_game',
    tier: 'full',
    defaultFile: 'index.html',
    prompt: 'Create a single-file playable HTML5 3D-projected Canvas beacon explorer (`index.html`, `<canvas width="960" height="540">`) with a crisp isometric 3D courtyard, glowing floating beacons, rotating windmill, hero moved smoothly by WASD/Arrows, `requestAnimationFrame` loop, and clean `data-hud="true"` Beacons HUD. Zero external URLs or console errors.',
  },

  // ── UNITY YAML + C# (8 Unseen Multi-Genre 3D Tasks) ──────────────────────
  {
    id: 'V4-UNI-01_minigolf_putter',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D mini-golf scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/GolfPutter.cs`, `Assets/Scripts/GolfPutter.cs.meta`) with Main Camera (!u!1/!u!4/!u!20 at y=5, z=-10), grounded fairway BoxCollider, dynamic Rigidbody ball with SphereCollider, valid script GUID reference, and modern C# Input/SceneManagement.',
  },
  {
    id: 'V4-UNI-02_spring_platformer',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D spring platformer scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/SpringJumper.cs`, `Assets/Scripts/SpringJumper.cs.meta`) with Main Camera (!u!20), grounded BoxCollider island, positive non-zero `m_LocalScale`, dynamic Rigidbody hero with BoxCollider, linked script GUID, and zero legacy APIs.',
  },
  {
    id: 'V4-UNI-03_kart_ai_racer',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D kart racing scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/KartController.cs`, `Assets/Scripts/KartController.cs.meta`) with Main Camera (!u!20), grounded track BoxCollider, dynamic Rigidbody kart with convex MeshCollider (`m_Convex: 1`), linked script GUID, and modern `SceneManager.LoadScene`.',
  },
  {
    id: 'V4-UNI-04_voxel_placer',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D voxel builder scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/VoxelPlacer.cs`, `Assets/Scripts/VoxelPlacer.cs.meta`) with Main Camera (!u!20), grounded base BoxCollider, dynamic Rigidbody builder with BoxCollider, undo stack in C#, valid script GUID, and zero deprecated APIs.',
  },
  {
    id: 'V4-UNI-05_companion_follower',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D animal companion scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/CompanionFollow.cs`, `Assets/Scripts/CompanionFollow.cs.meta`) with Main Camera (!u!20), grounded meadow BoxCollider, dynamic Rigidbody companion with SphereCollider, linked GUID, and modern C# Vector3.MoveTowards.',
  },
  {
    id: 'V4-UNI-06_checkpoint_timer',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D checkpoint timer scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/CheckpointTimer.cs`, `Assets/Scripts/CheckpointTimer.cs.meta`) with Main Camera (!u!20), grounded floor BoxCollider, dynamic Rigidbody runner with BoxCollider, trigger checkpoint collider, valid GUID, and modern SceneManagement.',
  },
  {
    id: 'V4-UNI-07_party_dice_roller',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D party dice scene (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/DiceRoller.cs`, `Assets/Scripts/DiceRoller.cs.meta`) with Main Camera (!u!20), grounded table BoxCollider, dynamic Rigidbody die with BoxCollider, linked script GUID, and clean modern C#.',
  },
  {
    id: 'V4-UNI-08_lantern_keeper',
    engine: 'unity_static',
    tier: 'fast',
    defaultFile: null,
    prompt: 'Create a clean Unity 3D cozy lantern courtyard (`ProjectSettings/ProjectVersion.txt`, `Assets/Scenes/Main.unity`, `Assets/Scripts/LanternKeeper.cs`, `Assets/Scripts/LanternKeeper.cs.meta`) with Main Camera (!u!20 at y=4, z=-9), grounded courtyard BoxCollider, dynamic Rigidbody keeper with BoxCollider, linked script GUID, and modern C# without Process.Start or Application.LoadLevel.',
  },
];
