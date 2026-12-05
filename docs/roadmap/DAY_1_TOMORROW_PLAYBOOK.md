# Day 1 Tomorrow Playbook (Phase 0 Execution Card)

- **Scope:** Phase 0 (`P0-1` through `P0-5`, ~5.5 hours total `ESTIMATE`) — fixes every v0.1 blind spot exposed during Day 0 verification and the Round 4 live-code audit.
- **Prerequisites:** Node 18+, Godot `4.4.1-stable` console binary, Git Bash, short isolated `APPDATA` (`< 100` chars).
- **Governing Technical Specs:** [Paper 02 (RFC-01, RFC-04, RFC-05, RFC-06)](../research/PAPER_02_SPATIAL_PHYSICS_AND_VISUAL_QA_ARCHITECTURE.md) · [Paper 04 §2.1 (Dual-Suite Museum)](../research/PAPER_04_AGENT_DISTRIBUTION_MCP_AND_WISHBENCH.md) · [90-Day Roadmap](./MASTER_ROADMAP_90_DAY.md)

---

## 0. Environment Bootstrap & Morning Decisions

### Shell Setup (Keep `APPDATA` Short to Prevent Windows `MAX_PATH` Shader Greyouts)
Run from the `wishsmith-doubt-kit` root in Git Bash (or PowerShell equivalent):

```bash
export GODOT="/path/to/Godot_v4.4.1-stable_win64_console.exe"
export APPDATA="/tmp/ws-godot-appdata"
mkdir -p "$APPDATA"

# Sanity check baseline before editing
node ./bin/wishsmith.mjs museum-test --godot "$GODOT"
```

### Morning Decisions (3 Quick Owner Yes/No Checks)
1. Prioritize **Doubt Kit v2 (`P0` -> `P1` -> `P2` + 10-repo `< 10%` FP gate)** ahead of Phase 3 portal expansion? *(Recommended: Yes)*
2. Approve moving `tailscale-runner.py` & `drive-qa-watcher.py` into `contrib/orchestrators/` in Week 2 (`P2-2`)? *(Recommended: Yes)*
3. Confirm single-threaded **HTML5 Web (`index.html`)** + 25-model **CC0-only** `.glb` starter pantry as the Month 1 family target? *(Recommended: Yes)*

---

## Block 1 (2 Hours `ESTIMATE` — `P0-1`): 5-Ray Support Raycast + Static/Runtime Handoff + `known-good/` Suite

**Important Audit Fix:** Do NOT edit `probe_runner.gd` alone or put PASS fixtures inside `known-failures/`. Wire all four files together per `RFC-01 §2.4` and `Paper 04 §2.1`:

1. **`doubt-kit/float-check/checks/probe_runner.gd:161-177` (Runtime 5-Ray Oracle):**
   - Replace the flat `ground_y` AABB comparison with `get_root().world_3d.direct_space_state.intersect_ray(PhysicsRayQueryParameters3D.create(...))` across 5 downward rays (center + 4 `0.80`-inset bottom corners) excluding descendant `CollisionObject3D` `Array[RID]`s via `get_rid()`.
   - Add slope allowance (`slope_allowance = minf(0.35, tan(minf(slope_rad, deg_to_rad(45.0))) * maxf(hx, hz) * 0.5)`) and animated-rig `CollisionShape3D` base stabilization.
   - Emit `snap_delta_y`, `support_node`, `support_y`, and `slope_deg` inside `probe_report.json`.
2. **`doubt-kit/float-check/checks/static_checks.mjs:320-336` (Static XZ-AABB Support Check):**
   - Check each `.tscn` `MeshInstance3D` against any overlapping static `BoxMesh`/`PlaneMesh`/`StaticBody3D` top face directly below its `(x, z)` footprint before falling back to `groundY`.
3. **`doubt-kit/float-check/cli.mjs:7-26` (Runtime Authority Dedupe):**
   - On `--tier full` or `--tier visual`, let `probe_runner.gd`'s 5-ray finding supersede any static `.tscn` `FC-FLOAT-01` guess for the same `nodePath` (keeping `data/recipe_baked.json` checks intact).
4. **`mistake-museum/run_museum.mjs:52-81` (`known-good/` Support):**
   - Add scanning for `mistake-museum/known-good/` (each case declares `expectPass: true`, `tier: "full"|"fast"`, asserting `ok === true` and `findings.length === 0`).
5. **Add Day 1 Grounding Fixtures:**
   - `mistake-museum/known-good/MM-GOOD-01_lamp_on_table/` — desk at `y=0` (top `y=0.85`), lamp resting cleanly at `y=0.85` -> **MUST PASS `--tier fast` AND `--tier full` (0 findings!)**.
   - `mistake-museum/known-failures/MM-009_floating_above_table/` — lamp hovering at `y=1.40` above desk -> **MUST FAIL** with `FC-RT-FLOAT` and `snap_delta_y ≈ -0.55`.

```bash
node ./bin/wishsmith.mjs museum-test --godot "$GODOT"
```

---

## Block 2 (1.5 Hours `ESTIMATE` — `P0-2`, `P0-3`): `$0` Pixel Sanity, 4-Panel Contact Sheet & 6-Axis Gatekeeper

1. **`doubt-kit/float-check/checks/probe_runner.gd` & `godot_runtime_check.mjs` (`RFC-04`):**
   - Inject `--rendering-driver opengl3` automatically when `tier === 'visual'`.
   - On `--tier visual`, capture 4 `640×360` views (**Spawn**, **Bird's-Eye `-45°`**, **Nearest Station**, **Interior Room**) and composite into one `1280×720` `2×2` contact sheet PNG via `Image.blit_rect()`.
   - Run `_analyze_visual_sanity()` on the `320×180` downsampled central 3D band (`14%`–`86%` height):
     - Emit `FC-VIS-BLOWOUT` when `> 30%` pixels exceed `L > 0.94` or `> 70%` fall below `L < 0.07`.
     - Emit `FC-VIS-FLAT` when `low_sat_fraction > 0.85` AND occupied 16-bin histogram bins `<= 3`.
2. **`doubt-kit/gatekeeper/scoring.mjs:1-45` (`RFC-06`):**
   - Add the 6th scoring axis **`visual_sanity`** (`FC-VIS-*`, `FC-SHADER-*`, `FC-RT-VISUAL`, `FC-RT-HUD-*` -> `-35`).
   - Route `FC-MASK-*`, `FC-SHAPE-*`, `FC-JOLT-*`, `FC-SLIDE-*` -> `physics_collision` and `FC-RT-SUNK` -> `geometry_grounding` so visual/mask defects always lower `overall` below `100`.
3. **Add Visual Regression Cases:**
   - `mistake-museum/known-failures/MM-010_blown_out_plaza/` -> **MUST FAIL** `FC-VIS-BLOWOUT` (`--tier visual`).
   - `mistake-museum/known-failures/MM-011_flat_grey_shader/` -> **MUST FAIL** `FC-VIS-FLAT` (`--tier visual`).

```bash
node ./bin/wishsmith.mjs check ./mistake-museum/known-failures/MM-011_flat_grey_shader --tier visual --godot "$GODOT" --json
```

---

## Block 3 (1 Hour `ESTIMATE` — `P0-4`): Fix Stone Plaza Glare & Label Overlap Across All 3 Portals

1. **`recipes/compiler/gd_templates/world_builder.gd:75`:**
   - Darken `PlazaPad` albedo from `#D8CBB8` to matte warm stone `#8E8374` (`roughness = 0.95`, `metallic = 0.0`) so ACES + DirectionalLight3D retains clear stone texture without whiteout clipping.
2. **`recipes/compiler/gd_templates/world_builder.gd:198-201`:**
   - Set `StationTitle` `Label3D` to `position = Vector3(0.0, 2.85, 0.0)`, `pixel_size = 0.0065`, `no_depth_test = false` so floating titles stay legible and cleanly occluded behind foreground props.
3. **Re-compile & Visually Verify All 3 Homeschool Portals:**

```bash
for r in voxel_fractions_quarry critter_biology_meadow willow_creek_reading_town; do
  bash ./pipeline/build-and-verify.sh \
    --recipe "./recipes/templates/homeschool-portals/${r}.recipe.json" \
    --out "./build/${r}" \
    --tier visual \
    --godot "$GODOT" \
    --screenshot "./build/${r}_contact.png" \
    --no-cache
done
```

Open and visually inspect all three `./build/*_contact.png` 4-panel sheets directly before moving to Block 4.

---

## Block 4 (1 Hour `ESTIMATE` — `P0-5`): Software-GPU `xvfb-run` + `Mesa llvmpipe` Visual CI

1. **`.github/workflows/doubt-kit-ci.yml`:**
   - Install `xvfb libgl1-mesa-dri libglx-mesa0` inside `godot-runtime-gate`.
   - Upgrade the portal CI loop (or add a dedicated visual matrix step) to run `--tier visual` inside `xvfb-run --auto-servernum --server-args="-screen 0 1280x720x24" env GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 ... --no-cache`.
   - Upload `./build/*_contact.png` via `actions/upload-artifact@v4` so every PR includes clickable visual proof.

---

## End-of-Day Acceptance Checklist (Do Not Call Day 1 Done Until All 4 Pass)

1. `npm run validate:templates` -> `3/3` recipes pass.
2. `node ./bin/wishsmith.mjs museum-test --godot "$GODOT"` -> `MM-001`..`MM-011` (`known-failures/`) AND `MM-GOOD-01` (`known-good/`) pass `100%` (`failed=0`).
3. All 3 portal `*_contact.png` 4-panel images pass `FC-VIS-BLOWOUT` / `FC-VIS-FLAT` with `GATEKEEPER verdict=PASS overall=100` AND human visual inspection confirms warm readable plazas and non-overlapping `StationTitle` labels.
4. Decoupling check passes (`hits=0`) and changes are cleanly committed on git.
