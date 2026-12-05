# Paper 04: Zero-Friction Agent Distribution (`wishsmith-mcp`), Mistake Museum (`MM-001`..`MM-050`), and WishBench-QA

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Round 4 Hardened Spec)
- **Status:** MCP Protocol, 50-Case Regression Taxonomy, Benchmark & Sustainability Spec

---

## 1. Zero-Dependency `stdio` MCP Server (`bin/wishsmith-mcp.mjs`)

External coding agents (Claude Code, Codex, Antigravity, Cursor, Grok) adopt tools fastest when setup takes one JSON block and zero daemon ports. Following [`omer-metin/shin-godot-mcp`](https://github.com/omer-metin/shin-godot-mcp)'s clean `stdio` pattern (zero WebSocket port conflicts), Doubt Kit v2 exposes a pure Node `stdin`/`stdout` JSON-RPC 2.0 server at `bin/wishsmith-mcp.mjs`.

### 1.1 Transport & Context-Budget Contracts
- **Wire Protocol:** Newline-delimited JSON-RPC 2.0 (`initialize`, `notifications/initialized`, `tools/list`, `tools/call`).
- **Context Protection (`<= 24 KB` Cap):** Every `tools/call` text payload is deterministically bounded to `<= 24 KB` by truncating repetitive findings arrays (`showing top 25 of N` + path to full `probe_report.json`) so agents never blow their context window on noisy Godot stderr dumps.
- **Zero Side-Effects Outside Target Project:** Short isolated `APPDATA` (`< 100` chars) enforced on Windows/Linux subprocess calls.

### 1.2 Exact 6-Tool MCP Specification

| Tool Name | Input JSON Schema (Required / Optional) | Truncated JSON Response Contract |
|---|---|---|
| `check_godot_project` | `{ "project_dir": "string (req)", "tier": "\"fast\"\|\"full\"\|\"visual\"", "godot_path": "string?" }` | `{ "ok": bool, "tier": str, "findings": [...], "gatekeeper": { "overall": int, "verdict": str, "axes": {...} }, "contact_sheet_png": "path?" }` |
| `auto_fix_project` | `{ "project_dir": "string (req)", "apply": "bool (default false)", "probe_report_path": "string?" }` | `{ "ok": bool, "before_errors": int, "after_errors": int, "fixes": [{ "code": str, "file": str, "detail": str }] }` |
| `validate_recipe` | `{ "recipe_path": "string?" , "recipe_json": "object?" }` | `{ "ok": bool, "schema": str, "errors": [{ "code": str, "path": str, "detail": str }] }` |
| `compile_and_verify` | `{ "recipe_path": "string (req)", "out_dir": "string (req)", "tier": "\"fast\"\|\"full\"\|\"visual\"", "godot_path": "string?" }` | `{ "ok": bool, "verdict": str, "scores": {...}, "build_dir": str, "contact_sheet_png": "path?", "curriculum_card": "path" }` |
| `export_web_preview` | `{ "project_dir": "string (req)", "out_web_dir": "string (req)", "godot_path": "string?" }` | `{ "ok": bool, "index_html": "path", "total_bytes": int, "thread_support": false }` |
| `record_mistake` | `{ "id": "string (req)", "title": "string (req)", "code": "string (req)", "fixture_dir": "string (req)", "auto_fixable": "bool?" }` | `{ "ok": bool, "museum_case_path": "path", "suite_status": str }` |

### 1.3 Copy-Paste Host Configs (Claude Code / Cursor / Antigravity)
Create `.mcp.json` (Claude Code / generic `stdio` MCP) or `.cursor/mcp.json` pointing to `node`:

```json
{
  "mcpServers": {
    "wishsmith-doubt-kit": {
      "command": "node",
      "args": ["./bin/wishsmith-mcp.mjs"],
      "env": {
        "GODOT": "/path/to/Godot_v4.4.1-stable_console"
      }
    }
  }
}
```

**Recommended Multi-Agent Tool Loop (`INFERRED`):**
`Author edit (shin-godot-mcp or direct) -> check_godot_project(tier="visual") -> auto_fix_project(apply=true) -> inspect 4-panel contact_sheet.png -> repeat until verdict == "PASS"`.

---

## 2. Mistake Museum v2: Dual-Suite Harness & `MM-001`..`MM-050` Master Backlog

### 2.1 Resolving the Positive-Fixture Harness Bug (`run_museum.mjs:57-81`)
In v0.1, `mistake-museum/run_museum.mjs:77` asserts `codes.includes(meta.expectedCode)` for every directory in `mistake-museum/known-failures/`. Putting a valid elevated prop (like a lamp on a table) inside `known-failures/` crashes the suite. **Doubt Kit v2 splits the museum into two peer suites:**
1. **`mistake-museum/known-failures/`** (`expectPass: false`): Known broken scenes/scripts/recipes; suite PASSES only when Doubt Kit detects `expectedCode` AND `repairOk` passes if `autoFixable: true`.
2. **`mistake-museum/known-good/`** (`expectPass: true`): Positive false-positive guards representing legitimate 3D setups (props on tables, sloped ramps, animated skeletons, multi-story rooms, bridges over canyons); suite PASSES only when `float-check` returns `ok === true` with **zero findings**.

#### Phase 0 Positive False-Positive Guards (`mistake-museum/known-good/`)
- **`MM-GOOD-01_lamp_on_table` (`Phase 0`):** Table `StaticBody3D` at `y = 0.0` (top face at `y = 0.85 m`), lamp `MeshInstance3D` resting cleanly at `y = 0.85 m` -> MUST PASS both `--tier fast` (XZ-AABB support) and `--tier full` (5-ray raycast).
- **`MM-GOOD-02_sloped_ramp` (`Phase 0/2`):** `25°` ramp `StaticBody3D` with crate seated flush at mid-slope -> MUST PASS via `RFC-01` `slope_allowance`.
- **`MM-GOOD-03_animated_rig` (`Phase 2`):** `CharacterBody3D` with `Skeleton3D` + walk-bob animation standing on terrain -> MUST PASS via `_entity_support_box()` rig stabilization.
- **`MM-GOOD-04_multi_story_interior` (`Phase 2`):** Two-story cottage where upstairs bed rests on second-floor slab (`y = 3.2 m`) -> MUST PASS via 5-ray support hit.
- **`MM-GOOD-05_bridge_over_canyon` (`Phase 2`):** Span bridge resting on canyon rim pillars (`10 m` drop beneath center ray, corner rays supported) -> MUST PASS via `max(hit.position.y)` across 5 rays.

### 2.2 Master 50-Case Failure Museum Backlog (`MM-001`..`MM-050`)

| ID | Title / Defect Scenario | Family | Expected Code | Auto-Fix | Target Phase / Status |
|---|---|---|---|---|---|
| `MM-001` | Floating prop (`MeshInstance3D` above empty ground) | Spatial | `FC-FLOAT-01` | Yes | **LIVE (v0.1)** |
| `MM-002` | Sunk camera underground (`Camera3D` `y < ground_y + 0.2`) | Camera | `FC-CAM-01` | Yes | **LIVE (v0.1)** |
| `MM-003` | `StaticBody3D` missing child `CollisionShape3D` | Physics | `FC-PHYS-01` | Yes | **LIVE (v0.1)** |
| `MM-004` | Zero-scale node transform (`Vector3(0, 1, 1)`) | Spatial | `FC-SCALE-01` | Yes | **LIVE (v0.1)** |
| `MM-005` | Godot 3 syntax (`extends Spatial`, `export var`) | GDScript | `FC-GD-01` | Yes | **LIVE (v0.1)** |
| `MM-006` | Broken `res://` texture/scene path | Structural | `FC-RES-01` | No | **LIVE (v0.1)** |
| `MM-007` | Unsafe recipe path traversal / keyword violation | Security | `RC-NC-01` | No | **LIVE (v0.1)** |
| `MM-008` | Player `CharacterBody3D` falls through missing floor into void | Physics | `FC-RT-FALL` | No | **LIVE (v0.1)** |
| `MM-009` | Lamp floating `0.55 m` above desk top (`y=1.40` vs `0.85`) | Spatial | `FC-RT-FLOAT` | Yes (`v2`) | **Phase 0 (Day 1)** |
| `MM-010` | Whiteout blown-out plaza / unlit black room shader | Visual | `FC-VIS-BLOWOUT` | No | **Phase 0 (Day 1)** |
| `MM-011` | Broken GLES3 / flat-grey silhouette shader (`#808080`) | Visual | `FC-VIS-FLAT` | No | **Phase 0 (Day 1)** |
| `MM-012` | Player spawned trapped inside invisible box wall | Playtest | `FC-RT-STUCK` | No | **Phase 1 (Week 1)** |
| `MM-013` | Overlapping top-bar `Label` and corner badge `Button` (`Rect2`) | HUD | `FC-RT-HUD-OVERLAP` | No | **Phase 1 (Week 1)** |
| `MM-014` | Player `collision_mask = 2` vs floor `collision_layer = 1` | Masks | `FC-MASK-01` | Yes | **Phase 1 (Week 1)** |
| `MM-015` | `RigidBody3D` assigned concave trimesh `ConcavePolygonShape3D` | Physics | `FC-SHAPE-01` | No | **Phase 1 (Week 1)** |
| `MM-016` | Jolt Physics active with `Area3D` missing static detection flag | Jolt | `FC-JOLT-01` | Yes | **Phase 2** |
| `MM-017` | Crate sunk `-0.45 m` into sloped hill terrain | Spatial | `FC-RT-SUNK` | Yes (`v2`) | **Phase 2** |
| `MM-018` | `.glb` model exported with center-origin instead of bottom pivot | Asset | `FC-FLOAT-01` | Yes | **Phase 2** |
| `MM-019` | `Area3D` trigger mask excludes player `collision_layer` | Masks | `FC-MASK-01` | Yes | **Phase 2** |
| `MM-020` | Godot 3 `move_and_slide(vel, Vector3.UP)` 2-arg call | GDScript | `FC-GD-01` | Yes | **Phase 2** |
| `MM-021` | `Variant` type-inference error (`var x := dict.get(...)`) | GDScript | `FC-RT-ERR` | No | **Phase 2** |
| `MM-022` | Circular `preload()` crash between scene scripts | GDScript | `FC-RT-ERR` | No | **Phase 2** |
| `MM-023` | Duplicate sibling node names causing `_get_node` collision | Structural | `FC-RT-ERR` | No | **Phase 2** |
| `MM-024` | `CharacterBody3D` missing `move_and_slide()` call in `_physics_process` | Playtest | `FC-RT-STUCK` | No | **Phase 2** |
| `MM-025` | `interact` input event fails to open modal or emit signal | Playtest | `FC-RT-INTERACT` | No | **Phase 2** |
| `MM-026` | HUD button clipped off right edge at `1280×720` (`> 2 px`) | HUD | `FC-RT-HUD-CLIP` | No | **Phase 2** |
| `MM-027` | Non-clickable transparent overlay blocking pointer/focus on quiz button | HUD | `FC-RT-HUD-OVERLAP` | No | **Phase 2** |
| `MM-028` | `StationTitle` `Label3D` `no_depth_test = true` bleeding through walls | Visual | `FC-CAM-01` / visual | Yes | **Phase 3** |
| `MM-029` | Forward+ shader node (`SCREEN_TEXTURE`) incompatible with `gl_compatibility` | Shader | `FC-SHADER-01` | No | **Phase 3** |
| `MM-030` | `Thread.new()` call breaking single-threaded HTML5 Web export | Web Export | `FC-WEB-01` | No | **Phase 3** |
| `MM-031` | High-poly `.glb` prop exceeding `2,500` WebGL 2.0 triangle budget | Asset | `FC-ASSET-01` | No | **Phase 3** |
| `MM-032` | CC-BY/NC unapproved asset lacking CC0 SPDX header in pantry | Asset | `FC-ASSET-01` | No | **Phase 3** |
| `MM-033` | Negative uniform/non-uniform `scale` flipping collider normals (`det < 0`) | Spatial | `FC-SCALE-01` | Yes | **Phase 3** |
| `MM-034` | `Camera3D` placed facing empty sky (`horizon_only` outside stage) | Camera | `FC-VIS-BLOWOUT` | No | **Phase 3** |
| `MM-035` | `OS.execute()` hidden inside dynamic GDScript string interpolation | Security | `FC-GD-02` | No | **Phase 3** |
| `MM-036` | One-way platform collider oriented upside down | Physics | `FC-RT-FALL` | No | **Phase 4** |
| `MM-037` | `CharacterBody3D` `floor_max_angle` set to `5°` stalling on ramp | Physics | `FC-RT-STUCK` | Yes | **Phase 4** |
| `MM-038` | `OmniLight3D` energy `> 16.0` causing local neon blowout | Visual | `FC-VIS-BLOWOUT` | Yes | **Phase 4** |
| `MM-039` | Missing `Environment` node yielding unlit black shadows in GLES3 | Visual | `FC-VIS-BLOWOUT` | Yes | **Phase 4** |
| `MM-040` | Broken controller `focus_neighbor_*` loop trapping modal navigation | HUD | `FC-RT-INTERACT` | No | **Phase 4** |
| `MM-041` | `DirAccess` writing outside `user://` into workspace `res://` | Security | `FC-GD-02` | No | **Phase 4** |
| `MM-042` | `HTTPRequest` telemetry beacon injected into Web shell / GDScript | Privacy/Web | `RC-NC-01` | No | **Phase 4** |
| `MM-043` | `.tscn` orphaned `ext_resource` UUID mismatch failing scene instantiate | Structural | `FC-RT-LOAD` | No | **Phase 4** |
| `MM-044` | `voxel_builder` grid mission impossible to solve (`total_blocks > pad`) | Curriculum | `FC-RT-LOOP` | No | **Phase 4** |
| `MM-045` | `creature_collector` habitat missing matching token type in inventory | Curriculum | `FC-RT-LOOP` | No | **Phase 4** |
| `MM-046` | `cozy_village` mail sequence circular dependency (`step_order` skipped) | Curriculum | `FC-RT-LOOP` | No | **Phase 4** |
| `MM-047` | Broken `AudioStreamPlayer` bus name silencing Web feedback cues | Web Export | `FC-RT-ERR` | No | **Phase 5 / PR** |
| `MM-048` | `GPUParticles3D` without `gl_compatibility` fallback crashing WebGL 2.0 | Shader | `FC-SHADER-01` | No | **Phase 5 / PR** |
| `MM-049` | `SubViewport` zero-size `(0, 0)` triggering Vulkan/GLES framebuffer error | Visual | `FC-RT-ERR` | No | **Phase 5 / PR** |
| `MM-050` | Deep Windows `APPDATA` cache path (>150 chars) triggering silent greyout | Visual | `FC-VIS-FLAT` | Yes (env) | **Phase 5 / PR** |

### 2.3 Community PR Submission Checklist
Every external PR contributing a Mistake Museum case (`MM-036+` or `MM-GOOD-*`) must pass CI with:
1. Minimal isolated Godot 4.4+ project (`<= 100 KB`, strict CC0/primitive assets only).
2. `case.json` declaring `expectedCode`, `autoFixable`, `requiresGodot`, and (for `known-good/`) `expectPass: true`.
3. Passing `museum-test --godot` CI gate proving zero false passes or false failures.

---

## 3. WishBench-QA & WishBench-Portals: `$0` Static GitHub Pages Leaderboard

Inspired by **SWE-bench** (open reproducible traces on static pages) and **GameDevBench / GameCraft-Bench**, **WishBench** evaluates whether coding agents ship *playable, spatially valid Godot 4 games* instead of syntax-only diffs (`INFERRED`).

### 3.1 Scoring Formulas (`Composite WishBench Score ∈ [0, 100]`)
For `N` benchmark tasks run across fixed seeds and Godot `4.4.1-stable`:
- **`Pass@k`**: Fraction of tasks reaching `Gatekeeper verdict == "PASS"` (including `RFC-03` real `bot_probe.gd` completion + `RFC-04` visual sanity) within `<= k` repair iterations (`k ∈ {1, 3}`).
- **`ZeroSpatialRate` (`ZSR`)**: Fraction of final builds with `0` `FC-FLOAT-*`, `FC-RT-FLOAT`, `FC-RT-SUNK`, `FC-MASK-*`, or `FC-SCALE-*` findings.
- **`VisualSanityRate` (`VSR`)**: Fraction of final builds passing `FC-VIS-BLOWOUT`, `FC-VIS-FLAT`, `FC-RT-HUD-OVERLAP`, and `FC-RT-HUD-CLIP`.
- **`WebBootRate` (`WBR`)** *(Track B Portals)*: Fraction exporting cleanly to single-threaded WebGL 2.0 `index.html` and booting in headless Chromium with 0 console errors.

**Track A (`WishBench-QA` — 25 Museum Tasks + 10 Feature Tasks):**
$$\text{Score}_A = 100 \times (0.40 \cdot \text{Pass@1} + 0.25 \cdot \text{Pass@3} + 0.20 \cdot \text{ZSR} + 0.15 \cdot \text{VSR})$$

**Track B (`WishBench-Portals` — Prompt -> Playable Web Portal):**
$$\text{Score}_B = 100 \times (0.35 \cdot \text{Pass@3} + 0.25 \cdot \text{BotCompletionRate} + 0.20 \cdot \text{VSR} + 0.20 \cdot \text{WBR})$$

### 3.2 Exact `wishbench_run_manifest.json` Schema
```json
{
  "schema": "wishsmith.bench_manifest/1",
  "track": "WishBench-QA",
  "model_id": "provider/model-name-and-version",
  "agent_harness": "claude-code|codex|cursor|antigravity",
  "godot_version": "4.4.1-stable",
  "repo_commit_sha": "abcdef123456",
  "tasks_total": 35,
  "metrics": { "pass_at_1": 0.0, "pass_at_3": 0.0, "zero_spatial_rate": 0.0, "visual_sanity_rate": 0.0, "composite": 0.0 },
  "avg_wall_clock_s": 0.0,
  "evidence_links": { "gatekeeper_reports_dir": "./traces/gatekeeper/", "contact_sheets_dir": "./traces/screenshots/" }
}
```

### 3.3 Strict Honest-Benchmark Policy
- Never publish a leaderboard HTML table with fewer than **3 evaluated models** or with estimated/placeholder cells.
- Every published row on GitHub Pages MUST hyperlink directly to committed `gatekeeper-report.json` outputs and 4-panel contact sheets.

---

## 4. Open-Core Discipline & Anti-Bloat Rules

1. **Trim Premature Cluster Ops:** Move `pipeline/tailscale-runner.py`, `pipeline/drive-qa-watcher.py`, and `pipeline/workers.example.json` from core `pipeline/` into `contrib/orchestrators/` in Week 2 so core contributors see only single-machine CLI + GitHub Actions CI.
2. **Apache-2.0 Core Guarantee:** Doubt Kit CLI, `wishsmith-mcp`, Mistake Museum, the Recipe Compiler, and Homeschool Portal Web exports remain free, offline, and Apache-2.0 open source.
3. **Commercial Deferral (`INFERRED`):** Do not design paid cloud hosting or adult services until three organic proof gates clear (`Gate K2` `< 10%` false positives on external repos, active external developer GitHub usage, and `Gate K5` `>= 70%` unassisted kid Web session completion).
