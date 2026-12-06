# Paper 08 — Wishsmith-GameCoder RLVR (`7B` & `14B`), 19-Model (`3B`–`32B`) Scaling Curve, `FIX-TSCN-03` / `FIX-GLB-01`, `WishBench-QA v3-heldout`, and 300-Repo Multi-Engine Calibration

**Date:** December 2026 · **Release:** `WishsmithAI/wishsmith-doubt-kit v0.8.0` & `WishsmithAI/wishsmith-gamecoder v0.2.0`  
**Hardware:** Google Colab NVIDIA L4 (`24 GB` VRAM, `OLLAMA_NUM_PARALLEL=1`, FlashAttn + `q8_0` KV) & Colab High-RAM CPU  
**Verifiers:** Live Godot `4.4.1-stable` + Headless Google Chrome CDP + Offline Unity YAML/C# + Binary glTF 2.0 Inspector  

---

## Abstract

We expand the **WishBench-QA** empirical study from `13` to **`19` live GPU-verified open-weights models (`3B`–`32B`)** across **7 model families** (`399` live model-task runs), introduce **`Wishsmith-GameCoder`** (`7B` and `14B` open-weights game-coding & live co-player models trained end-to-end with verifier-guided **SFT → Hard-Negative DPO** under strict zero-leakage), add **`WishBench-QA v3-heldout`** (`12` brand-new unseen from-scratch creation tasks), ship **`FIX-TSCN-03`**, **`FIX-CAM-01`**, and **`FIX-GLB-01`** (Godot `4.4.1` `EXT_texture_webp` binary GLB auto-repair, growing the Mistake Museum to **`188` live checks**), and double real-world OSS calibration to **`300` public MIT/CC0/Apache-2.0 repositories** (`212` curated genuine game seeds).

Key findings:
1. **19-Model Scaling Law (`3B` → `32B`, `399` live runs):** Mean reliability climbs from **`56.1%` Blind (`P@1`) → `67.9%` `+Diagnostics` (`+11.8%`) → `78.2%` `+wishsmith heal` (`+22.1%` total lift; `+10.3%` strictly from deterministic healing; `88` total recoveries including `32` zero-token rescues)**. Godot 4 pass rates more than double (**`34.9% → 71.7%`**, `2.05×`), while Unity reaches **`98.9%`** (`18/19` models at `100%`).
2. **Tiny `3B` Edge Models + `wishsmith heal` Beat `32B` Blind:** `qwen2.5-coder:3b` (`96.3 tok/s`) surges **`52.4% → 76.2%`** (`12.5% → 75.0%` on Godot 4, `6×` multiplier), surpassing `qwen2.5-coder:32b` Blind (`71.4%`) at 10× fewer parameters. `llama3.2:3b` (`90.2 tok/s`) leaps **`28.6% → 61.9%` (`+33.3%`, `2.17×`)**, including `0.0% → 100.0%` on Unity via 5 zero-token heals.
3. **RLVR Breakthrough (`Wishsmith-GameCoder`):**
   - **`wishsmith-gamecoder:14b` (`v0.1`)** claims **#1 overall on the 19-model leaderboard**: **`71.4%` Blind → `90.5%` `+Diag` (#1 on the leaderboard, beating `32B` `81.0%` by `+9.5%` and base `14B` `71.4%` by `+19.1%`) → `90.5%` `+Heal`**, becoming the **first open-weights model to achieve `8/8` (`100.0%`) on live Godot 4.4.1** and **`100.0/100` Track B Creation (`6/6` from-scratch games)**.
   - **`wishsmith-gamecoder:7b-v0.2`** raises Blind `Pass@1` monotonically **`47.6% → 61.9% → 66.7%` (`+19.1%`, matching `14B`!)**, lifts Track B Creation **`50.0 → 83.3/100` (`+33.3` pts, `3/3` Web Creation)**, and reaches **`66.7%`** on unseen `v3-heldout` (beating both base `7B` and base `14B` at `58.3%`).
   - On brand-new unseen **`WishBench-QA v3-heldout`**, **`14B`** scales monotonically **`58.3%` (base, `0/4` Godot 4) → `66.7%` (`v0.1`, `2/4` Godot 4) → `75.0%` (`v0.2`, `3/4 = 75%` unseen Godot 4, `2.25×` faster wall-clock)**.
   - On **Strict Zero-Fallback Passport** (`fallbackDisabled: true`, 30 spatial/safety/tactical tasks), `7B-v0.1` reaches **`29/30` (`96.7%`, `+6.7%` over base `7B`)** and `14B-v0.2` reaches **`28/30` (`93.3%`, `14/14` spatial skills, `100%` valid JSON, `1.39×` faster)**.
4. **300-Repo Real-World OSS Calibration:** Scanning `300` public repos (`100` Godot 4, `100` HTML5/WebGL, `100` Unity) in `337.01s` with `0` runner errors eliminated 3 real-world false-positive classes (`@tool` `addons/` `OS.execute`, passive `Area3D` `monitoring=false`, optional PWA `/manifest.json` & `/favicon.ico`) and curated `212` genuine game seeds (`80` Godot 4, `66` Web, `66` Unity).

---

## 1. 19-Model Live GPU Scaling Table (`WishBench-QA v2`, 21 Tasks)

| Rank | Model (`ollama/*`) | Blind (`P@1`) | `+Diag` (`P@2`) | `+Heal` (`P@3`) | Total Lift | Godot 4 (`P@1→P@3`) | Unity (`P@1→P@3`) | Track A | Track B |
|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | **`wishsmith-gamecoder:14b`** *(RLVR)* | `71.4%` | **`90.5%`** | **`90.5%`** | `+19.1%` | **`50.0% → 100.0%`** | `100.0% → 100.0%` | `86.00` | **`100.00`** |
| 2 | `qwen2.5-coder:32b` | `71.4%` | `81.0%` | `90.5%` | `+19.1%` | `50.0% → 87.5%` | `100.0% → 100.0%` | `85.33` | `100.00` |
| 3 | `gemma3:27b-it-qat` | `71.4%` | `76.2%` | `90.5%` | `+19.1%` | `50.0% → 87.5%` | `100.0% → 100.0%` | `87.66` | `83.33` |
| 4 | `qwen2.5-coder:14b` | `66.7%` | `71.4%` | `90.5%` | `+23.8%` | `50.0% → 87.5%` | `80.0% → 100.0%` | `89.33` | `70.84` |
| 5 | `qwen3:14b` | `66.7%` | `85.7%` | `85.7%` | `+19.0%` | `37.5% → 62.5%` | `80.0% → 100.0%` | `81.67` | `66.67` |
| 6 | `deepseek-r1:14b` | `52.4%` | `66.7%` | `85.7%` | `+33.3%` | `25.0% → 75.0%` | `80.0% → 100.0%` | `82.33` | `66.67` |
| 7 | `mistral-small3.1:24b` *(new)* | `52.4%` | `66.7%` | `85.7%` | **`+33.3%`** | `37.5% → 75.0%` | `40.0% → 100.0%` | `79.66` | `66.67` |
| 8 | `gemma3:12b` *(new)* | `66.7%` | `81.0%` | `81.0%` | `+14.3%` | `37.5% → 62.5%` | `100.0% → 100.0%` | `84.33` | `50.00` |
| 9 | `qwen3-coder:30b` *(MoE)* | `71.4%` | `76.2%` | `81.0%` | `+9.5%` | `50.0% → 75.0%` | `100.0% → 100.0%` | `85.33` | `66.67` |
| 10 | `devstral:24b` *(+`FIX-TSCN-03`)* | `61.9%` | `76.2%` | `81.0%` | `+19.1%` | `37.5% → 75.0%` | `80.0% → 100.0%` | `85.00` | `54.17` |
| 11 | **`wishsmith-gamecoder:7b-v02`** *(RLVR)* | **`66.7%`** | `71.4%` | `76.2%` | `+9.5%` | `50.0% → 62.5%` | `100.0% → 100.0%` | `76.67` | **`83.33`** |
| 12 | `qwen2.5-coder:3b` *(new, `96.3 tok/s`)* | `52.4%` | `66.7%` | `76.2%` | `+23.8%` | `12.5% → 75.0%` | `100.0% → 100.0%` | `78.00` | `50.00` |
| 13 | `phi4:14b` | `47.6%` | `66.7%` | `76.2%` | `+28.6%` | `25.0% → 75.0%` | `80.0% → 100.0%` | `73.00` | `66.67` |
| 14 | `codestral:22b` | `47.6%` | `57.1%` | `71.4%` | `+23.8%` | `25.0% → 62.5%` | `60.0% → 80.0%` | `73.00` | `50.00` |
| 15 | `qwen2.5-coder:7b` | `47.6%` | `61.9%` | `66.7%` | `+19.0%` | `37.5% → 62.5%` | `80.0% → 100.0%` | `63.83` | `50.00` |
| 16 | `gemma2:9b` | `42.9%` | `52.4%` | `66.7%` | `+23.8%` | `12.5% → 62.5%` | `80.0% → 100.0%` | `72.00` | `50.00` |
| 17 | `deepseek-coder-v2:16b` | `42.9%` | `52.4%` | `66.7%` | `+23.8%` | `25.0% → 62.5%` | `80.0% → 100.0%` | `68.67` | `50.00` |
| 18 | `llama3.1:8b` | `38.1%` | `52.4%` | `61.9%` | `+23.8%` | `25.0% → 62.5%` | `80.0% → 100.0%` | `70.33` | `25.00` |
| 19 | `llama3.2:3b` *(new, `90.2 tok/s`)* | `28.6%` | `38.1%` | `61.9%` | **`+33.3%`** | `25.0% → 50.0%` | **`0.0% → 100.0%`** | `55.67` | `50.00` |
| — | **19-Model Mean (`399` Runs)** | **`56.1%`** | **`67.9%`** | **`78.2%`** | **`+22.1%`** | **`34.9% → 71.7%`** | **`80.0% → 98.9%`** | **`77.78`** | **`63.16`** |

---

## 2. Deterministic Healer Upgrades (`FIX-TSCN-03`, `FIX-CAM-01`, `FC-GLB-WEBP-01` + `FIX-GLB-01`)

Harvesting frontier mistakes from Paper 07 and cross-session 3D asset pipelines yielded three deterministic healer milestones (verified live in the `188/188` Mistake Museum):
- **`FIX-TSCN-03` (`MM-075`–`MM-077`, live Godot 4.4.1 proofs):** Converts TOML bare `[node]` blocks with `id → name` parent mapping (`devstral:24b`, lifting its Godot 4 score `+12.5%`: `62.5% → 75.0%`), hoists `[general] config_version=5`, repairs class-as-header `[Camera3D name=...]` + strips `children=[]`, drops Node-class `[sub_resource]` blocks & converts Mesh-as-Shape3D refs, prepends missing `[gd_scene format=3]` headers, and repairs `[node_name=...]` + bare tuple `position=(x,y,z) → Vector3(x,y,z)`.
- **`FIX-CAM-01` (`MM-078`, live Godot 4.4.1 proof):** Auto-injects a grounded `Camera3D` into 3D Godot main scenes missing a camera.
- **`FC-GLB-WEBP-01` + `FIX-GLB-01` (`MM-079`, binary glTF 2.0 proof):** Discovered via cross-session 3D asset forging (`wishsmith-pantry v1.4.1`), Blender 4.2+/5.2+ exports `EXT_texture_webp` GLBs omitting top-level `textures[].source` (or leaving orphan `textures[]` without `images[]`), triggering Godot 4.4.1 `GLTFDocument` `ERR_PARSE_ERROR`. `pantry_check.mjs` and `asset_hygiene.mjs` now detect `FC-GLB-WEBP-01`, and `glb_fixer.mjs` deterministically repairs binary GLB JSON chunks in-place while preserving 4-byte glTF chunk alignment (`100/100` forged MIT PBR GLBs repaired cleanly).

---

## 3. Verifier-Guided RLVR Ablation (`Wishsmith-GameCoder` `v0.1` vs `v0.2`)

Full manifests and trainable LoRA adapters (`1.50 GB` across 4 checkpoints) are published at [`WishsmithAI/wishsmith-gamecoder v0.2.0`](https://github.com/WishsmithAI/wishsmith-gamecoder/releases/tag/v0.2.0). Comparing `v0.1` (`677` SFT / `169` DPO) against `v0.2` (`1,088` SFT / `352` DPO with exact token-count filtering + 24 Chrome-CDP-verified canonical HTML5 games + Godot Fault 6/7/8 DPO) exposed three reproducible RLVR engineering lessons:
1. **Zero mid-file truncation rescues Web Creation:** In `v0.1`, character-heuristic length checks clipped long multi-file HTML5 games mid-`<script>`, inducing `ReferenceError` hallucinations (`scoreBox`, `w2`). Switching to exact token-count filtering + compact Chrome-CDP-verified web games in `v0.2` propelled `7B` Web creation to `3/3` (`100%`) and `7B` unseen `v3-heldout` Web to `4/4` (`100%`).
2. **Context ceiling trade-off on 14B:** Filtering `14B-v0.2` at `max_seq_len=2304` dropped ~53% of long multi-file repair pairs (yielding `81.0%` vs `14B-v0.1`'s `90.5%` on `v2`), even as `14B-v0.2` surged to **`75.0%` (`3/4` unseen Godot 4)** on `v3-heldout` and **`28/30` (`93.3%`, `14/14` spatial skills)** on Strict Zero-Fallback Passport.
3. **Module filename diversity prevents repair-target overfitting:** Using a single script filename (`game.js`) across dual-file canonical web examples caused `v0.2` checkpoints to emit fixes to `game.js` on fixtures whose script was `broken.js` or `crash.js`; diversifying across 12 module names in `colab_gamecoder_pipeline.py` solves this cleanly for `v0.3`.

---

## 4. 300-Repo Real-World OSS Multi-Engine Calibration

See [`EXTERNAL_MULTIENGINE_300_REPO_AUDIT.md`](./EXTERNAL_MULTIENGINE_300_REPO_AUDIT.md) for the complete 300-repo audit (`100` Godot 4, `100` HTML5/WebGL, `100` Unity; `337.01s` on Colab CPU High-RAM, `0` runner errors, `96` Clean PASS, `212` curated genuine game seeds in `contrib/orchestrators/hunt-seeds.json`, and 2 new zero-FP Museum guards `MM-GOOD-15` & `MM-GOOD-WEB-08`).
