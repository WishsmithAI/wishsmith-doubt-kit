# Paper 09: Unified 3D Wishsmith Studio, Zero-Dep VLM Visual Playtest Judge, `WishBench-3D v4`, Forge v2 (Rigged Animated GLBs) & Safe Co-Player Bridge (`v0.9.0`)

**Date:** December 6, 2026  
**Release:** `WishsmithAI/wishsmith-doubt-kit v0.9.0`  
**Verification:** Local Godot `4.4.1-stable` + Headless Chrome CDP + `190/190` Mistake Museum + `12`-Tool stdio MCP + `18/18` Standalone Release Gates

---

## 1. Motivation — From Developer QA Suite to a 60-Second End-User Experience

In `v0.8.0` ([Paper 08](./PAPER_08_WISHSMITH_GAMECODER_RLVR_FIX_TSCN_03_AND_300_REPO_CALIBRATION.md)), we proved that combining deterministic engine verifiers (`wishsmith heal`) with RLVR fine-tuning (`wishsmith-gamecoder:14b`) pushes multi-engine coding reliability to **`90.5%`** overall and **`100.0%` (`8/8`) on live Godot 4.4.1**. However, four real-world gaps remained:

1. **Fragmented UX:** Creators had to combine 5 separate CLIs instead of experiencing *"type a wish → play 3D → co-build with an AI friend"* in 60 seconds.
2. **Heuristic-Only Visual Checks:** Frame-diff and black-frame checks catch broken renders, but cannot grade 3D composition, lighting, silhouette fidelity, or HUD readability.
3. **Benchmark Saturation:** `WishBench-QA v2` (`21` tasks) hit `90.5%` on `14B` models, creating a need for a harder, multi-genre 3D benchmark (`WishBench-3D v4`).
4. **Safe Live AI World Editing:** Letting an AI enter a player's world and build structures requires mandatory pre-edit backups, atomic rollback, and hard spatial guardrails (`R1` plot bounds, `R7` player personal space, `R8` spawn-pad safety).

`v0.9.0` closes all four gaps with zero runtime npm dependencies.

---

## 2. Unified 3D Wishsmith Studio (`wishsmith studio` + GitHub Pages)

Implemented in [`studio/index.html`](../../studio/index.html) and [`studio/server.mjs`](../../studio/server.mjs) and deployed live at https://wishsmithai.github.io/wishsmith-doubt-kit/studio/index.html:

- **True 8-Vertex 3D Isometric Voxel & Prop Renderer:** Smooth 90° camera orbit (`Q/E`), day/sunset/starry-night lighting, low-profile road/boost/sand tiles, animated spinning windmills, hopping animals (koala, cow, rain frog), and real-time particle feedback.
- **6 Instant Playable 3D Worlds + Free-Text Wish Bar:** Cozy Mansion Builder, 3D Mini-Golf Castle, Mario-Style Sky Platformer, Kart Race vs Live AI Rival, Living Animal Sanctuary, and Party Prize Arena.
- **Live AI Co-Player (`Wishsmith Passport`) + Automatic World Backups:**
  - Automatically captures a timestamped snapshot BEFORE every AI edit (`#2 Pre-AI: build me a mansion`).
  - Connects live to local `Ollama` (`wishsmith-gamecoder:14b` / `:3b`) via `/api/coplay` when served by `wishsmith studio`, or falls back seamlessly to a deterministic zero-latency spatial planner offline/on GitHub Pages (with zero 404 console errors via `window.__WISHSMITH_STUDIO_API__`).
  - **One-Click Standalone Export:** Exports the user's customized world (blocks, lighting, props) as a single zero-install offline `.html` file.

### Real Chrome CDP End-to-End Playthrough Proof (`4/4 PASS`)

| Journey | Verified Live State | Visual Judge Score | Proof |
|---|---|---:|---|
| 1. Click *"Build mansion 6 east"* | Auto-saved Backup `#2`; AI placed 77 grounded blocks live (`25 → 102` blocks) | **`100/100`** | ![Wishsmith Studio AI Mansion Co-Build](../images/studio_ai_mansion_coplay.png) |
| 2. Click *Restore* on Backup `#2` | Instant rollback `102 → 25` blocks (`0` corruption) | — | Verified via Chrome CDP DOM check |
| 3. Switch to *3D Mini-Golf Castle* + Putt | Fairway, spinning windmill, sand trap, putt physics active | **`100/100`** | Chrome CDP verified |
| 4. Switch to *Kart Race vs AI Rival* | Sunset oval track, neon boost pads, live Cyan AI Rival Kart racing laps | **`99/100`** | ![Wishsmith Studio Kart Race vs AI Rival](../images/studio_kart_race_ai_rival.png) |

---

## 3. Zero-Dependency VLM Visual Playtest Judge (`wishsmith judge`)

Implemented in [`doubt-kit/visual-judge/vlm_judge.mjs`](../../doubt-kit/visual-judge/vlm_judge.mjs) and exposed as MCP Tool #11 (`judge_visual_playtest`):

- **Pure-Node PNG Telemetry (`0` npm dependencies):** Built-in zlib PNG decoder + scanline unfiltering computing `unique_color_buckets`, `luminance_mean/std`, `saturation_mean`, `edge_density`, `hud_band_contrast_std`, and `center_subject_ratio`.
- **Pluggable VLM Playtest & 4-Angle Asset Critic:** Supports any Ollama or OpenAI-compatible vision model (`qwen2.5vl:7b`, `gemma3:12b`) returning structured 5-axis gameplay scores (`visual_clarity`, `lighting_and_contrast`, `hud_readability`, `spatial_composition`, `playability_polish`) or 4-angle 3D asset turntable grading (`pass >= 7.0/10` + `retry_prompt`).
- **Self-Test Verified:** `VLM_JUDGE_SELFTEST ok good_score=94 bad_score=6`.

---

## 4. Safe Live Co-Player World-Building Bridge (`contrib/coplay-bridge/coplay_bridge.mjs`)

Implemented in [`contrib/coplay-bridge/coplay_bridge.mjs`](../../contrib/coplay-bridge/coplay_bridge.mjs) and exposed as MCP Tool #12 (`validate_coplay_actions`):

- **SHA-256 Verified Disk Backups & Atomic Rollback:** `createWorldBackup()` hashes every file into `.wishsmith-backups/<timestamp>_<label>/backup.json`; `restoreWorldBackup()` verifies exact SHA-256 parity post-restore.
- **Live Godot 4.4.1 Verification:** `exportBlueprintToGodot4()` emits sunlit `WorldEnvironment` + `ProceduralSkyMaterial` + solid `StaticBody3D` voxels grounded flush at `y >= 0.0` + playable `CharacterBody3D`.
- **Live Proof (`COPLAY_BRIDGE_SELFTEST ok`):** `81`-block 3D stone-and-timber mansion verified on real local **Godot 4.4.1** (`GODOT_MANSION_VISUAL ok=true findings=0`, `VISUAL_JUDGE PASS score=91/100`, `sha256_rollback=true`):

![Godot 4.4.1 AI-Built 81-Block Mansion 4-Angle Visual Proof](../images/godot4_ai_built_mansion.png)

---

## 5. `WishBench-3D v4` (`24` New Unseen Tasks → `57` Total Held-Out Tasks) & Pipeline Upgrades

- **[`wishbench/v4_tasks.mjs`](../../wishbench/v4_tasks.mjs) (`--suite v4`):** `24` brand-new unseen multi-genre tasks (`8` Godot 4, `8` HTML5/3D Web, `8` Unity) spanning Mini-Golf, Sky Platformer, Kart Racer, Voxel Mansion Builder, Cozy Animal Sanctuary, Party Arena, Animated GLB `AnimationPlayer` Loader, and Pressure-Switch Puzzle. All `24` IDs are strictly added to `HELD_OUT_EVAL_IDS` (`57` total blocked IDs) in [`colab_gamecoder_pipeline.py`](../../contrib/orchestrators/colab_gamecoder_pipeline.py).
- **On-Policy Live-Engine RLVR (`--stage online-rlvr`):** Added iterative on-policy DPO rollout harvesting directly against live Godot 4.4.1 + Chrome CDP + Unity verifiers to [`colab_gamecoder_pipeline.py`](../../contrib/orchestrators/colab_gamecoder_pipeline.py).
- **Forge v2 — Living Rigged & Animated 3D Assets + VLM Gate ([`colab_3d_forge_v2.py`](../../contrib/orchestrators/colab_3d_forge_v2.py)):** Upgrades static meshes with Blender 4.2 smooth-skin armatures, baked named glTF NLA animations (`idle`, `walk`, `run`/`wave`, `jump`, `activate`), headless Cycles 4-angle turntable renders, live `Qwen2.5-VL-7B` quality gating with auto-regeneration, and real Godot 4.4.1 `GLTFDocument` + `AnimationPlayer` verification.
- **190-Check Mistake Museum (`MM-080`, `MM-081`):** Added live Godot 4.4.1 unguarded `$AnimationPlayer.play()` crash (`MM-080`) and live Chrome CDP static-hosting `/api/*` 404 fetch trap (`MM-081`, harvested directly from our own Studio development!).
- **Turnkey Google Cloud Run Kit ([`contrib/gcp-cloud-run/`](../../contrib/gcp-cloud-run/README.md)):** One-command deployment of Wishsmith Studio + DoubtKitGuard API on GCP Cloud Run.
