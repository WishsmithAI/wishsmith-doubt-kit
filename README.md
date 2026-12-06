# Wishsmith AI — Multi-Engine Doubt Kit, Self-Healing QA & Dual-Target Game Pipeline (`v0.7.0`)

**Wishsmith AI** (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit` · [Live Showcase & 13-Model Frontier Leaderboard](https://wishsmithai.github.io/wishsmith-doubt-kit/)) is a 100% offline, zero-fee, zero-login, zero-npm-dependency open-source **Multi-Engine Game QA & Auto-Repair Suite**, **10-tool stdio MCP server**, **one-command `wishsmith init-agent` repo bootstrapper**, **176-check Mistake Museum**, **Offline HTML Diagnostic Studio**, **125-Seed Multi-Engine OSS Hunter**, and **Dual-Target Recipe Compiler** (`Godot 4.4.1 3D` + instant zero-install offline `HTML5 Canvas`).

External coding agents (**Claude Code**, **Codex**, **Cursor**, **Grok Bot**, **Antigravity**) and human indie creators can drop Wishsmith into ANY game repo with `wishsmith init-agent <repo>` and run one command — `wishsmith heal <project-dir>` or `wishsmith check <project-dir>` — against **ANY** supported game project:
- **Godot 4.x** (static XZ grounding, Godot 4.4 `uid://` & Godot 4.5+ version-aware `format=4`, deep `.tscn` & `project.godot` hallucination detection + **`FIX-TSCN-01`/`FIX-TSCN-02`** auto-repair, visual-only floor `FIX-FLOOR-01` collider injection, `var velocity`/`move_and_slide`/`BUTTON_LEFT`/`FileAccess.new()` detection + auto-repair, inherited `.glb` scene awareness, collision bitmask/Jolt/shader/COPPA checks, 5-ray physics raycast, real keyboard/gamepad bot, `$0` pixel sanity, multi-surface `snap_delta_y` auto-repair)
- **HTML5 / Canvas2D / WebGL / Three.js / Phaser** (instant `node:vm` browser-accurate syntax checking including top-level `Illegal return`, live headless Chrome/Edge CDP over built-in Node `WebSocket`, canvas-cropped pixel sanity, DOM HUD Rect2 overlap/clipping, DOM Play-button wakeup + keyboard frame diff, `web_fixer.mjs` auto-repair including `FIX-WEB-RAF-01`)
- **Unity (100% Offline Static)** (`.unity`/`.prefab`/`.meta` GUID graph with official UGUI/TMP/URP/InputSystem/Cinemachine/ProBuilder/PixelPerfect/PostProcess/`UnityEngine.UI.dll` allowlist, `~`-suffixed tooling folder exclusion, Git LFS pointer recognition, 2D orthographic & flipped sprite awareness, transitive `PrefabInstance` & binary scene handling, `FIX-UNI-CAM-01` missing/hallucinated camera repair, C# deprecated API & COPPA audit, deterministic YAML/C# auto-repair without Unity Editor or license)
- **Universal Media & 3D Assets** (glTF 2.0 / `.glb` CC0/MIT pantry gate with Godot 4.4 `KHR_draco_mesh_compression`/`KHR_mesh_quantization` guard + pure-Node PNG texture `FC-TEX-01` with sprite-strip awareness and WAV audio `FC-AUDIO-01` hygiene)

## Live 13-Model (`7B`–`32B`) Frontier GPU 3-Way Ablation: Blind vs. `+Diagnostics` vs. `+wishsmith heal`

Evaluated live on a **Google Colab NVIDIA L4 GPU (`24 GB VRAM`)** across **13 open-source models from 6 research labs** (`273` live model-task runs across **21 multi-engine repair & creation tasks** on real Godot 4.4.1, live Chrome CDP, and offline Unity YAML/C#) — full study in [`PAPER_07`](./docs/research/PAPER_07_FRONTIER_13_MODEL_FIX_TSCN_02_AND_154_REPO_AUDIT.md) and [Interactive SVG Leaderboard](https://wishsmithai.github.io/wishsmith-doubt-kit/wishbench/site/index.html):

| Open-Source Model (`ollama/*`) | Blind (`P@1`) | `+Diag` (`P@2`) | `+wishsmith heal` (`P@3`) | Total Lift | Godot 4 (`P@1→P@3`) | Unity (`P@1→P@3`) | Track A (QA) | Track B (Create) | Evidence |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **`qwen2.5-coder:32b`** *(+`FIX-TSCN-02`)* | `71.4%` | `81.0%` | **`90.5%`** | **`+19.1%`** | `50.0% → 87.5%` | **`100.0% → 100.0%`** | `85.33` (`13/15`) | **`100.00`** (`6/6`) | [manifest](./wishbench/results/qwen2.5-coder_32b.manifest.json) |
| **`gemma3:27b-it-qat`** *(+`FIX-TSCN-02`)* | `71.4%` | `76.2%` | **`90.5%`** | **`+19.1%`** | `50.0% → 87.5%` | **`100.0% → 100.0%`** | `87.66` (`14/15`) | `83.33` (`5/6`) | [manifest](./wishbench/results/gemma3_27b-it-qat.manifest.json) |
| **`qwen2.5-coder:14b`** *(+`FIX-TSCN-02`)* | `66.7%` | `71.4%` | **`90.5%`** | **`+23.8%`** | `50.0% → 87.5%` | **`80.0% → 100.0%`** | **`89.33`** (`15/15`) | `70.84` (`4/6`) | [manifest](./wishbench/results/qwen2.5-coder_14b.manifest.json) |
| **`deepseek-r1:14b`** *(+`FIX-TSCN-02`)* | `52.4%` | `66.7%` | **`85.7%`** | **`+33.3%`** | `25.0% → 75.0%` | **`80.0% → 100.0%`** | `82.33` (`14/15`) | `66.67` (`4/6`) | [manifest](./wishbench/results/deepseek-r1_14b.manifest.json) |
| **`qwen3:14b`** *(+`FIX-TSCN-02`)* | `66.7%` | `85.7%` | **`85.7%`** | **`+19.0%`** | `37.5% → 62.5%` | **`80.0% → 100.0%`** | `81.67` (`14/15`) | `66.67` (`4/6`) | [manifest](./wishbench/results/qwen3_14b.manifest.json) |
| **`qwen3-coder:30b`** *(MoE, `64.7 tok/s`)* | `71.4%` | `76.2%` | **`81.0%`** | `+9.6%` | `50.0% → 75.0%` | **`100.0% → 100.0%`** | `85.33` (`13/15`) | `66.67` (`4/6`) | [manifest](./wishbench/results/qwen3-coder_30b.manifest.json) |
| **`devstral:24b`** *(+`FIX-TSCN-02`)* | `61.9%` | `76.2%` | **`81.0%`** | **`+19.1%`** | `37.5% → 75.0%` | **`80.0% → 100.0%`** | `85.00` (`14/15`) | `54.17` (`3/6`) | [manifest](./wishbench/results/devstral_24b.manifest.json) |
| **`phi4:14b`** *(+`FIX-TSCN-02`)* | `47.6%` | `66.7%` | **`76.2%`** | **`+28.6%`** | `25.0% → 75.0%` | **`80.0% → 100.0%`** | `73.00` (`12/15`) | `66.67` (`4/6`) | [manifest](./wishbench/results/phi4_14b.manifest.json) |
| **`codestral:22b`** | `47.6%` | `57.1%` | **`71.4%`** | **`+23.8%`** | `25.0% → 62.5%` | `60.0% → 80.0%` | `73.00` (`12/15`) | `50.00` (`3/6`) | [manifest](./wishbench/results/codestral_22b.manifest.json) |
| **`gemma2:9b`** | `42.9%` | `52.4%` | **`66.7%`** | **`+23.8%`** | **`12.5% → 62.5%`** (`5×`) | **`80.0% → 100.0%`** | `72.00` (`11/15`) | `50.00` (`3/6`) | [manifest](./wishbench/results/gemma2_9b.manifest.json) |
| **`deepseek-coder-v2:16b`** *(MoE)* | `42.9%` | `52.4%` | **`66.7%`** | **`+23.8%`** | `25.0% → 62.5%` | **`80.0% → 100.0%`** | `68.67` (`11/15`) | `50.00` (`3/6`) | [manifest](./wishbench/results/deepseek-coder-v2_16b.manifest.json) |
| **`qwen2.5-coder:7b`** | `47.6%` | `61.9%` | **`66.7%`** | **`+19.1%`** | `37.5% → 62.5%` | **`80.0% → 100.0%`** | `63.83` (`11/15`) | `50.00` (`3/6`) | [manifest](./wishbench/results/qwen2.5-coder_7b.manifest.json) |
| **`llama3.1:8b`** | `38.1%` | `52.4%` | **`61.9%`** | **`+23.8%`** | `25.0% → 62.5%` | **`80.0% → 100.0%`** | `70.33` (`12/15`) | `25.00` (`1/6`) | [manifest](./wishbench/results/llama3.1_8b.manifest.json) |
| **13-Model Mean (`273` Runs)** | **`56.0%`** | **`67.4%`** (`+11.4%`) | **`78.0%`** | **`+22.0%`** *(+10.6% from heal!)* | **`34.6% → 72.1%`** (`2.08×`) | **`83.1% → 98.5%`** | **`78.27`** | **`61.54`** | — |

> **Breakthrough (`FIX-TSCN-02`):** Across 8 frontier models, from-scratch Godot 4 `.tscn` creation (`CREATE-GD-01` & `CREATE-GD-02`) stays **`0/16` Blind (`0.0%`)** and **`0/16` `+Diagnostics` (`0.0%`)**, yet jumps to **`6/16` (`37.5%`) PASS with `wishsmith heal`** across 5 models — propelling **`qwen2.5-coder:32b` to `100/100` (`6/6`) Track B Creation** with both Godot 4 games rescued at zero extra LLM tokens!
>
> **154-Repo Real-World OSS Calibration (`228.77s`, `0` runner errors):** Scaled calibration across `50` Godot 4, `58` HTML5/WebGL, and `46` Unity MIT/CC0 repos (`contrib/orchestrators/colab_hunt_150.py`), squashing 4 real-world false-positive classes (`MM-GOOD-13`, `MM-GOOD-14`, `MM-GOOD-UNI-06`), growing the Mistake Museum to **`176` live checks**, and curating **`125` genuine game seeds** in `contrib/orchestrators/hunt-seeds.json`.

## Wishsmith AI Open-Source Ecosystem

| Repository | Role | Highlights |
|---|---|---|
| [`WishsmithAI/wishsmith-doubt-kit`](https://github.com/WishsmithAI/wishsmith-doubt-kit) *(this repo)* | Multi-Engine QA, Auto-Healer, MCP & WishBench | `176`-check Mistake Museum, `FIX-TSCN-02`, `13`-model GPU leaderboard, 10-tool MCP |
| [`WishsmithAI/wishsmith-pantry`](https://github.com/WishsmithAI/wishsmith-pantry) | Open 3D CC0 + MIT PBR Game Asset Catalog | `523+` verified zero-Draco `.glb` models (incl. 20 forged living animals) + 4-tool MCP |
| [`WishsmithAI/wishsmith-arcade`](https://github.com/WishsmithAI/wishsmith-arcade) | Multi-Genre Dual-Target Recipe Library | `20` Genre Kits, `100` playable Web + Godot 4 games |
| [`WishsmithAI/wishsmith-passport`](https://github.com/WishsmithAI/wishsmith-passport) | Live AI Co-Player & Builder Agent Protocol | Voyager skill library, undo-safe voxel/world editing, real-time WS & RLVR traces |
| [`WishsmithAI/wishsmith-gamecoder`](https://github.com/WishsmithAI/wishsmith-gamecoder) | Open Game-Coding RLVR Datasets & Checkpoints | Multi-engine verified repair & agent-builder corpora (coming in Wave 2) |

## Visual Tour (Offline HTML Diagnostic Studio, Mistake Museum & Instant HTML5 Builds)

| One-Command Self-Heal (`BLOCK 65 → PASS 100`) | 176-Check Searchable Mistake Museum | Instant `--target web` HTML5 Game |
|---|---|---|
| ![Wishsmith Heal Offline Diagnostic Studio](./docs/images/heal_diagnostic_studio.png) | ![Wishsmith Mistake Museum Encyclopedia](./docs/images/mistake_museum_catalog.png) | ![Lantern Keep Courtyard Compiled HTML5](./docs/images/instant_html5_lantern_keep.png) |

## Repository Structure

```text
wishsmith-doubt-kit/
├── bin/
│   ├── wishsmith.mjs           # Offline Multi-Engine CLI entry point (v0.7.0)
│   ├── wishsmith-mcp.mjs       # Zero-dep stdio JSON-RPC 2.0 MCP server (10 tools, <=24 KB cap)
│   ├── wishsmith-bus.mjs       # Zero-dep cross-session JSONL blackboard CLI (wishsmith bus)
│   └── init_agent.mjs          # One-command drop-in MCP / Cursor / Claude / GitHub Actions setup
├── assets/
│   ├── pantry/                 # 25 self-contained CC0-1.0 Kenney GLB models + binary glTF ingest gate
│   └── custom/                 # Bespoke creator .glb override guide + starlight_obelisk.glb showcase
├── doubt-kit/                  # Localized CLI validation, self-healing & reporting tools
│   ├── adapters/               # Multi-engine core (godot4, web_game CDP + web_fixer, unity_static + fixer, png_sanity, asset_hygiene)
│   ├── float-check/            # Static XZ/bitmask/Jolt/shader/web/COPPA/PNG/WAV + 5-ray raycast + $0 visual sanity
│   ├── playtest-bot/           # Real InputEventAction playtest bot (5 kits, remove_block & room round-trips)
│   ├── float-fix/              # Multi-engine auto-repair (Godot .tscn/.gd, Unity YAML/C#, HTML5 Web)
│   ├── heal/                   # One-command closed-loop healer (check -> fix -> re-check -> HTML report -> <=8 KB brief)
│   ├── reporter/               # Self-contained offline HTML Diagnostic Studio (embedded PNG proof + Copy Fix Prompts)
│   └── gatekeeper/             # 6-axis pre-publish evaluator (structural, grounding, physics, safety, playability, visual)
├── mistake-museum/             # Self-expanding multi-engine regression & chaos dataset (176 live checks)
│   ├── CATALOG.html            # Offline interactive searchable/filterable Mistake Museum encyclopedia
│   ├── CATALOG.md              # GitHub-readable Mistake Museum catalog table
│   ├── known-failures/         # 117 failure traps across Godot 4, HTML5/Web, Unity, GLB, Assets & Recipes
│   ├── known-good/             # 28 positive false-positive guards across all engines & real-world Web/Unity/LFS idioms
│   └── broken-game-fixture/    # Deliberately flawed Godot build for chaos detection + auto-repair
├── recipes/                    # Dual-target game generation schemas & 5 Technique Kits
│   ├── schema/                 # wishsmith.recipe/1 & /2 schema + zero-dep validator
│   ├── compiler/               # Dual-target compiler: --target godot (Godot 4.4.1 3D) & --target web (instant HTML5)
│   └── templates/
│       ├── homeschool-portals/ # 3 playable v2 portals (Fractions Quarry, Biology Meadow, Reading Town)
│       ├── showcase-games/     # 3 playable v2 games (Bridge Lab, Botany Greenhouse, Lantern Keep bespoke GLB)
│       └── web-games/          # 2 standalone HTML5/WebGL games (Starlight Math Glider 2D, Voxel Island WebGL 3D)
├── wishbench/                  # Reproducible WishBench-QA & WishBench-Portals harness + static site
├── pipeline/
│   ├── build-and-verify.sh     # Tiered validation + delta testing + SHA-256 cache + --export web
│   ├── chaos-stress-test.mjs   # 8-mutation cross-engine chaos suite (Godot + Unity + HTML5 Web)
│   └── verify-standalone-release.mjs # 16-gate decoupling, SPDX, pantry, MCP, init-agent, handoff, compiler, Colab & museum audit
├── contrib/orchestrators/      # Turnkey Google Colab QA & Mistake Museum Lab (.ipynb), Tailscale SSH & Drive runners
├── handoff/                    # HITL sandbox protocol (inbox/, outbox/, archive/)
├── .github/workflows/          # Free GitHub Actions CI (xvfb + Mesa llvmpipe visual gate + Web HTML5 export)
└── docs/
    ├── AGENT_ONBOARDING.md     # Local install, MCP configs & error code glossary
    ├── LEGAL_AND_RELEASE_CHECKLIST.md # Trademark, COPPA-minimal & standalone split checklist (Gate K4)
    ├── research/               # Ecosystem gap analysis, RFCs, COPPA/CC0, 10-repo Godot & 8-repo Web audits
    └── roadmap/                # Self-grade log, Carbon Review scorecard & 90-day roadmap
```

## 5-Minute Offline Quickstart

Prerequisites: **Node.js 18+** (built-in `WebSocket`/`fetch`/`zlib`), **Godot 4.4.1** (optional for static/Web/Unity checks, required for Godot `--tier full`/`visual`), and **Chrome/Edge/Chromium** (optional, required for live HTML5 Web CDP checks). Zero npm dependencies, zero API keys, zero logins.

```bash
# 0. Drop Wishsmith into ANY existing Godot 4, Unity, or HTML5 game repo in one command (.mcp.json + Cursor + CI)
node ./bin/wishsmith.mjs init-agent /path/to/your-game-repo

# 1. Verify CC0 GLB pantry, all 6 v2 recipes, and the 10-tool stdio MCP server
node ./bin/wishsmith.mjs pantry-check
node ./bin/wishsmith-mcp.mjs --self-test
npm run validate:templates

# 2. Compile ANY wishsmith.recipe/2 game into an instant zero-install offline HTML5 browser game (<50 ms)
node ./bin/wishsmith.mjs compile ./recipes/templates/showcase-games/lantern_keep_courtyard.recipe.json --target web --out ./build-web/lantern_keep_courtyard
node ./bin/wishsmith.mjs report ./build-web/lantern_keep_courtyard --engine web --tier visual --out ./build-web/lantern_keep_courtyard/report.html

# 3. One-command closed-loop self-healing on ANY Godot 4, HTML5/Web, or Unity project
node ./bin/wishsmith.mjs heal ./mistake-museum/broken-game-fixture --dry-run --report ./heal-preview.html

# 4. Run the full 176-check Multi-Engine Mistake Museum + regenerate offline CATALOG.html
node ./bin/wishsmith.mjs museum-test --godot /path/to/godot_4.4.1_console --visual
node ./bin/wishsmith.mjs museum-catalog

# 5. Benchmark any Ollama / OpenAI-compatible LLM (21-task 3-way ablation) or hunt 125 real OSS repos in parallel
node ./bin/wishsmith.mjs llm-bench --model qwen2.5-coder:32b --provider ollama --godot /path/to/godot_4.4.1_console
node ./bin/wishsmith.mjs hunt --limit 125 --concurrency 8 --godot /path/to/godot_4.4.1_console

# 6. Run reproducible WishBench-QA & the 16-gate standalone release audit
node ./bin/wishsmith.mjs wishbench --godot /path/to/godot_4.4.1_console --visual
node ./bin/wishsmith.mjs release-verify --godot /path/to/godot_4.4.1_console
```

See [docs/AGENT_ONBOARDING.md](./docs/AGENT_ONBOARDING.md) for external agent MCP configuration, error code glossary, HITL sandbox protocol, and bespoke creator art overrides ([assets/custom/README.md](./assets/custom/README.md)).

## Strategy, Research Papers, Audits & Benchmarks

| Document | Purpose |
|---|---|
| [Mistake Museum Encyclopedia (`CATALOG.md`)](./mistake-museum/CATALOG.md) | Live 176-check multi-engine bug catalog (open [`CATALOG.html`](./mistake-museum/CATALOG.html) offline for interactive search) |
| [Paper 07: 13-Model Frontier Ablation, `FIX-TSCN-02` & 154-Repo Audit](./docs/research/PAPER_07_FRONTIER_13_MODEL_FIX_TSCN_02_AND_154_REPO_AUDIT.md) | Live 13-model L4 GPU study (`56.0% → 78.0%`, `+22.0%`; `FIX-TSCN-02` breaks `0/14` Godot 4 `.tscn` wall → `32B` `100/100` Track B; `154`-repo calibration) |
| [Paper 06: 7-Model (`7B`–`32B`) 3-Way Ablation Study](./docs/research/PAPER_06_WISHBENCH_V2_SEVEN_MODEL_32B_ABLATION.md) | Initial 7-model 3-way ablation (`50.3%` Blind → `61.2%` `+Diag` → `71.4%` `+Heal`) |
| [External 64-Repo Multi-Engine OSS Audit](./docs/research/EXTERNAL_MULTIENGINE_64_REPO_AUDIT.md) | Parallel 8-worker calibration across 16 Godot 4 + 28 HTML5 + 20 Unity repos (`44.17s`, `0.0%` Unity/Godot 4.4 FP) |
| [Paper 05: Live Colab L4 Multi-LLM Evaluation (v1)](./docs/research/PAPER_05_COLAB_L4_MULTI_LLM_EMPIRICAL_EVALUATION.md) | Initial 4-model 18-task GPU study (`+18.1%` avg / `+29.2%` Godot 4 Doubt Kit lift) + 8 harvested LLM bugs |
| [External 32-Repo Multi-Engine OSS Audit](./docs/research/EXTERNAL_MULTIENGINE_32_REPO_AUDIT.md) | Parallel 6-worker audit across 10 Godot 4 + 14 HTML5 + 8 Unity repos (`26/32` Clean + `6` real bugs, `0` FP) |
| [Turnkey Google Colab QA & LLM Lab (`.ipynb` / `.py`)](./contrib/orchestrators/wishsmith_colab_lab.ipynb) | One-click continuous multi-engine QA, 32-repo parallel hunter & GPU Ollama WishBench runner in Colab |
| [External 10-Repo Godot Benchmark Audit (`Gate K2`)](./docs/research/EXTERNAL_BENCHMARK_AUDIT.md) | Live calibration across 10 real Godot 4 3D open-source projects (`303 -> 0` FP, `10/10` PASS) |
| [External 8-Repo HTML5 Web Benchmark Audit](./docs/research/EXTERNAL_WEB_BENCHMARK_AUDIT.md) | Live CDP calibration across 8 real open-source HTML5/Canvas games (`8/8` PASS, `0` false positives) |
| [Paper 01: GitHub Ecosystem & Gap Analysis](./docs/research/PAPER_01_GITHUB_ECOSYSTEM_AND_GAP_ANALYSIS.md) | 23-project / 5-paper taxonomy & Borrow/Build/Partner matrix |
| [Paper 02: Spatial Physics & Visual QA Architecture](./docs/research/PAPER_02_SPATIAL_PHYSICS_AND_VISUAL_QA_ARCHITECTURE.md) | Engineering RFCs (`RFC-01`..`RFC-06`): 5-ray grounding, bitmask/Jolt audit, real input bot, `$0` pixel sanity, 6-axis scoring |
| [Paper 03: Homeschool EdTech, COPPA & CC0 Assets](./docs/research/PAPER_03_HOMESCHOOL_EDTECH_COPPA_AND_CC0_ASSETS.md) | Market fit, zero-tracking single-threaded HTML5 Web export, Technique Kits, 25-model CC0 pantry |
| [Paper 04: Agent Distribution, MCP & WishBench-QA](./docs/research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md) | `stdio` `wishsmith-mcp` schemas, dual-suite Mistake Museum & honest WishBench-QA formulas |
| [WishBench-QA & Portals Harness](./wishbench/README.md) | Reproducible deterministic baseline manifest + static GitHub Pages leaderboard generator |
| [Legal Pre-Flight & Release Checklist (`Gate K4`)](./docs/LEGAL_AND_RELEASE_CHECKLIST.md) | Trademark clearance packet, COPPA-minimal verification & standalone split runbook |
| [Contributing](./CONTRIBUTING.md) · [Security](./SECURITY.md) · [Changelog](./CHANGELOG.md) | How to add Mistake Museum cases, submit WishBench runs & version history |
| [Pre-Phase-5 Carbon Review Scorecard](./docs/roadmap/CARBON_REVIEW_SCORECARD.md) | Adversarial hardening audit (`96.7/100 A+`) & squashed defects |
| [Adversarial Self-Grade & Iteration Log](./docs/roadmap/SELF_GRADE_AND_ITERATION_LOG.md) | 4-round transparent critique + Kill Criteria |
| [Master 90-Day Roadmap](./docs/roadmap/MASTER_ROADMAP_90_DAY.md) | Reconciled 6-phase plan, `$0` CI budget, 8-risk register, and owner decision queue |
