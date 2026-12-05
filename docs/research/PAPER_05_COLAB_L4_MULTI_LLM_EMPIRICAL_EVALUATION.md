# Paper 05: Live Multi-LLM Empirical Evaluation on Colab NVIDIA L4 GPU & Automated Hallucination Harvesting

> **Experiment Date:** `2026-12-05` · **Hardware:** `Colab NVIDIA L4, 23034 MiB VRAM` (zero external LLM API fees; 100% open-source Ollama weights) · **Total Colab Compute Used:** `2.23` compute units · **Pinned Commit:** `ff97a99` · **Reproducible Harness:** [`wishbench/run_llm_eval.mjs`](../../wishbench/run_llm_eval.mjs) + [`contrib/orchestrators/colab_wishbench_llm.py`](../../contrib/orchestrators/colab_wishbench_llm.py).

## 1. Experimental Protocol (Strict Blind A/B Comparison)

We evaluated **4 distinct flagship open-source LLM families** (`qwen2.5-coder:14b`, `qwen2.5-coder:7b`, `deepseek-coder-v2:16b`, `llama3.1:8b`) across **18 real multi-engine game tasks** (`6` Godot 4.4.1 static + real engine runtime, `8` HTML5/Canvas live headless Chrome CDP, `4` Unity static YAML/C#):
- **Track A (`15` Real Bug Repair Tasks):** Drawn directly from `mistake-museum/known-failures/`. `case.json` is strictly excluded from model context.
  - **Turn 1 (`Pass@1` — Blind Model Alone, NO Doubt Kit):** Model sees only the broken project files and a plain player bug report.
  - **Turn 2–3 (`Pass@3` — Same Model + Wishsmith Doubt Kit Loop):** If Turn 1 fails real engine verification, the model receives Wishsmith Doubt Kit's compact structured findings (`code`, `file:line`, `pixel_sanity`, `input_frame_diff`, `bot_playtest`) and retries.
- **Track B (`3` From-Scratch Playable Game Generation Tasks):** Single-file HTML5 Canvas arcade dodger, platform jumper, and kid-safe cozy meadow collector verified live in Google Chrome CDP (real DOM layout, pixel sanity, and live keyboard/click frame diff).

---

## 2. Live GPU-Verified Leaderboard Results

| Model (`ollama/*`) | Pass@1 (Alone) | Pass@3 (+Doubt Kit) | Overall Lift | Godot 4 P@1 → P@3 | Web P@1 → P@3 | Unity P@1 → P@3 | Track A (QA) | Track B (Creation) | Speed | Evidence |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| **`qwen2.5-coder:14b`** | `61.1%` | **`77.8%`** | **`+16.7%`** | `66.7% → 83.3%` | `50.0% → 75.0%` | `75.0% → 75.0%` | **`72.33/100`** | **`75.00/100`** | `25.0 tok/s` | [manifest](../../wishbench/results/qwen2.5-coder_14b.manifest.json) · [mistakes](../../wishbench/results/qwen2.5-coder_14b.mistakes.json) |
| **`qwen2.5-coder:7b`** | `61.1%` | **`66.7%`** | **`+5.6%`** | `50.0% → 66.7%` | `62.5% → 62.5%` | `75.0% → 75.0%` | **`69.00/100`** | **`66.67/100`** | `38.2 tok/s` | [manifest](../../wishbench/results/qwen2.5-coder_7b.manifest.json) · [mistakes](../../wishbench/results/qwen2.5-coder_7b.mistakes.json) |
| **`deepseek-coder-v2:16b`** | `50.0%` | **`66.7%`** | **`+16.7%`** | `33.3% → 66.7%` | `50.0% → 62.5%` | `75.0% → 75.0%` | **`60.34/100`** | **`66.67/100`** | `52.9 tok/s` | [manifest](../../wishbench/results/deepseek-coder-v2_16b.manifest.json) · [mistakes](../../wishbench/results/deepseek-coder-v2_16b.mistakes.json) |
| **`llama3.1:8b`** | `33.3%` | **`66.7%`** | **`+33.3%`** | `33.3% → 83.3%` | `25.0% → 50.0%` | `50.0% → 75.0%` | **`60.00/100`** | **`33.33/100`** | `42.2 tok/s` | [manifest](../../wishbench/results/llama3.1_8b.manifest.json) · [mistakes](../../wishbench/results/llama3.1_8b.mistakes.json) |
| **4-Model Mean** | **`51.4%`** | **`69.4%`** | **`+18.1%`** | **`45.8% → 75.0%` (`+29.2%`)** | **`46.9% → 62.5%` (`+15.6%`)** | **`68.8% → 75.0%` (`+6.3%`)** | **`65.4/100`** | **`60.4/100`** | `39.6 tok/s` | — |

### Headline Findings
1. **Wishsmith Doubt Kit lifts every single model tested (`+5.6%` to `+33.3%`, mean `+18.1%`), with the largest gains on Godot 4 (`45.8% → 75.0%`, `+29.2%` average lift).**
2. **A general 8B model with Doubt Kit matches or beats unassisted 14B/16B coding models on Godot 4:** `llama3.1:8b` alone passed only `33.3%` of Godot 4 tasks, but with Doubt Kit's structured grounding, mask, and parse diagnostics it jumped to **`83.3%`** (`+50.0%` absolute gain!), tying `qwen2.5-coder:14b`.
3. **Every model fails `MM-UNI-005` (`0/4`) when authoring raw Unity YAML from scratch:** All 4 models hallucinated wrong Unity YAML classIDs (`!u!15`, `!u!81`) or truncated mid-file emitting 100+ redundant properties.

---

## 3. Eight Real-World LLM Hallucinations Harvested Into the Mistake Museum

Every failed turn across all 4 GPU models was logged verbatim (`wishbench/results/*.mistakes.json`) and audited. Eight recurring, cross-model LLM game-coding failure modes were converted directly into **permanent Mistake Museum traps + instant static detectors + deterministic auto-fixers**:

| New Museum ID | Discovered On (Live GPU) | Real LLM Hallucination | Wishsmith Upgrade Added |
|---|---|---|---|
| `MM-058_hallucinated_tscn_format_4` | `qwen2.5-coder:7b` | Upgraded `[gd_scene format=3]` to nonexistent **`format=4`** | Static `FC-PROJ-01` detector + `scene_fixer.mjs` auto-repair (`format=4 -> 3`) |
| `MM-059_characterbody_redefines_velocity` | `qwen2.5-coder:14b`, `deepseek-coder-v2:16b` | Redeclared **`var velocity = Vector3.ZERO`** inside `extends CharacterBody3D` (Godot 4 parse error) | Static `FC-GD-01` detector + `gdscript_fixer.mjs` auto-removal |
| `MM-060_removed_move_and_slide_with_snap` | `qwen2.5-coder:14b` | Called removed Godot 3 **`move_and_slide_with_snap()`** | Static `FC-GD-01` detector + `gdscript_fixer.mjs` auto-upgrade |
| `MM-061_single_arg_move_and_slide` | `qwen2.5-coder:14b` | Called 1-arg **`move_and_slide(player_velocity)`** (bypassed 2-arg comma check) | Static `FC-GD-01` 1+ arg detector + `gdscript_fixer.mjs` auto-upgrade |
| `MM-062_godot3_button_left_constant` | `llama3.1:8b` | Used removed Godot 3 **`BUTTON_LEFT`** instead of `MOUSE_BUTTON_LEFT` | Static `FC-GD-01` detector + `gdscript_fixer.mjs` auto-upgrade |
| `MM-UNI-013_hallucinated_camera_class_id` | `qwen2.5-coder:7b`, `qwen2.5-coder:14b` | Emitted Unity `Camera:` under wrong classID **`!u!15`** / **`!u!81`** and omitted `m_GameObject` | Explicit classID & `m_GameObject` validation in `unity_static_adapter.mjs` |
| `MM-WEB-022_missing_image_onload_deadlock` | `qwen2.5-coder:7b` | Hallucinated `bg.src = 'meadow-background.png'` + gated `requestAnimationFrame` on `img.onload` (404 render deadlock) | Live Chrome CDP `FC-RES-01` + `FC-VIS-FLAT` + `FC-RT-STUCK` trap |
| `MM-WEB-023_canvas_requestanimationframe_hallucination` | `llama3.1:8b` | Called **`canvas.requestAnimationFrame(loop)`** instead of `window.requestAnimationFrame(loop)` | Static `FC-WEB-SYNTAX` detector + `web_fixer.mjs` `FIX-WEB-RAF-01` auto-repair |

---

## 4. Reproducing This Benchmark (Local GPU or Google Colab L4)

```bash
# Local Ollama GPU:
ollama pull qwen2.5-coder:7b
node ./bin/wishsmith.mjs llm-bench --model qwen2.5-coder:7b --provider ollama --godot "$GODOT"

# Google Colab L4 GPU via google-colab-cli:
colab --auth=oauth2 new -s wishsmith-l4 --gpu L4
colab --auth=oauth2 exec -s wishsmith-l4 --timeout 0 -f ./contrib/orchestrators/colab_wishbench_llm.py
```
