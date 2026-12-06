# External 300-Repo Multi-Engine OSS Calibration Audit

**Author:** Wishsmith AI (`wishsmithai.ai`)  
**Release Target:** `@wishsmithai/wishsmith-doubt-kit v0.8.0`  
**Execution:** Google Colab CPU High-RAM (`--concurrency 12`, native Google Chrome Stable CDP + Godot 4.4.1 Linux + offline Unity YAML/C#)  
**Wall Clock:** **`337.01s`** (`1.12s`/repo effective), **`0` runner errors**

---

## 1. Executive Summary

To stress-test Wishsmith Doubt Kit at true ecosystem scale across real-world open-source indie games, we scaled calibration from `10` → `32` → `64` → `154` → **`300` permissive-licensed public GitHub repositories** (`100` Godot 4, `100` HTML5/WebGL, `100` Unity):

| Engine | Candidate Repos Scanned | Clean PASS (`100/100`) | Candidate Review | Non-Game / SDK / Missing Root Filtered | Runner Errors | Sample Clean PASS Public Games |
|---|---:|---:|---:|---:|---:|---|
| **Godot 4** | `100` | `27` | `73` | `11` | `0` | `KenneyNL/Starter-Kit-3D-Platformer`, `KenneyNL/Starter-Kit-City-Builder`, `KenneyNL/Starter-Kit-FPS`, `Brackeys/first-game-in-godot`, `Whimfoome/godot-FirstPersonStarter`, `leopeltola/Godot-3d-pixelart-demo`, `remijean/godot-3d-planet-generator`, `bitbrain/godot-gamejam` |
| **HTML5 / Canvas / WebGL** | `100` | `28` | `72` | `43` | `0` | `Hextris/hextris`, `wayou/t-rex-runner`, `jakesgordon/javascript-racer`, `jakesgordon/javascript-pong`, `jakesgordon/javascript-breakout`, `jakesgordon/javascript-tetris`, `jakesgordon/javascript-snakes`, `jakesgordon/javascript-boulderdash` |
| **Unity (Offline Static)** | `100` | `41` | `59` | `26` | `0` | `Unity-Technologies/UnityPlayground`, `SebLague/Boids`, `joebinns/stylised-character-controller`, `parwam/Pixel-Adventure`, `striderzz/2D-Platformer-Unity`, `Atennop1/SwampAttack`, `Valks-Games/Space-RPG-Game`, `fluorine/GoCube-UnityGame` |
| **Total** | **`300`** | **`96`** | **`204`** | **`80`** | **`0`** | — |

After filtering out the `80` non-game SDKs, framework packages, and build-step-only templates discovered by automated GitHub search, **`212` verified real-world open-source games** (`80` Godot 4, `66` HTML5/WebGL, `66` Unity) were curated into [`contrib/orchestrators/hunt-seeds.json`](../../contrib/orchestrators/hunt-seeds.json) (`schema: wishsmith.hunt_seeds/5`).

---

## 2. Three Real-World False-Positive Classes Squashed & Pinned

Manual triage of the `204` candidate findings exposed **3 genuine real-world false-positive patterns** across large open-source games (while leaving all true upstream bugs such as broken GUIDs, missing assets, syntax errors, oversized `>14 MB` WAVs, and legacy `Application.LoadLevel` intact):

1. **Godot 4 `@tool` Editor Addons Calling `OS.execute()` (`static_checks.mjs`, `29` findings):**
   - Real Godot 4 templates bundle editor formatter/linter plugins under `addons/` (e.g. `addons/format_on_save/format_on_save.gd`, `addons/gdLinter/gdLinter.gd`) marked `@tool` that legitimately invoke CLI linters inside the editor.
   - **Fix:** `OS.execute()` inside `@tool` scripts under `addons/` now emits a non-blocking `warn`, while runtime game scripts outside `@tool` editor plugins remain strictly blocked (`FC-GD-02`, preserving `MM-033`).
2. **Passive Hurtbox / Target `Area3D` with `monitoring = false` (`static_checks.mjs`, `18` findings):**
   - RTS and action games (e.g. `godot-open-rts` `AircraftFactory.tscn`, `AntiAirTurret.tscn`) define clickable/targetable `Area3D` nodes with `monitoring = false` and `collision_mask = 0` so other bodies/raycasts detect *them* without active outbound scans.
   - **Fix:** `FC-MASK-01` skips `Area3D` nodes that explicitly declare `monitoring = false`, while active triggers with `collision_mask = 0` remain strictly caught (`MM-053`).
3. **Optional HTML5 PWA Metadata Links (`web_game_adapter.mjs`):**
   - Static web games deployed to GitHub Pages commonly reference `/manifest.json`, `/site.webmanifest`, or `/favicon.ico` in `<link>` tags that 404 when served locally from a subdirectory.
   - **Fix:** Missing PWA manifest/icon metadata emits a `warn` instead of a blocking `FC-RES-01` game-asset error, both statically and during live Chrome CDP network inspection.

---

## 3. Regression Guards Added (`186` Live Mistake Museum Checks)

- [`MM-GOOD-15_godot_tool_addon_and_passive_area3d`](../../mistake-museum/known-good/MM-GOOD-15_godot_tool_addon_and_passive_area3d/) — Verified `ok=true` with `@tool` `addons/` `OS.execute` (warn-only) + `monitoring = false` passive `Area3D`.
- [`MM-GOOD-WEB-08_pwa_manifest_and_favicon`](../../mistake-museum/known-good/MM-GOOD-WEB-08_pwa_manifest_and_favicon/) — Verified `ok=true` live in Headless Chrome CDP (`input_frame_diff = 0.0107`) with optional `/manifest.json` and `/favicon.ico` links.
