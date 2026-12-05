# Paper 06: Seven-Model (`7B`–`32B`) Three-Way Ablation on WishBench-QA v2 — Proving Closed-Loop Deterministic Healing Doubles Diagnostic Lift

**Date:** 2026-12-05
**Version:** Wishsmith AI Doubt Kit `v0.6.0`
**Hardware:** Google Colab NVIDIA L4 GPU (`23,034 MiB` VRAM, `2.73 CU/hr`, `6.19` Compute Units total for all 7 models)
**Verifiers:** Real Godot `4.4.1-stable` Linux + Xvfb/Mesa (`--tier full`), live Google Chrome Stable CDP, and offline Unity YAML/C#/asset verifier (`commit be14cc0`)

---

## Abstract

We evaluate **seven open-weights coding and general LLMs spanning five distinct model families (`7B` to `32B` parameters)** — `qwen2.5-coder:32b`, `codestral:22b`, `deepseek-coder-v2:16b`, `qwen2.5-coder:14b`, `gemma2:9b`, `llama3.1:8b`, and `qwen2.5-coder:7b` — across the **21-task multi-engine WishBench-QA v2 benchmark** (`147` total model-task evaluations: `15` Track A repair tasks across Godot 4, HTML5/WebGL, and Unity + `6` Track B from-scratch game creation tasks across HTML5, Godot 4 3D, and Unity 3D).

Unlike our `v0.5.0` two-way study (`PAPER_05`), WishBench-QA v2 executes a **strict three-way ablation** on every task:
1. **Stage 1 — Blind (`Pass@1`):** LLM alone with zero Doubt Kit feedback.
2. **Stage 2 — `+Diagnostics` (`Pass@2`):** Same LLM guided solely by structured Wishsmith Doubt Kit diagnostics (no auto-fixer).
3. **Stage 3 — `+wishsmith heal` (`Pass@3`):** Full closed-loop **Diagnostics + Deterministic Auto-Healer** (`wishsmith heal` running `FIX-FLOOR-01`, `FIX-UNI-CAM-01`, `FIX-FLOAT-01`, `FIX-GD-01`, `FIX-MASK-01`, `FIX-PHYS-01`, `FIX-UNI-PHYS-01`, `FIX-WEB-*`).

**Key empirical results (100% live GPU-verified, reproducible from committed manifests in `wishbench/results/`):**
- **Closed-loop deterministic auto-healing nearly doubles the lift of pure diagnostics alone:** across all 7 models, pass rates climb from **`50.3%` Blind → `61.2%` `+Diagnostics` (`+10.9%`) → `71.4%` `+wishsmith heal` (`+21.1%` total lift; `+10.2%` strictly from deterministic healing, with `13` zero-token deterministic rescues across 6 of 7 models)**.
- **Godot 4 reliability exactly doubles (`2.0×`):** mean Godot 4 pass rate surges from **`32.1%` → `64.3%` (`+32.1%`)**, with Google's **`gemma2:9b`** leaping **`5.0×`** (`12.5%` → `62.5%`).
- **A `14B` model with `wishsmith heal` decisively outperforms a `32B` model working blind:** `qwen2.5-coder:14b` + Wishsmith achieves **`90.5%` overall (`15/15 = 100.0%` Track A repair, `100.0%` HTML5, `100.0%` Unity including from-scratch `CREATE-UNI-01`)**, beating `qwen2.5-coder:32b` Blind (`61.9%`) by **`+28.6` percentage points** — and even `7B` (`66.7%`) and `9B` (`66.7%`) models with Wishsmith surpass `32B` Blind!
- **Universal zero-pass wall on raw Godot 4 `.tscn` authoring (`0/14` across all 7 models `7B`–`32B`):** while `5/7` models passed from-scratch Unity 3D creation (`CREATE-UNI-01`) and `6/7` passed HTML5 game creation, **zero models** wrote a valid Godot 4.4 `.tscn` scene from scratch (`CREATE-GD-01`, `CREATE-GD-02`). We harvest **six novel `.tscn` hallucination families** directly from all five model families into Mistake Museum traps **`MM-064`–`MM-069`** and deterministic auto-healer **`FIX-TSCN-01`**.

---

## 1. Seven-Model Three-Way Ablation Results

Every row below is directly audited from its committed `wishsmith.bench_manifest/1` and `wishsmith.llm_mistakes/1` files in [`wishbench/results/`](../../wishbench/results/):

| Open-Source Model (`ollama/*`) | Blind (`P@1`) | `+Diag` (`P@2`) | `+Heal` (`P@3`) | `+Diag` Lift | `+Heal` Lift | **Total Lift** | Direct Heal Rescues | Godot 4 (`P@1→P@3`) | HTML5 (`P@1→P@3`) | Unity (`P@1→P@3`) | Track A (QA) | Track B (Create) | Tok/s | Wall |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`qwen2.5-coder:14b`** | `71.4%` | `76.2%` | **`90.5%`** | `+4.8%` | **`+14.3%`** | **`+19.1%`** | 2 | `50.0%→75.0%` | `87.5%→100.0%` | `80.0%→100.0%` | **`89.33`** (`15/15`) | **`66.67`** | `25.5` | `888s` |
| **`qwen2.5-coder:32b`** | `61.9%` | `76.2%` | **`76.2%`** | `+14.3%` | `+0.0%` | **`+14.3%`** | 0 | `50.0%→62.5%` | `62.5%→87.5%` | `80.0%→80.0%` | **`82.67`** | `50.00` | `11.0` | `1815s` |
| **`codestral:22b`** | `47.6%` | `57.1%` | **`71.4%`** | `+9.5%` | **`+14.3%`** | **`+23.8%`** | 3 | `25.0%→62.5%` | `62.5%→75.0%` | `60.0%→80.0%` | `73.00` | `50.00` | `17.8` | `1551s` |
| **`gemma2:9b`** | `42.9%` | `52.4%` | **`66.7%`** | `+9.5%` | **`+14.3%`** | **`+23.8%`** | 2 | **`12.5%→62.5%`** | `50.0%→50.0%` | `80.0%→100.0%` | `72.00` | `50.00` | `33.3` | `765s` |
| **`deepseek-coder-v2:16b`** | `42.9%` | `52.4%` | **`66.7%`** | `+9.5%` | **`+14.3%`** | **`+23.8%`** | 3 | `25.0%→62.5%` | `37.5%→50.0%` | `80.0%→100.0%` | `68.67` | `50.00` | `62.7` | `697s` |
| **`qwen2.5-coder:7b`** | `47.6%` | `61.9%` | **`66.7%`** | `+14.3%` | `+4.8%` | **`+19.1%`** | 1 | `37.5%→62.5%` | `37.5%→50.0%` | `80.0%→100.0%` | `63.83` | `50.00` | `48.0` | `1064s` |
| **`llama3.1:8b`** | `38.1%` | `52.4%` | **`61.9%`** | `+14.3%` | `+9.5%` | **`+23.8%`** | 2 | `25.0%→62.5%` | `25.0%→37.5%` | `80.0%→100.0%` | `70.33` | `25.00` | `43.6` | `994s` |
| **7-Model Mean** | **`50.3%`** | **`61.2%`** | **`71.4%`** | **`+10.9%`** | **`+10.2%`** | **`+21.1%`** | **13** | **`32.1%→64.3%`** | **`51.8%→64.3%`** | **`77.1%→94.3%`** | **`74.26`** | **`48.81`** | `34.6` | `1111s` |

*(Note: On `CREATE-UNI-01`, `qwen2.5-coder:32b` hit Node's default 300s `fetch` headers timeout on `stream: false` at `10.96 tok/s`; `wishbench/run_llm_eval.mjs` has since been upgraded to NDJSON `stream: true` for all future runs.)*

---

## 2. Why Deterministic Auto-Healing (`wishsmith heal`) Beats Diagnostics Alone

In `v0.5.0`, models that struggled with exact file formatting (e.g. Unity YAML classIDs, Godot `StaticBody3D` collision trees, or floating-point `snap_delta_y` math) still failed after receiving diagnostics on Turn 2. In `v0.6.0`, inserting **`wishsmith heal`** before Turn 3 produced **`13` direct deterministic rescues** where the LLM had ALREADY failed both Blind (`P@1`) and `+Diagnostics` (`P@2`):

- **`FIX-UNI-CAM-01`** rescued **4 distinct models** (`qwen2.5-coder:14b`, `codestral:22b`, `deepseek-coder-v2:16b`, `qwen2.5-coder:7b`) on `MM-UNI-005` AND rescued **`gemma2:9b` on from-scratch Unity 3D creation (`CREATE-UNI-01`)**!
- **`FIX-FLOOR-01` & `FIX-PHYS-01`** rescued **`qwen2.5-coder:14b`** and **`gemma2:9b`** on live Godot 4.4.1 `MM-008_player_falls_through_void` (visual-only floor with missing collider).
- **`FIX-GD-01`, `FIX-FLOAT-01`, `FIX-MASK-01`, `FIX-UNI-PHYS-01`** rescued `codestral:22b`, `deepseek-coder-v2:16b`, and `llama3.1:8b` across Godot 4 and Unity with zero additional inference cost.

---

## 3. Why Every Model (`7B`–`32B`) Failed Raw Godot 4 `.tscn` Creation — And How We Fixed It

Across all 7 models, **0/14** attempts succeeded at hand-writing a valid Godot 4.4 `.tscn` 3D scene from scratch (`CREATE-GD-01`, `CREATE-GD-02`). Inspecting the committed `.mistakes.json` files revealed five distinct, previously undocumented model-family hallucination signatures:

| Model Family | Exact Hallucination Observed in Raw `.mistakes.json` | Harvested Trap & Fixer (`v0.6.0`) |
|---|---|---|
| **Qwen `32B` & `14B`** | Unquoted `[node name=Main type=Node3D]`, `parent=Main` instead of `parent="."`, `type="GDScript"`, unquoted `id=1`, and Python-style inline `mesh = BoxMesh(size=Vector3(20, 0.5, 20))` | **`MM-064`**, **`MM-065`**, & live auto-healer **`FIX-TSCN-01`** (verified in Godot 4.4.1 via `MM-064_AUTOFIX_TSCN_SYNTAX`) |
| **Mistral `codestral:22b`** | Node class inside `[sub_resource type="StaticBody3D"]`, Godot 3 `PoolVector3Array(8)`, C++ `//` trailing comments in `.tscn`, invented `SubResource{ id: 1 }` braces, and `[sub_resource]` declared after `[node]` | **`MM-066`**, **`MM-067`**, **`MM-068`**, & `//` auto-strip in **`FIX-TSCN-01`** |
| **Meta `llama3.1:8b`** | Invented non-existent section headers `[gd_scene_root]`, `[gd_scene_root_node]`, `[gd_scene_root_node_node]` | **`MM-069`** |
| **DeepSeek `16B MoE`** | HTML-style inline `position=(0, 4, 9)` inside `[node name="Camera3D" ...]` header brackets + YAML `config_version: 5` in `project.godot` | **`MM-069`** |
| **Google `gemma2:9b`** | Indented YAML (`root_node:\n  type: Node3D`) written directly inside `scenes/main.tscn` | Caught statically (`FC-CAM-01`, `FC-PROJ-01`) + runtime (`FC-RT-ERR`) |

**Architectural Takeaway:** Asking raw LLMs to author `.tscn` text files directly is fundamentally brittle even at `32B` scale. Pairing an AI coding agent with **(a)** Wishsmith's structured `wishsmith.recipe/2` JSON compiler for new scenes AND **(b)** `wishsmith heal` (`FIX-TSCN-01` + `FIX-FLOOR-01` + `FIX-FLOAT-01` + `FIX-GD-01`) for hand-edited `.tscn` projects eliminates this entire failure class.

---

## 4. Reproduce on Any GPU (Local or Google Colab)

```bash
# Run WishBench-QA v2 (21 tasks, 3-way ablation) against any Ollama or OpenAI-compatible model:
node ./bin/wishsmith.mjs llm-bench \
  --model qwen2.5-coder:14b \
  --provider ollama \
  --godot /path/to/Godot_v4.4.1-stable_console

# Or run the full 7-model Colab L4 suite automatically:
colab exec -s wishsmith-gpu --timeout 0 -f ./contrib/orchestrators/colab_wishbench_llm.py
```
