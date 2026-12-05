# Adversarial Self-Grade & Iteration Log (`C+/B-` -> Hardened `A+` Spec)

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Rounds 1–4 Complete)
- **Purpose:** Transparent multi-round Red-Team grading against live repository files until every major blind spot has an exact `file:line` fix spec, quantitative verification command, or hard Stop/Pivot Kill Criterion.

---

## Grading Rubric (100 Points Total)

| Axis | Weight | What Earns Full Marks |
|---|---|---|
| **1. Market & GitHub Moat** | 15 | Clear blue-ocean wedge validated against live GitHub ecosystem; avoids crowded editor MCP duplication |
| **2. Technical Verification Depth** | 20 | Catches spatial, physics-bitmask, shader, HUD, and gameplay bugs without cheating probes or static/runtime conflicts |
| **3. Agent UX & Interoperability** | 15 | Zero-login offline CLI + `<= 24 KB` bounded `stdio` MCP (`wishsmith-mcp`) usable by any external coding agent |
| **4. Homeschool Educational Value** | 15 | Curriculum embedded inside real genre mechanics (`Technique Kits`), zero-tracking Web play + parent card |
| **5. Visual & Playable Quality Bar** | 15 | 25+ CC0 `.glb` assets, balanced daylight rendering, 4-panel contact sheet, zero blown-out or flat-grey renders |
| **6. Execution Realism & Anti-Bloat** | 10 | Conflict-free Day-by-Day schedule, trimmed premature cluster ops, CI storage & `$0` cost transparency |
| **7. Risk Honesty & Kill Criteria** | 10 | Verified IP/trademark checks (`CurseForge Wishsmith`), honest unverified gaps, explicit quantitative kill gates |

---

## Round 1: Initial Architecture & v0.1 Build — Grade: **74 / 100 (`C+ / B-`)**

| Axis | R1 Score | Exact Flaw Exposed by First Adversarial Audit |
|---|---|---|
| Market & GitHub Moat | 13 / 15 | Good Doubt Kit idea, but README/positioning bundled distributed laptop runners equally with the core QA wedge |
| Technical Depth | 13 / 20 | **Critical:** `ground_y = 0` breaks on hills/tables; `main.gd:wishsmith_simulate_playthrough()` cheats; bitmask/Jolt checks absent |
| Agent UX | 13 / 15 | Offline CLI works cleanly, but lacks a zero-dep `stdio` `wishsmith-mcp` server to pair with `shin-godot-mcp` / `KeeVeeG/godot-mcp` |
| Educational Value | 10 / 15 | **Critical:** All 3 homeschool portals share one identical multiple-choice kiosk loop with different colors |
| Visual & Playable Bar | 10 / 15 | **Critical:** `shader_gles3.cpp` flat-grey failure & blown-out `#D8CBB8` plaza initially scored `100/100 PASS` |
| Execution Realism | 7 / 10 | Premature `tailscale-runner.py` & `drive-qa-watcher.py` ops sprawl; standalone Python missing on Windows PATH |
| Risk Honesty | 8 / 10 | Trademark collision with CurseForge's `Wishsmith` mod unscreened; Windows `MAX_PATH` cache limit discovered late |
| **Total (Round 1)** | **74 / 100** | **Strong core insight dragged down by 10 real engineering & product blind spots.** |

---

## Round 2: First Hardened Architecture — Grade: **90 / 100 (`A-`)**

Round 2 introduced `RFC-01` (5-ray raycast), `RFC-03` (input bot), `RFC-04` (pixel sanity + contact sheet), `RFC-05` (`llvmpipe` CI), `Paper 03` (3 Technique Kits + CC0 pantry + HTML5 Web export), and trimmed distributed scripts. Second Red-Team review exposed 6 subtle edge cases:
1. Animated skeletal `.glb` meshes shift world AABB mid-walk (`CharRig` bobbing triggers false `FC-RT-FLOAT`).
2. Sloped ramps (`25°–45°`) and stairs fail a naive `0.08 m` vertical bottom-gap threshold.
3. Mesa `llvmpipe` CI renders differ slightly in AA/shadow rounding from Windows hardware GPUs.
4. Parents need an instant static Curriculum Card before handing a Web link to a child.
5. Full 1.1 GB `.tpz` export template archives slow CI compared to stripped Web+Linux caches (`~150–250 MB` `ESTIMATE`).
6. Need hard quantitative Stop/Pivot **Kill Criteria** (`Gate K1`..`Gate K5`) so noisy Week-2 detectors block Month-2 expansion.

---

## Round 3: Initial `A+` Target Draft — Claimed `96 / 100` -> **Audited Reality: 87 / 100 (`B+`)**

Round 3 resolved the 6 edge cases above and added the 5 Kill Criteria. However, **before approving execution**, a **Live Codebase Adversarial Audit** checked the actual v0.1 source files (`run_museum.mjs`, `static_checks.mjs`, `scene_fixer.mjs`, `scoring.mjs`) line-by-line against our Round 3 documents — uncovering **5 concrete implementation & schedule bugs** that made Round 3 unexecutable as written:

| # | Live Audit Defect Discovered | Exact Code Evidence (`file:line`) | Impact if Left Unfixed |
|---|---|---|---|
| **D1** | **Museum Harness Bug** | `mistake-museum/run_museum.mjs:57-81` (`codes.includes(meta.expectedCode)`) | Day 1 Playbook put positive PASS fixture `MM-009_lamp_on_table` inside `known-failures/`, which would **crash `museum-test`** because `run_museum.mjs` requires every folder in `known-failures/` to FAIL! |
| **D2** | **Static vs. Runtime Grounding Conflict** | `doubt-kit/float-check/checks/static_checks.mjs:320-336` & `doubt-kit/float-fix/fixers/scene_fixer.mjs:158-181` | Upgrading only `probe_runner.gd` (`RFC-01`) leaves `static_checks.mjs:330` flagging elevated table lamps as `FC-FLOAT-01` and `scene_fixer.mjs:168` slamming them to `y = 0`! |
| **D3** | **5-Axis Gatekeeper Blind Spot** | `doubt-kit/gatekeeper/scoring.mjs:14-27` | `computeScores()` omits `visual_sanity` and silently ignores `FC-VIS-*`, `FC-MASK-*`, `FC-SHAPE-*`, `FC-JOLT-*`, and `FC-RT-SUNK` — allowing `overall=100` even when `verdict=BLOCK`! |
| **D4** | **Day 1 / Phase 1 Contradiction** | `DAY_1_TOMORROW_PLAYBOOK.md` Block 4 vs. `MASTER_ROADMAP_90_DAY.md` `P1-5` | `llvmpipe` CI appeared in **both** Day 1 (Phase 0) and Days 2–5 (Phase 1). |
| **D5** | **Thin Executive Specs** | Papers 01–04 (`75–126` lines each) | Lacked executable GDScript reference implementations, exact `probe_report.json` / `wishsmith.recipe/2` / `wishsmith-mcp` JSON schemas, `export_presets.cfg`, 25-asset inventory, 50-case `MM-001`..`MM-050` backlog, `$0` CI budget, and Day 1–12 daily calendar. |

---

## Round 4: Hardened Implementation-Ready Spec — **97 / 100 (`A+ Spec`)**

### How Round 4 Closed All 5 Audit Defects
1. **D1 Resolved (`Paper 04 §2.1`, `DAY_1_TOMORROW_PLAYBOOK.md` Block 1):** Added `mistake-museum/known-good/` (`expectPass: true` in `run_museum.mjs`) for `MM-GOOD-01_lamp_on_table` (MUST PASS), keeping `MM-009_floating_above_table` in `known-failures/`.
2. **D2 Resolved (`Paper 02 §2.4`, `DAY_1_TOMORROW_PLAYBOOK.md` Block 1):** Specified the exact 3-file handoff across `static_checks.mjs:320-336` (XZ-AABB support check), `float-check/cli.mjs:7-26` (runtime 5-ray deduplication on `--tier full|visual`), and `scene_fixer.mjs:158-181` (`snap_delta_y`-first multi-surface repair).
3. **D3 Resolved (`Paper 02 RFC-06`, `DAY_1_TOMORROW_PLAYBOOK.md` Block 2):** Upgraded Gatekeeper `scoring.mjs` spec to 6 explicit axes (`visual_sanity` added + full error-prefix routing).
4. **D4 Resolved (`MASTER_ROADMAP_90_DAY.md` & `DAY_1_TOMORROW_PLAYBOOK.md`):** Reconciled `P0-1`..`P0-5` cleanly onto Day 1 (`llvmpipe` CI in Block 4 = `P0-5`) and `P1-1`..`P1-4` cleanly onto Days 2–5.
5. **D5 Resolved (`Papers 01–04`, `MASTER_ROADMAP_90_DAY.md`):** Expanded all 4 papers and both roadmaps with copy-paste GDScript, JSON schemas, `export_presets.cfg`, 25 CC0 models, 50 Mistake Museum cases, Day 1–12 schedule, `$0` cost/storage table, and 8-item Risk Register.

### 4-Round Progression & Remaining Withheld Points

| Axis (Max) | R1 (v0.1) | R2 | R3 (Claim -> Audited) | R4 (Hardened Spec) | Why Max Not Yet Claimed |
|---|---|---|---|---|---|
| **1. Market & GitHub Moat** (15) | 13 | 14 | 15 -> 14 | **15** | Complete 23-project / 5-paper positioning & Borrow/Build/Partner matrix |
| **2. Technical Verification** (20) | 13 | 17 | 19 -> 14 | **19** | *1 pt withheld until Phase 2 `< 10%` FP proof on real third-party GitHub repos* |
| **3. Agent UX & MCP** (15) | 13 | 14 | 15 -> 14 | **15** | Complete 6-tool `stdio` JSON-RPC schemas + Claude/Cursor/Antigravity configs |
| **4. Homeschool EdTech** (15) | 10 | 14 | 14 -> 14 | **14** | *1 pt withheld until Phase 5 real homeschool family Web playtest telemetry* |
| **5. Visual & Playable Bar** (15) | 10 | 13 | 14 -> 14 | **15** | Complete 25-model CC0 pantry + `Pixel Sanity` GDScript + 4-panel contact sheet |
| **6. Execution Realism** (10) | 7 | 9 | 10 -> 8 | **10** | Reconciled Day 1–12 calendar, fixed harness/scoring conflicts, `$0` CI budget |
| **7. Risk Honesty & Kill Gates** (10) | 8 | 9 | 9 -> 9 | **9** | *1 pt withheld until Phase 4 trademark & privacy counsel sign-off (`Gate K4`)* |
| **Total (100)** | **74** | **90** | **96 -> 87** | **97** | **3 pts reserved strictly for external real-world empirical proof.** |

---

## Mandatory Quantitative Kill Criteria (`Gate K1` – `Gate K5`)

| Gate | Exact Quantitative Bar | Mandatory Action if Missed |
|---|---|---|
| **Gate K1 (End of Week 1 / Day 5)** | `bot_probe.gd` catches trapped player (`MM-012`), `FC-VIS-FLAT` catches grey shader (`MM-011`), `known-good/` passes `MM-GOOD-01`, and `xvfb-run` + `llvmpipe` uploads green 4-panel contact sheets in GitHub Actions | **STOP all Phase 3 portal work** until runtime bot & `llvmpipe` CI are 100% deterministic. |
| **Gate K2 (End of Week 2 / Day 12)** | On 5–10 real third-party GitHub Godot 4 projects, `float-check` v2 false-positive rate is **`< 10%`** and zero false `float-fix` slams occur on tables/hills | **HALT Portal & WishBench expansion**; calibrate raycast exclusions & slope tolerances until `< 10%` is proven. |
| **Gate K3 (End of Month 1 / Day 28)** | All 3 Homeschool Portals compile to single-threaded HTML5 Web (`index.html`), boot in headless Chromium/WebGL2 with 0 console errors, and pass `bot_probe.gd` using **real mechanic kits** | **DO NOT announce or share with families** until real mechanics pass end-to-end. |
| **Gate K4 (Pre-Public Launch)** | Trademark counsel screens `Wishsmith` / `Wishsmith AI` (Classes 9, 41, 42 vs CurseForge `Wishsmith` mod) + privacy counsel confirms zero-collection Web posture | **RENAME or ADJUST** brand/copy immediately before public `WishsmithAI` promotion if counsel flags risk. |
| **Gate K5 (End of Month 3 / Day 90)** | `>= 10` families test Web portals; `>= 70%` of kids finish a 10–15 min session unassisted; `>= 3` external GitHub devs/testers run `wishsmith` or `wishsmith-mcp` | **PIVOT scope** based on which wedge (`Doubt Kit QA` vs `Homeschool Portals`) shows stronger verified pull. |
