# Paper 01: GitHub Ecosystem, AI Game Benchmarks, and Competitive Gap Analysis

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Round 4 Hardened Spec)
- **Status:** Architecture, Literature Review & Market Gap Study (Offline-First / Apache-2.0 Open-Source Core)
- **Epistemic Labels:** Facts observed directly in local source files, command runs, live tool outputs, or published papers/repositories are labeled `VERIFIED`; strategic conclusions and architectural syntheses are labeled `INFERRED`; effort, storage, and performance bounds are labeled `ESTIMATE`.

---

## 1. Executive Thesis

**Do not build another 300-tool Godot editor-manipulation MCP.** That authoring layer on GitHub is already crowded. Instead, the durable open-source wedge for Wishsmith AI is **Doubt Kit + Mistake Museum**: a zero-dependency, offline-first **3D spatial, physics-bitmask, visual-sanity, and real-input playtest verification gate + deterministic auto-repair engine** for AI-generated or AI-edited Godot 4.4+ games (`INFERRED`).

Recent peer-reviewed and preprint benchmarks isolate why AI-built Godot games still fail silently (`VERIFIED`):
- **GameDevBench (ICML 2026)** evaluates coding agents on **333 Godot 4 tasks** spanning 2D/3D graphics, shaders, UI, and gameplay logic. While frontier models reach strong pass rates (~70%+) on scripting logic when given visual feedback loops, they lag sharply on **3D spatial layout, shaders, and visual correctness** when operating blind.
- **GameCraft-Bench** evaluates **140 end-to-end Godot tasks across 15 game families** along *Engine Grounding*, *Artifact Completeness*, and *Interactive Verification*. Frontier coding agents score **below 42%**, failing systematically on `collision_layer`/`collision_mask` bitmask desyncs, `move_and_slide()` errors, concave dynamic shapes, Jolt vs. GodotPhysics `Area3D` overlap surprises, broken `res://` asset references, viewport/HUD clipping, and `gl_compatibility` GLSL 3.3 shader mismatches.
- **GlitchAgent (2025/2026)**, **Multi-Label Perceptual Bug Detection (2026)**, and **EA Rendered Glitches CNN (2024)** demonstrate that post-hoc rendered glitch detection (floating objects, clipping, Z-fighting) requires temporal frame awareness because naive SSIM breaks under dynamic 3D lighting — yet none of those vision pipelines emit deterministic `.tscn` / `.gd` patches or block regressions via a reproducible chaos museum.

**Strategic Wedge (`INFERRED`):**
Existing GitHub MCPs act as **hands** that write scripts and mutate nodes; prompt skill packs act as **advice**. **Wishsmith Doubt Kit acts as the independent QA judge and deterministic patcher** sitting downstream of *any* author (human, Claude Code, Codex, Grok, Antigravity, or our own recipe compiler).

```text
  [ Coding Agent: Claude Code / Codex / Cursor / Antigravity ]
                 |                          ^
    authors via  |                          |  structured JSON findings
   shin-godot-mcp /                         |  + 4-panel contact sheet
   Godot-MCP / recipe                       |  + deterministic .tscn/.gd diffs
                 v                          |
         [ WISHSMITH DOUBT KIT (Offline CLI + stdio MCP) ]
                 |
                 +---> [ Mistake Museum (known-failures + known-good) ]
                 +---> [ Gatekeeper 6-Axis Score -> Verified Artifact / Web Build ]
```

---

## 2. Live GitHub & Academic Ecosystem Survey (23 Reference Projects & 5 Papers)

Every external repository below was verified in live search and grouped by architectural layer so we avoid duplicating crowded tooling (`VERIFIED` URLs and focus areas; `INFERRED` blind spots):

| Layer | Repository / Paper | Primary Capability | Gap / Blind Spot vs. Wishsmith Doubt Kit |
|---|---|---|---|
| **Editor MCP (C# / Addon)** | [`IvanMurzak/Godot-MCP`](https://github.com/IvanMurzak/Godot-MCP) | C# editor plugin + `godot-cli` for Godot 4.3+; undoable scene edits, C# builds, console logs, screenshots | Requires editor/addon coupling; lacks automated 5-ray 3D support-surface oracle and deterministic `.tscn` repair museum |
| **Editor MCP (Wide Surface)** | [`KeeVeeG/godot-mcp`](https://github.com/KeeVeeG/godot-mcp) | 300+ tools across 40+ modules over a WebSocket editor bridge | Heavy context-window tool overhead; focused on authoring scenes rather than independently gating AI regressions |
| **Editor MCP (Fork/Export)** | [`tugcantopaloglu/godot-mcp`](https://github.com/tugcantopaloglu/godot-mcp) | ~150+ tools for Godot 4.x, autoload-aware script inspection, export automation | Editor-coupled; does not compute `snap_delta_y` raycasts, collision bitmask graphs, or luminance blowout gates |
| **Editor MCP (Minimal)** | [`Coding-Solo/godot-mcp`](https://github.com/Coding-Solo/godot-mcp) | Launches Godot editor/debug processes and captures runtime console output | Leaves spatial, physics, shader, and UI verification to the calling LLM |
| **Editor MCP (`stdio`)** | [`omer-metin/shin-godot-mcp`](https://github.com/omer-metin/shin-godot-mcp) | Pure `stdio` MCP tailored for Claude Code (zero WebSocket port conflicts), file + CLI bridge | Authoring transport only — ideal upstream **partner** to pair with `wishsmith-mcp` |
| **Runtime Bridge MCP** | [`Erodenn/godot-mcp-runtime`](https://github.com/Erodenn/godot-mcp-runtime) | Injects runtime bridge to inspect live trees, synthesize inputs, execute dynamic GDScript | Requires an external LLM to manually drive every test; no baked regression suite or fixed `.tscn` auto-fixers |
| **Docs Lookup MCP** | [`fernforestgames/mcp-server-godot-docs`](https://github.com/fernforestgames/mcp-server-godot-docs) | Structured lookup of Godot class methods, signals, and properties | Reference-only; validates zero project artifacts |
| **In-Editor Agents** | [`ziva-sh/ziva-agent-plugin-godot`](https://github.com/ziva-sh/ziva-agent-plugin-godot), [`godot-fun/gai`](https://github.com/godot-fun/gai) | Autonomous in-editor loops editing scenes/scripts with git-style diffs | Authoring agent grades its own output inside the same loop (`self-grading bias`) |
| **GDScript Lint / Format** | [`Scony/godot-gdscript-toolkit`](https://github.com/Scony/godot-gdscript-toolkit) (`gdlint`, `gdformat`), [`graydwarf/godot-gdscript-linter`](https://github.com/graydwarf/godot-gdscript-linter) | Static GDScript syntax, formatting, and complexity linting | Blind to `.tscn` 3D geometry, collision shapes, shaders, and runtime execution |
| **Static Scene Doctor** | [`codevogel/godot_doctor`](https://github.com/codevogel/godot_doctor) | Declarative pre-runtime scene/node/resource validation + `PackedScene` safety + CLI CI | Static only; cannot execute `PhysicsDirectSpaceState3D` raycasts, catch void falls, or render framebuffers |
| **AI Guardrails** | [`brocolriri/godot-guard`](https://github.com/brocolriri/godot-guard) | Blocks Godot 3 syntax regressions and verifies headless project boot | No 5-ray multi-surface grounding, no `$0` pixel-sanity gate, no automated `float-fix` repair |
| **Collision & Prompt Skills** | [`Adrien-Lucas/godot-collision-presets`](https://github.com/Adrien-Lucas/godot-collision-presets), [`EL4CTEO/godot-skills`](https://github.com/EL4CTEO/godot-skills), [`vl4dt/godot-skills`](https://github.com/vl4dt/godot-skills) | Reusable collision layer presets and Markdown agent rules for Claude/Cursor/Codex | Advisory prompt text only; agents routinely violate skills unless enforced by an execution gate |
| **AI-First Test & Semantic UI** | [`shohu/godot-ai-test`](https://github.com/shohu/godot-ai-test), [`gua-project/gua`](https://github.com/gua-project/gua), `godot-ai-playtest` | JSON test assertions + `@visual` pixel diffs (`godot-ai-test`), cross-process TCP JSON-RPC (`godot-ai-playtest`), Playwright-style semantic UI WebMCP tree (`gua-tester` with `GUA_ENABLE_REMOTE_AUTOMATION=ON`) | Require developer-written assertions or custom remote-automation builds; none provide out-of-the-box 3D grounding fixes or a Chaos Museum |
| **Unit Test Suites** | [`bitwes/Gut`](https://github.com/bitwes/Gut), [`GodotEngine/GdUnit4`](https://github.com/GodotEngine/GdUnit4) | Standard GDScript unit/integration test runners + GitHub Actions support | Require manually authored tests per project; blind to unasserted 3D floating/sinking or shader failures |
| **Engine & Demo Targets** | [`Calinou/godot-rendering-tests`](https://github.com/Calinou/godot-rendering-tests), [`godotengine/godot-tests`](https://github.com/godotengine/godot-tests), [`godotengine/godot-demo-projects`](https://github.com/godotengine/godot-demo-projects), [`godotengine/tps-demo`](https://github.com/godotengine/tps-demo) | Official Godot rendering/physics tests and canonical 3D reference demos | Engine regression suites & demo projects — ideal **Phase 2 battle-test targets** for Doubt Kit calibration |
| **Academic Benchmarks** | **GameDevBench** (ICML 2026), **GameCraft-Bench** | 333 tutorial / 140 end-to-end Godot 4 tasks measuring agent game-engineering reliability | Benchmarks only; establish the exact taxonomy of agent failures Doubt Kit gates |
| **Perceptual VLM/CNN QA** | **GlitchAgent** (2025/2026), **Multi-Label Perceptual Bug Detection** (2026), **EA Rendered Glitches CNN** (2024) | SAM + VLM temporal video grounding and CNNs for clipping, floating, Z-fighting | Compute-heavy, post-hoc visual detection only; zero deterministic `.tscn`/`.gd` patch generation |

---

## 3. Architectural Decision Matrix: Borrow vs. Build vs. Partner (`INFERRED`)

Discipline against feature sprawl requires explicitly separating what we **borrow**, what we **build ourselves**, and what we **decline**:

| Component | Decision | Concrete Action |
|---|---|---|
| **Editor Scene Authoring MCP** | **Partner** | Recommend pairing `shin-godot-mcp` (or `KeeVeeG/godot-mcp`) for editing; `wishsmith-mcp` stays strictly 6 verification/repair/compile/export tools |
| **GDScript Formatting / Style** | **Borrow / Optional** | Let projects run `gdlint`/`gdformat` if Python is installed; keep Doubt Kit core 100% Node + Godot binary (zero mandatory Python runtime) |
| **Semantic UI Rect2 Inspection** | **Borrow Concept, Build Native** | Adopt `gua-project/gua`'s live `Control.get_global_rect()` tree-audit pattern directly inside `probe_runner.gd` without custom engine build flags |
| **Calibration Stress Targets** | **Borrow Targets** | Clone `godotengine/godot-demo-projects` (`3d/platformer`), `godotengine/tps-demo`, and MIT/CC0 demos into `.wishsmith-cache/external_eval/` for Phase 2 calibration |
| **5-Ray Spatial + Mask + Bot + Pixel Sanity** | **Build Core** | Own `RFC-01`..`RFC-06` inside `doubt-kit/float-check/`, `doubt-kit/float-fix/`, `doubt-kit/playtest-bot/`, and `doubt-kit/gatekeeper/` |
| **Mistake Museum (`known-failures/` + `known-good/`)** | **Build Core Moat** | Compounding, machine-runnable regression suite (`MM-001`..`MM-050` + positive guards) verifying zero regressions and `< 10%` false positives |
| **Multi-Laptop Cluster / Cloud VLM QA** | **Decline / Defer** | Relegate `tailscale-runner.py` & `drive-qa-watcher.py` to `contrib/orchestrators/`; run `$0` pixel sanity + `xvfb-run`/`llvmpipe` CI before paying for VLM tokens |

---

## 4. Mapping Academic Failure Modes to Doubt Kit v0.1 vs. v2

Every failure category documented in **GameCraft-Bench** and **GameDevBench** maps directly onto our existing v0.1 files (`VERIFIED`) and target Doubt Kit v2 upgrades (`Paper 02` RFCs):

| Academic Failure Mode (`GameCraft-Bench` / `GameDevBench`) | v0.1 Codebase Status (`VERIFIED`) | v0.1 Exact Blind Spot (`file:line`) | Doubt Kit v2 Spec (`Paper 02`) |
|---|---|---|---|
| **Floating / sunk props & terrain misalignment** | Partial (`FC-FLOAT-01`, `FC-RT-FLOAT`) | `static_checks.mjs:320-336` & `probe_runner.gd:161-177` assume flat `ground_y = 0`; `scene_fixer.mjs:158-181` slams table lamps to `y = 0` | `RFC-01`: 5-ray `PhysicsRayQueryParameters3D` + XZ-AABB static support + `snap_delta_y` |
| **Collision layer / mask desync** | Absent | Zero `collision_layer` / `collision_mask` parsing in `static_checks.mjs` | `RFC-02`: `FC-MASK-01` reachability graph across `.tscn` & live tree (defaulting omitted bits to `1`) |
| **`CharacterBody3D` void fall & broken movement** | Partial (`FC-RT-FALL`) | `probe_runner.gd:156-159` checks spawn `y` only; `main.gd:208-218` cheats playthroughs directly without moving | `RFC-03`: Delete `wishsmith_simulate_playthrough()`; drive real `InputEventAction` `bot_probe.gd` (`FC-RT-STUCK`, `FC-RT-INTERACT`) |
| **Concave dynamic colliders & Jolt divergence** | Absent | `static_checks.mjs:296-318` checks shape existence only, not shape safety or `physics_engine` flags | `RFC-02`: `FC-SHAPE-01` (concave mesh on moving body) + `FC-JOLT-01` (`areas_detect_static_bodies`) |
| **Godot 3 syntax & GLES3 shader failure** | Partial (`FC-GD-01`, `FC-RT-ERR`) | Catches `extends Spatial` / `export var` / stderr parse errors, but misses visual blackout/grey shader output | `RFC-04` + `RFC-05`: `FC-VIS-FLAT` catches broken `gl_compatibility` / `shader_gles3.cpp` grey renders; `llvmpipe` CI `opengl3` check |
| **Whiteout glare & overlapping HUD controls** | Blind | `godot_runtime_check.mjs:10-17` checks PNG magic bytes only; missed blown-out `#D8CBB8` plaza & overlapping labels | `RFC-03` + `RFC-04`: `FC-VIS-BLOWOUT`, 4-panel contact sheet, `FC-RT-HUD-OVERLAP`, `FC-RT-HUD-CLIP` |
| **Broken `res://` paths & unsafe scripts** | Working (`FC-RES-01`, `FC-GD-02`) | Verified on `MM-006` (`static_checks.mjs:194-201, 215-219`) and `MM-007` (`RC-NC-*`) | Preserve strict hard-block; add `.glb` bottom-pivot & triangle-budget check (`Paper 03 §5`) |
| **Gatekeeper scoring blind spot** | Flawed (`scoring.mjs:14-27`) | 5-axis `computeScores()` omits `visual_sanity` and drops `FC-VIS-*`/`FC-MASK-*`/`FC-RT-SUNK`, allowing `overall=100` on failures | `RFC-06`: 6-axis scoring (`structural`, `geometry_grounding`, `physics_collision`, `script_safety`, `runtime_playability`, `visual_sanity`) |
| **Museum positive-fixture harness gap** | Flawed (`run_museum.mjs:57-81`) | Asserts every case directory in `known-failures/` fails (`codes.includes(expectedCode)`); cannot run PASS false-positive guards | `Paper 04 §2`: Dual `known-failures/` + `known-good/` (`expectPass: true`) museum harness |

---

## 5. Honest v0.1 Baseline Autopsy & Moat Durability (SWOT)

### What v0.1 Actually Proved (`VERIFIED`)
- Zero-dependency Node CLI (`bin/wishsmith.mjs`), JSON recipe schema (`recipes/schema/game_recipe.schema.json`), compiler (`recipes/compiler/compile_recipe.mjs`), static/runtime `float-check`, automated `float-fix`, Gatekeeper, SHA-256 cached shell pipeline (`pipeline/build-and-verify.sh`), HITL sandbox (`handoff/handoff.mjs`), and 8-case Mistake Museum + 6-defect chaos fixture all execute offline with real Godot `4.4.1-stable` (`MUSEUM ok=true passed=10 failed=0`, `GATEKEEPER verdict=PASS` across all 3 portals, real windowed PNG captures).

### Real Defects Found by Local & Live Codebase Audit (`VERIFIED`)
1. **Windows `MAX_PATH` Shader-Cache Failure:** Deeply nested `APPDATA` caused Godot `drivers/gles3/shader_gles3.cpp:810` (`Condition "err != OK"`) to silently render flat grey geometry until fixed in `godot_runtime_check.mjs:24-28`.
2. **Whiteout Plaza & Overlapping `Label3D`:** Observed directly in `*_final.png` visual captures (`world_builder.gd:75` `#D8CBB8` clips near-white under ACES + sun; `world_builder.gd:198` `StationTitle` collides visually with distant landmarks), proving byte-level PNG checks (`godot_runtime_check.mjs:10-17`) are insufficient.
3. **Flat-World Grounding Assumption + Static/Runtime Conflict:** Upgrading `probe_runner.gd` alone would still fail `--tier fast` unless `static_checks.mjs:330` and `float-check/cli.mjs` understand multi-surface support (`RFC-01 §2.4`).
4. **Cheating Playthrough Probe & Quiz Cloning:** `main.gd:208-218` skips movement/collision, and all 3 portals share a single multiple-choice kiosk loop (`Paper 03 §4`).
5. **Dual-Suite Museum & 6-Axis Score Gaps:** Discovered in `run_museum.mjs:77` and `scoring.mjs:14-27` during Round 4 live audit.

### Moat Durability (`INFERRED` SWOT)
- **Strength:** Every bug we encounter (like Windows `MAX_PATH` shader greyout or Jolt `Area3D` defaults) becomes a permanent, zero-token automated regression fixture in `mistake-museum/`.
- **Weakness:** Until calibrated on external third-party GitHub repos (`Phase 2 Gate K2`), non-recipe scenes risk false-positive noise.
- **Opportunity:** Becoming the default open-source verification step invoked by Claude Code / Codex / `shin-godot-mcp` users (`WishBench-QA` leaderboard).
- **Threat:** Crowded Godot MCP repos adding shallow lint rules (`godot-guard` / `godot_doctor`), or unaddressed trademark collision with CurseForge's `Wishsmith` Minecraft mod (`Paper 03 §7`).
