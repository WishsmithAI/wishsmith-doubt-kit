# Changelog

All notable changes to **Wishsmith AI Doubt Kit** (`@wishsmithai/wishsmith-doubt-kit`) are documented here.

## [0.7.0] — 13-Model Frontier GPU Ablation, `FIX-TSCN-02` Godot 4 Creation Breakthrough, 154-Repo OSS Calibration & 176-Check Museum
- **13-Model, 6-Lab (`7B`–`32B`) Live GPU 3-Way Ablation (`PAPER_07`):** Benchmarked 8 frontier models (`qwen2.5-coder:32b`, `gemma3:27b-it-qat`, `qwen2.5-coder:14b`, `deepseek-r1:14b`, `qwen3:14b`, `qwen3-coder:30b` MoE, `devstral:24b`, `phi4:14b`) alongside our 5 prior baselines on Google Colab NVIDIA L4 (`273` live model-task runs, `269` harvested LLM mistakes):
  - **13-Model Mean 3-Way Lift:** `56.0%` Blind → `67.4%` `+Diagnostics` (`+11.4%`) → **`78.0%` `+wishsmith heal` (`+22.0%` total lift; `+10.6%` additional lift strictly from deterministic auto-healing; `60` recovered tasks including `21` direct zero-token rescues)**.
  - **Godot 4 Reliability More Than Doubles (`2.08×`):** `34.6% → 72.1%` (`+37.5%`); Unity reaches **`98.5%`** (`12/13` models hitting `100%`).
  - **Reasoning Model & MoE Highlights:** Added `<think>...</think>` stripping & `--no-think` support to `wishbench/run_llm_eval.mjs`; `deepseek-r1:14b` achieves **`+33.3%` total lift (`52.4% → 85.7%`)**, `phi4:14b` achieves **`+28.6%` (`47.6% → 76.2%`)**, and `qwen3-coder:30b` MoE sustains **`64.7 tok/s`** on L4.
- **`FIX-TSCN-02` Shatters the `0/14` Godot 4 `.tscn` Creation Wall:**
  - Deep deterministic `.tscn` and `project.godot` healer (`doubt-kit/float-fix/fixers/scene_fixer.mjs`) repairs YAML-style `project.godot`, `[gd_scene_root]`, inline `[node]` header properties, `SubResource{...}` & unquoted integer `SubResource( 1 )`, Godot 3 `Pool*Array` & `BoxShape3D.extents -> size (2×)`, out-of-order resource blocks, inline `BoxMesh(...)`/`BoxShape3D(...)` constructors, dangling resource refs, and `load_steps`.
  - **Causal Proof:** Raw Godot 4 creation (`CREATE-GD-01`, `CREATE-GD-02`) jumped from **`0/14` (`0.0%`)** in `v0.6.0` (and `0/16` Blind / `0/16` `+Diag`) to **`6/16` (`37.5%`) PASS with `wishsmith heal` across 5 models** — lifting **`qwen2.5-coder:32b` to `90.5%` overall and `100/100` (`6/6`) Track B Creation** (both Godot 4 scenes rescued directly with zero extra tokens!).
- **154-Repo Real-World OSS Multi-Engine Calibration & `125`-Seed Curated List:**
  - Scanned `154` MIT/CC0 repos (`50` Godot 4, `58` HTML5/Web, `46` Unity) on Colab CPU High-RAM in `228.77s` with `0` runner errors (`contrib/orchestrators/colab_hunt_150.py`).
  - Eliminated 4 real-world false positives (inherited `.glb`/`.tscn` scene root-name paths, `.vscode`/`.github`/`.idea` JSONC files, wide low-MP animation sprite strips, and Unity `~`-suffixed tooling folders + `UnityEngine.UI.dll` GUID `f70555f144d8491a825f0804e09c671c`) and curated **`125` genuine game repos** (`33` Godot 4, `54` HTML5, `38` Unity) in `contrib/orchestrators/hunt-seeds.json`.
- **176-Check Mistake Museum (`161 → 176` Live Checks):** Added `MM-070`..`MM-074`, **7 live Godot 4.4.1 `FIX-TSCN-02` AUTOFIX proofs**, and 3 new real-world zero-FP guards (`MM-GOOD-13`, `MM-GOOD-14`, `MM-GOOD-UNI-06`).
- **Godot 4.4 Draco/Quantization GLB Guard & Cross-Session Blackboard (`wishsmith bus`):**
  - `pantry_check.mjs` now rejects `KHR_draco_mesh_compression` & `KHR_mesh_quantization` for Godot 4.4 compatibility, accepts `MIT` + `CC0-1.0`, and validates `index.json`/`catalog.json`.
  - Added zero-dep `bin/wishsmith-bus.mjs` (`wishsmith bus`) for multi-agent ecosystem coordination plus `contrib/orchestrators/colab_3d_animal_forge.py` (forged 20 MIT WebP PBR living animals & props, `20/20` `pantry-check` PASS).

## [0.6.0] — 7-Model (`7B`–`32B`) 3-Way Ablation, Deterministic Auto-Heal Leaps, 64-Repo Calibration & 161-Check Museum
- **7-Model, 5-Family (`7B`–`32B`) GPU 3-Way Ablation Benchmark (`PAPER_06`):** Expanded WishBench-QA v2 to **21 multi-engine tasks** (adding from-scratch **Godot 4 3D** & **Unity 3D** creation tasks) and benchmarked `qwen2.5-coder:32b`, `codestral:22b`, `deepseek-coder-v2:16b`, `qwen2.5-coder:14b`, `gemma2:9b`, `llama3.1:8b`, and `qwen2.5-coder:7b` on a Google Colab NVIDIA L4 GPU:
  - **Mean 3-Way Lift:** `50.3%` Blind → `61.2%` `+Diagnostics` (`+10.9%`) → **`71.4%` `+wishsmith heal` (`+21.1%` total; `+10.2%` additional lift strictly from deterministic auto-healing, `13` zero-token rescues)**.
  - **Godot 4 Reliability Doubles (`2.0×`):** `32.1% → 64.3%` across all 7 models (`gemma2:9b` surges `5.0×`: `12.5% → 62.5%`).
  - **Small Model + Wishsmith Crushes 32B Blind:** `qwen2.5-coder:14b` + `wishsmith heal` hits **`90.5%` (`15/15 = 100%` Track A, `100%` HTML5, `100%` Unity including from-scratch `CREATE-UNI-01`)** vs `qwen2.5-coder:32b` Blind (`61.9%`).
- **Interactive Zero-CDN SVG Leaderboard (`wishbench/site/index.html`):** Upgraded `run_wishbench.mjs` with live engine filter tabs (`All | Godot 4 | HTML5 / Web | Unity`), dynamic KPI cards, and grouped SVG bar charts visualizing Blind vs `+Diagnostics` vs `+wishsmith heal`.
- **Major Deterministic Auto-Healer & Engine Upgrades:**
  - `FIX-FLOOR-01`: Auto-injects solid `StaticBody3D + BoxShape3D` under visual-only `ground_surface = true` floors (`MM-008` auto-healed in live Godot 4.4.1!).
  - `FIX-UNI-CAM-01`: Auto-repairs hallucinated `!u!15`/`!u!81` Camera classIDs AND injects valid `Main Camera` into camera-less `.unity` scenes (rescued 4 models on `MM-UNI-005` + `gemma2:9b` on `CREATE-UNI-01`!).
  - `FIX-TSCN-01`: Deterministically repairs 22B/32B `.tscn` syntax hallucinations (unquoted `[node]` attrs, `parent=Main` -> `parent="."`, `type="GDScript"` -> `type="Script"`, unquoted `id=1`, and C++ `//` trailing comments — verified live in Godot 4.4.1!).
  - Instant `node:vm` browser-accurate JS syntax checking (`20×` faster + catches top-level `Illegal return statement` -> `MM-WEB-024`).
- **One-Command Agent Adoption & 10-Tool MCP:** Added `wishsmith init-agent <repo>` generating `.mcp.json`, `.cursor/rules/wishsmith-qa.mdc`, `WISHSMITH_AGENT.md`, and `.github/workflows/wishsmith-qa.yml` + MCP Tool #10 `explain_error_code` + Release Verify Gate #16 (`init_agent_bootstrap`).
- **64-Repo Real-World OSS Calibration (`EXTERNAL_MULTIENGINE_64_REPO_AUDIT.md`):** Scaled `hunt-seeds.json` to 64 independent GitHub games (`16` Godot 4, `28` HTML5, `20` Unity), adding Git LFS pointer support, official UGUI `Mask`/`PixelPerfect`/`PostProcess` GUIDs, TMP Examples exclusion, and Godot 4.5+ `format=4` version gating (`47/64 Clean PASS`, `0.0%` FP on Unity and Godot 4.4, `44.17s` wall time, `0` clone errors).
- **161-Check Mistake Museum (`146 → 161` Live Checks):** Harvested `MM-063` (`FileAccess.new()`), `MM-064`–`MM-069` (all five model families' `.tscn` creation hallucinations), `MM-WEB-024`, `MM-GOOD-12`, `MM-GOOD-UNI-05`, and 5 new AUTOFIX E2E proofs (`MM-008`, `MM-064`, `MM-UNI-005`, `MM-UNI-013`, `MM-WEB-023`).

## [0.5.0] — Live 4-Model GPU WishBench-QA Leaderboard, 32-Repo 0%-FP Calibration & 146-Check Mistake Museum
- **Live GPU-Verified WishBench-QA Leaderboard Unlocked (`4` Open-Source LLMs on Colab NVIDIA L4):** Benchmarked `qwen2.5-coder:14b`, `qwen2.5-coder:7b`, `deepseek-coder-v2:16b`, and `llama3.1:8b` via new zero-dep `wishsmith llm-bench` (`wishbench/run_llm_eval.mjs`) + `contrib/orchestrators/colab_wishbench_llm.py`. Proved **`+18.1%`** mean Pass@1 → Pass@3 lift (`51.4% → 69.4%`) and **`+29.2%`** mean Godot 4 lift (`45.8% → 75.0%`, with `llama3.1:8b` jumping `33.3% → 83.3%`). Full study in [`PAPER_05`](./docs/research/PAPER_05_COLAB_L4_MULTI_LLM_EMPIRICAL_EVALUATION.md).
- **Parallel 32-Repo OSS Museum Hunter & 0%-FP Multi-Engine Calibration (`EXTERNAL_MULTIENGINE_32_REPO_AUDIT.md`):** Upgraded `wishsmith hunt` with async worker pool (`--concurrency N`), 2-browser SwiftShader semaphore, `-c core.longpaths=true`, and 32 curated OSS repos (`10` Godot 4, `14` HTML5/WebGL, `8` Unity) achieving **26/32 Clean PASS + 6 genuine upstream bugs (`0` false positives, `0` clone errors)**.
- **8 Real LLM Hallucinations Harvested Into Mistake Museum & Auto-Fixers (`132 → 146` Live Checks):**
  - Godot 4: `MM-058` hallucinated `[gd_scene format=4]` (+ `scene_fixer` auto-repair), `MM-059` redeclared `var velocity` on `CharacterBody3D`, `MM-060` removed `move_and_slide_with_snap()`, `MM-061` 1-arg `move_and_slide(vel)`, `MM-062` Godot 3 `BUTTON_LEFT` (+ `gdscript_fixer` auto-repairs for all four), plus `MM-057` dangling `uid://` `main_scene` and `MM-GOOD-11`.
  - Unity: `MM-UNI-013` hallucinated `!u!15`/`!u!81` Camera classID, official Unity Package Manager GUID allowlist (UGUI/TMP/URP/InputSystem/Cinemachine/ProBuilder), 2D orthographic camera & flipped `SpriteRenderer` support, binary `.unity` asset handling, transitive `PrefabInstance` camera resolution (`MM-GOOD-UNI-03`, `MM-GOOD-UNI-04`, `MM-AST-007`).
  - HTML5/Web: `MM-WEB-022` `img.onload` 404 render deadlock, `MM-WEB-023` hallucinated `canvas.requestAnimationFrame()` (+ `web_fixer` `FIX-WEB-RAF-01`), non-`index.html` entry resolution, protocol-relative URLs, offscreen slide-in CSS drawer exclusion, DOM Play-button clicker (`MM-GOOD-WEB-07`).

## [0.4.0] — Multi-Engine Self-Healing, Dual-Target HTML5 Compiler & Offline Studio
- **Dual-Target Instant HTML5 Recipe Compiler (`--target web`):** Compiles all 6 `wishsmith.recipe/2` games across all 5 Technique Kits directly into zero-install offline HTML5 Canvas games (`< 50 ms`), verified live via Chrome CDP + MCP `compile_and_verify`.
- **Self-Contained Offline HTML Diagnostic Studio (`wishsmith report`):** Single-file, zero-CDN HTML reports with 6-axis Gatekeeper bars, inline base64 PNG proof, Before/After autofix deltas, Mistake Museum links, and one-click Copy Fix Prompts.
- **Searchable Mistake Museum Encyclopedia (`wishsmith museum-catalog`):** Auto-generates offline interactive `mistake-museum/CATALOG.html` and GitHub-readable `mistake-museum/CATALOG.md`.
- **Real-World OSS HTML5 Calibration (`8/8 PASS, 0 FP`):** Calibrated `web_game_adapter.mjs` + `png_sanity.mjs` against 8 real open-source HTML5 games (canvas crop + scrollbar inset, monochrome arcade support, title-screen click+key wakeup, multi-page `.html` entry resolution, vendored `.min.js` warnings).
- **HTML5 Auto-Fixer (`web_fixer.mjs`) & Universal PNG/WAV Hygiene (`FC-TEX-01`, `FC-AUDIO-01`):** Deterministic web fixes (`FIX-WEB-PRIV-01`, `FIX-WEB-CANVAS-01`, `FIX-WEB-HUD-01`, `FIX-WEB-SCROLL-01`) + pure-Node PNG/WAV checks across Godot, Web, and Unity.
- **One-Command Closed-Loop Self-Healer (`wishsmith heal` + MCP Tool #9 `heal_game_project`):** Check → multi-engine auto-fix → re-check → offline HTML report → `<= 8 KB` Residual Agent Repair Brief.
- **Turnkey Google Colab Continuous QA & Chaos Hunter Notebook:** `contrib/orchestrators/wishsmith_colab_lab.ipynb`.
- **132-Check Mistake Museum & 15-Gate Release Audit:** Expanded from `103` → `132` live checks (`0` failed, `0` skipped) and added GitHub Pages Showcase deployment workflow (`deploy-pages.yml`).

## [0.3.0] — Zero-Dep Multi-Engine Adapter Core
- Added auto-detecting multi-engine adapter core (`godot4`, `web_game` live Chrome/Edge CDP + pure-Node PNG decoder, `unity_static` offline `.unity`/`.prefab`/`.meta`/C# QA + `unity_fixer.mjs`, `glb_pantry`).
- Added 2 standalone HTML5/WebGL games (`starlight_math_glider`, `voxel_island_webgl`) and expanded Mistake Museum to 103 live checks + 8-mutation cross-engine chaos suite + 8-tool MCP (`check_game_project`).

## [0.2.0] — Doubt Kit v2, CC0 GLB Pantry, Technique Kits & WishBench-QA
- Shipped 25 embedded-texture CC0 Kenney `.glb` models, 5 Technique Kits, 6 playable Godot 4.4.1 games + bespoke `starlight_obelisk.glb`, 6-tool stdio MCP server, HITL handoff sandbox, and WishBench-QA harness.
- Calibrated Godot 4 verifier across 10 real external Godot 4 3D repos (`303 -> 0` false positives, `10/10 PASS`).

## [0.1.0] — Initial Godot 4 Doubt Kit & Recipe v1 Foundation
- Initial static `.tscn`/`.gd` grounding checks, `float-fix`, Gatekeeper, and `wishsmith.recipe/1` compiler.
