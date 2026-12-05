# Changelog

All notable changes to **Wishsmith AI Doubt Kit** (`@wishsmithai/wishsmith-doubt-kit`) are documented here.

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
