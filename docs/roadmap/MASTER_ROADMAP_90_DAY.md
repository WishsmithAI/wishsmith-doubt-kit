# Master 90-Day Roadmap: From v0.1 Baseline to `A+` Open-Source Platform

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Start: **Tomorrow — Phase 0 / Day 1**)
- **Governing Specs:** [Paper 01](../research/PAPER_01_GITHUB_ECOSYSTEM_AND_GAP_ANALYSIS.md) · [Paper 02](../research/PAPER_02_SPATIAL_PHYSICS_AND_VISUAL_QA_ARCHITECTURE.md) · [Paper 03](../research/PAPER_03_HOMESCHOOL_EDTECH_COPPA_AND_CC0_ASSETS.md) · [Paper 04](../research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md) · [Self-Grade Log](./SELF_GRADE_AND_ITERATION_LOG.md) · [Day 1 Playbook](./DAY_1_TOMORROW_PLAYBOOK.md)

*(All durations, disk sizes, and CI estimates are marked `ESTIMATE`; nothing is declared complete until the exact Godot 4.4.1 / Chromium / CI command outputs `PASS`.)*

---

## 1. Six-Phase Strategic Sequence

```mermaid
flowchart LR
    P0["Phase 0 (Day 1)<br/>Raycast + XZ Support + known-good<br/>Pixel Sanity + 6-Axis Gatekeeper<br/>Plaza Fix + llvmpipe Visual CI"]
    P1["Phase 1 (Days 2-5)<br/>Input Bot (Kill Cheat Probe)<br/>HUD Rect2 + Mask/Jolt<br/>float-fix v2 [GATE K1]"]
    P2["Phase 2 (Days 6-12)<br/>wishsmith-mcp (stdio)<br/>Trim contrib/ Bloat<br/>10 Real Repos [GATE K2 <10% FP]"]
    P3["Phase 3 (Days 13-28)<br/>25 CC0 .glb Pantry<br/>3 Real Technique Kits<br/>HTML5 Web Export [GATE K3]"]
    P4["Phase 4 (Days 29-60)<br/>Counsel Screen [GATE K4]<br/>Museum MM-035+<br/>WishBench-QA Leaderboard"]
    P5["Phase 5 (Days 61-90)<br/>Homeschool Web Beta<br/>Community PRs<br/>90-Day Pivot [GATE K5]"]

    P0 --> P1 --> P2 --> P3 --> P4 --> P5
```

---

## 2. Day-by-Day Tactical Schedule: Weeks 1–2 (Days 1–12 `ESTIMATE`)

| Day | Phase | Primary Goal | Target Files | End-of-Day Proof Command |
|---|---|---|---|---|
| **Day 1** | `P0-1..5` | 5-Ray Raycast + `known-good/` + Pixel Sanity + 6-Axis Gatekeeper + Plaza Fix + `llvmpipe` CI | `probe_runner.gd`, `static_checks.mjs`, `float-check/cli.mjs`, `run_museum.mjs`, `scoring.mjs`, `world_builder.gd`, `doubt-kit-ci.yml` | `node ./bin/wishsmith.mjs museum-test --godot "$GODOT"` + 3 `*_contact.png` visual inspect + push/verify CI YAML |
| **Day 2** | `P1-1` | Build real `InputEventAction` `bot_probe.gd`; remove `wishsmith_simulate_playthrough()` | `doubt-kit/playtest-bot/bot_probe.gd`, `recipes/compiler/gd_templates/main.gd:208-218` | All 3 compiled portals complete full loop via simulated WASD/`interact` inputs |
| **Day 3** | `P1-1, P1-2` | Add `FC-RT-STUCK` (`MM-012`) & HUD `Rect2` overlap/clip verifier (`MM-013`) | `bot_probe.gd`, `probe_runner.gd`, `mistake-museum/known-failures/MM-012_*`, `MM-013_*` | `museum-test --godot` catches `MM-012` & `MM-013`; portals log `overlaps=0` |
| **Day 4** | `P1-3` | Collision bitmask graph (`FC-MASK-01`), concave shape (`FC-SHAPE-01`), Jolt audit (`FC-JOLT-01`) | `static_checks.mjs`, `MM-014_collision_mask_mismatch`, `MM-015_concave_dynamic` | `museum-test --godot` passes `MM-001`..`MM-015` + `known-good/` |
| **Day 5** | `P1-4, Gate K1` | `float-fix` v2 (`snap_delta_y` multi-surface repair) + **Gate K1 Audit** | `scene_fixer.mjs:158-181`, `float-fix/cli.mjs` | Broken table-lamp (`MM-009`) auto-repairs to `y=0.85` (`Gatekeeper PASS`); verify green CI `llvmpipe` run |
| **Day 6** | `P2-1` | Implement 6-tool zero-dep `stdio` MCP (`bin/wishsmith-mcp.mjs`) + `<= 24 KB` cap | `bin/wishsmith-mcp.mjs`, `package.json`, `docs/AGENT_ONBOARDING.md` | Self-test JSON-RPC script calls all 6 tools cleanly |
| **Day 7** | `P2-2` | Relegate `tailscale-runner.py` & `drive-qa-watcher.py` to `contrib/orchestrators/` | `pipeline/`, `contrib/orchestrators/`, `.github/workflows/doubt-kit-ci.yml`, `README.md` | Clean core CI workflow passes without Python cluster clutter |
| **Days 8–9** | `P2-3a` | Shallow-clone `godot-demo-projects` (`3d/platformer`), `tps-demo`, + 3 CC0/MIT Godot 4 repos into `.wishsmith-cache/external_eval/` | Temporary clones outside repo source tree | Generate raw `float-check` v2 reports on all 5 external demos |
| **Days 10–11** | `P2-3b` | Add 5 more community repos (10 total); tune animated rig (`MM-GOOD-03`), ramp slope (`MM-GOOD-02`), canyon bridge (`MM-GOOD-05`) | `probe_runner.gd`, `static_checks.mjs`, `mistake-museum/known-good/` | Document every raw & tuned finding in `docs/research/EXTERNAL_BENCHMARK_AUDIT.md` |
| **Day 12** | `Gate K2` | Audit false-positive rate across all 10 third-party Godot 4 repos | `docs/research/EXTERNAL_BENCHMARK_AUDIT.md` | **`< 10%` false positives** AND `0` destructive `float-fix` slams -> **Unlock Phase 3** |

---

## 3. Complete Phase Deliverables & Exit Gates (Phases 0–5)

### Phase 0 — Day 1 Rescue & Visual Proof Upgrade (Tomorrow)
| Task ID | Deliverable | Exact File Targets | Exit Check |
|---|---|---|---|
| **P0-1** | 5-Ray Support-Surface Raycast + XZ Static Support + Runtime Dedupe (`RFC-01`) + Dual-Suite Museum Harness | `probe_runner.gd:161-177`, `static_checks.mjs:320-336`, `float-check/cli.mjs:7-26`, `run_museum.mjs:52-81` | Add `known-good/MM-GOOD-01_lamp_on_table` (**PASS**) & `known-failures/MM-009_floating_above_table` (`FC-RT-FLOAT`, `snap_delta_y ≈ -0.55`) |
| **P0-2** | `$0` Visual Pixel Sanity (`FC-VIS-BLOWOUT`, `FC-VIS-FLAT`) + 6-Axis Gatekeeper (`RFC-06`) | `probe_runner.gd`, `godot_runtime_check.mjs`, `doubt-kit/gatekeeper/scoring.mjs:1-45` | Add `MM-010` (blowout) & `MM-011` (flat grey); Gatekeeper drops `overall < 100` on visual errors |
| **P0-3** | 4-Panel `2×2` Contact Sheet (`1280×720`) (`RFC-04`) | `probe_runner.gd` | `--tier visual` outputs 4-panel PNG (Spawn, Bird's-Eye `-45°`, Station Close-up, Room View) |
| **P0-4** | Fix White Plaza Glare & Label Overlap in Compiled Portals | `recipes/compiler/gd_templates/world_builder.gd:75, 198-201` | Re-compile all 3 portals `--no-cache`; visually inspect all 3 `*_contact.png` sheets via `read_file` |
| **P0-5** | Free `xvfb-run` + `Mesa llvmpipe` Visual CI (`RFC-05`) | `.github/workflows/doubt-kit-ci.yml` | Add `xvfb` + `libgl1-mesa-dri` + `--rendering-driver opengl3` visual CI step + artifact upload |

### Phase 1 — Real Physics, Input Bot & Repair v2 (Days 2–5, Week 1)
| Task ID | Deliverable | Exact File Targets | Exit Check |
|---|---|---|---|
| **P1-1** | Real `InputEventAction` Playtest Bot (`RFC-03`) + delete cheating probe | `doubt-kit/playtest-bot/bot_probe.gd`, `main.gd:208-218` | Add `MM-012_trapped_player` (`FC-RT-STUCK`); all 3 portals complete loop via real movement/inputs |
| **P1-2** | HUD `Rect2` Overlap & Clip Verifier (`RFC-03`) | `probe_runner.gd`, `MM-013_overlapping_hud_labels` | `MM-013` triggers `FC-RT-HUD-OVERLAP`; portals report `overlaps=0`, `clipped=0` |
| **P1-3** | Collision Layer/Mask & Jolt Auditor (`RFC-02`) | `static_checks.mjs`, `MM-014`, `MM-015` | `MM-014` triggers `FC-MASK-01` (with omitted default bit = `1`); `MM-015` triggers `FC-SHAPE-01` |
| **P1-4** | `float-fix` v2 (`snap_delta_y` Multi-Surface Repair) | `doubt-kit/float-fix/fixers/scene_fixer.mjs:158-181`, `cli.mjs` | Fixes `MM-009` onto desk surface (`y = 0.85`) without slamming to `y = 0` |

**Week 1 Gate (`Gate K1`):** `MM-001`..`MM-015` + `known-good/MM-GOOD-01` pass 100%, `llvmpipe` visual CI passes green, zero cheating playthrough hooks remain.

### Phase 2 — Agent MCP + 10-Repo GitHub Battle Test (Days 6–12, Week 2)
| Task ID | Deliverable | Proof / Exit Check |
|---|---|---|
| **P2-1** | `bin/wishsmith-mcp.mjs` (`stdio`, 6 tools, `<= 24 KB` cap) | JSON-RPC selftest + verified snippet in Claude Code / Antigravity / Cursor docs |
| **P2-2** | Trim Core Pipeline Bloat | Move `tailscale-runner.py`, `drive-qa-watcher.py`, `workers.example.json` -> `contrib/orchestrators/` |
| **P2-3** | **Real-World Battle Test (5–10 Third-Party Godot 4 Projects)** | Test `godot-demo-projects` (`3d/platformer`), `tps-demo`, + 8 OSS Godot 4 repos -> publish `EXTERNAL_BENCHMARK_AUDIT.md` |

**Week 2 Gate (`Gate K2`):** False-positive rate **`< 10%`** across external Godot 4 projects; if missed, freeze Phase 3 until calibrated.

### Phase 3 — CC0 `.glb` Pantry, Real Technique Kits & Web Export (Days 13–28, Weeks 3–4)
| Task ID | Deliverable | Proof / Exit Check |
|---|---|---|
| **P3-1** | 25-Asset CC0 `.glb` Starter Pantry (`assets/pantry/index.json`) | Strictly Kenney/Quaternius/KayKit CC0; every `.glb` passes bottom-pivot `(0,0,0)` & `<= 2,500` tris check |
| **P3-2** | Technique Kit 1: `voxel_builder` (`kits/voxel_kit.gd`) | Real 3D block placement/removal + ratio/area validator on Quarry Fractions |
| **P3-3** | Technique Kit 2: `creature_collector` (`kits/creature_kit.gd`) | `tall_grass` encounters + clue-based habitat token tosses + live Field Album UI |
| **P3-4** | Technique Kit 3: `cozy_village` (`kits/cozy_kit.gd`) | Physical postcard pickup -> mailbox order `1 -> 2 -> 3` -> Reading Nook furniture unlock |
| **P3-5** | Single-Threaded HTML5 Web Export + `CURRICULUM_CARD.md` | `export_presets.cfg` (`variant/thread_support=false`); headless Chromium boots `index.html` with 0 WebGL2/JS errors |

**Month 1 Gate (`Gate K3`):** All 3 Web-exported portals pass real-mechanic `bot_probe.gd`, `FC-VIS-*`, and headless Chromium WebGL2 boot.

### Phase 4 — Counsel Gate, Museum (`MM-035+`) & WishBench-QA (Days 29–60, Month 2)
| Task ID | Deliverable | Proof / Exit Check |
|---|---|---|
| **P4-1** | **Owner + Counsel Gate (`Gate K4`)** | Trademark counsel clears `Wishsmith` / `Wishsmith AI` (Classes 9, 41, 42 vs CurseForge mod); privacy counsel signs off zero-collection Web posture |
| **P4-2** | Mistake Museum Growth (`MM-001`..`MM-046` + PR Gate) | Cover all 6 defect families + `MM-GOOD-01..05`; automated PR verification workflow |
| **P4-3** | Split & Publish Standalone `WishsmithAI/wishsmith-doubt-kit` | Independent git repo, `v0.2.0` release, zero cross-repo leftovers |
| **P4-4** | **WishBench-QA v0.1** (Static GitHub Pages Leaderboard) | Reproducible harness grading `>= 3` models across 35 tasks + portals; every row links to `gatekeeper-report.json` + 4-panel PNG |

### Phase 5 — Homeschool Family Beta & Community Sustainability (Days 61–90, Month 3)
| Task ID | Deliverable | Proof / Exit Check |
|---|---|---|
| **P5-1** | Zero-Login Web Beta (10–20 Homeschool Families) | Static GitHub Pages links played on laptops/Chromebooks/iPads; qualitative parent feedback (zero in-app tracking) |
| **P5-2** | Agent Integration Recipes | Tested pairings for Claude Code, Codex, Cursor, and `shin-godot-mcp` |
| **P5-3** | **90-Day Go / Pivot Review (`Gate K5`)** | Require `>= 70%` unassisted 10–15 min kid completion AND active external GitHub developer pull |

---

## 4. `$0` Cost, CI Storage & Hardware Budget

| Resource Line | Budget / Tier | Capacity & Margin (`VERIFIED` Limits / `ESTIMATE` Usage) |
|---|---|---|
| **Local Workstation** | Existing laptop (`\$0`) | ~2 GB disk for Godot 4.4.1 + `.godot` caches + `.wishsmith-cache/external_eval/` + CC0 `.glb` pantry (`ESTIMATE`) |
| **CI Compute (`ubuntu-latest`)** | GitHub Actions Public Repo (`\$0`) | Free for public open-source repos; `~3–6 min/run` (`ESTIMATE`) including `xvfb-run` + `llvmpipe` visual job |
| **CI Binary & Template Cache** | GitHub Actions Cache (`\$0`) | Godot Linux binary (~60 MB) + stripped Web/Linux export templates (`~150–250 MB` `ESTIMATE` vs **10 GB/repo limit**) |
| **Hosting & Leaderboard** | GitHub Pages (`\$0`) | Serves static single-threaded Web portals (`index.html` + `.wasm`/`.pck`, ~25 MB/portal `ESTIMATE`) & `WishBench-QA` JSON/HTML |
| **Visual QA (`RFC-04`)** | In-Godot GDScript (`\$0`) | `FC-VIS-BLOWOUT` / `FC-VIS-FLAT` run locally in `< 15 ms` with **zero VLM API tokens** |
| **External Cash Outlay** | **1–2 Hr Legal Counsel (`Gate K4`)** | Trademark search (`Wishsmith` vs CurseForge mod) + COPPA zero-collection review — **sole cash gate before public launch** |

---

## 5. Comprehensive Risk Register

| Risk | Likelihood | Impact | Concrete Mitigation | Hard Stop / Trigger |
|---|---|---|---|---|
| **1. CurseForge `Wishsmith` Mod Trademark Conflict** | Medium | High | Avoid Minecraft branding; run attorney search Classes 9/41/42 at `Gate K4` before public promo | Counsel flags collision -> rebrand repo/domain before `v0.2.0` push |
| **2. High False Positives on External Godot 4 Repos** | High (if uncalibrated) | Critical | Phase 2 10-repo calibration, XZ support check, animated rig stabilization, slope tolerance, `known-good/` suite | **Gate K2:** FP `>= 10%` freezes Phase 3 immediately |
| **3. Mesa `llvmpipe` vs. GPU Rendering Drift** | Medium | Medium | Never run byte-exact PNG pixel diffs in CI; enforce structural `FC-VIS-BLOWOUT` / `FC-VIS-FLAT` gates | Inspect CI artifact contact sheets on every pipeline tweak |
| **4. Reskinned Quiz Rejection by Kids/Parents** | High (in v0.1) | High | Phase 3 replaces kiosks with live `voxel_kit`, `creature_kit`, `cozy_kit` + 25 CC0 `.glb` models | **Gate K3:** Block Web distribution until real mechanics pass `bot_probe.gd` |
| **5. Mobile Safari / Chromebook WebGL2 Audio Quirks** | Medium | Medium | Single-threaded `variant/thread_support=false`, `gl_compatibility`, short WAV/OGG cues, unlock audio on first tap | Add WebGL2 smoke check + manual iPad/Chromebook sanity playtest in P3/P5 |
| **6. Accidental Non-CC0 Asset Contamination** | Low | High | Whitelist only verified CC0 packs (Kenney/Quaternius/KayKit); require SPDX `CC0-1.0` in `assets/pantry/index.json` | Reject any `.glb` missing verified CC0 provenance |
| **7. Windows `MAX_PATH` Shader-Cache Failure** | High (verified!) | High | Enforce `< 100`-char `APPDATA` in `godot_runtime_check.mjs:24-28` & `build-and-verify.sh` + add `MM-050` guard | `FC-VIS-FLAT` immediately catches any recurrence |
| **8. Kids Struggle Without Unassisted Onboarding** | Medium | High | Visual diegetic beacons + 1-card controls + parent `CURRICULUM_CARD.md` | **Gate K5:** `< 70%` unassisted completion triggers UX simplification or pivot to QA tool |

---

## 6. Immediate Owner Decision Queue

1. **Tomorrow Morning (Before Block 1):** Confirm **Doubt Kit v2 (`P0` -> `P1` -> `P2` + 10-repo `< 10%` FP gate)** takes priority ahead of Phase 3 portal content. *(Recommended: Yes)*
2. **Week 2 Cleanup (`P2-2`):** Approve moving `tailscale-runner.py` & `drive-qa-watcher.py` out of `pipeline/` into `contrib/orchestrators/`. *(Recommended: Yes)*
3. **Month 1 Target (`P3`):** Confirm **single-threaded HTML5 Web (`index.html`)** + 25-model **CC0-only** `.glb` starter pantry as primary family delivery. *(Recommended: Yes)*
