# Paper 02: Spatial Physics, Input-Bot Playtesting, and Visual QA Architecture (Doubt Kit v2)

- **Project:** Wishsmith AI (`wishsmithai.ai` · `WishsmithAI/wishsmith-doubt-kit`)
- **Date:** 2026-12-04 (Round 4 Hardened Spec)
- **Status:** Engineering RFCs (`RFC-01` through `RFC-06`)
- **Target Engine:** Godot `4.4.1-stable` (`gl_compatibility` / `forward_plus`)

---

## 1. End-to-End Verification Pipeline

Doubt Kit v2 eliminates flat-world heuristics, blind PNG-header checks, and stubbed playthrough callbacks. Every check below executes cleanly in both **compiled recipe projects** and **arbitrary third-party Godot 4.4+ projects**.

```mermaid
flowchart TD
    A["Input: Any Godot 4.4+ Project or Recipe"] --> B["Tier 1: Static Checks (Node, <100ms)<br/>RES-01, GD-01, XZ-AABB Support, MASK-01, SHAPE-01, JOLT-01"]
    B -->|Errors| C["float-fix v2 (--apply)<br/>GD3->4 + Static Support + snap_delta_y Repair"]
    B -->|Clean| D["Tier 2: Headless Godot 4.4.1 Runtime<br/>RFC-01 5-Ray Raycast + RFC-03 Input Bot + HUD Rect2"]
    C --> D
    D -->|snap_delta_y emitted| C
    D -->|Clean| E["Tier 3: Visual Contact Sheet + Pixel Sanity<br/>Local Window or Xvfb + Mesa llvmpipe (opengl3)"]
    E -->|FC-VIS-BLOWOUT / FC-VIS-FLAT| F["Auto-Fail + Contact Sheet Artifact Upload"]
    E -->|Clean| G["RFC-06 Gatekeeper 6-Axis Score + Dual Mistake Museum"]
    G -->|PASS| H["Verified Build Artifact + probe_report.json v2"]
```

---

## 2. RFC-01: 5-Ray Support-Surface Raycast Grounding & Static/Runtime Reconciliation

### 2.1 Problem Statement
In v0.1 (`doubt-kit/float-check/checks/probe_runner.gd:161-177` and `doubt-kit/float-check/checks/static_checks.mjs:320-336`), grounding checks compare an entity's world `bottom_y` against a single scalar `ground_y`. On hills, stairs, bridges, or indoor rooms (e.g., a lamp resting on a desk at `y = 0.85 m`), v0.1 raises false positives and `doubt-kit/float-fix/fixers/scene_fixer.mjs:168` slams the prop down to `y = 0`.

### 2.2 Godot 4.4.1 5-Ray Raycast & Animated-Rig Reference Implementation
Inside `doubt-kit/float-check/checks/probe_runner.gd` (executed after 12 `_physics_process` ticks so static bodies and transforms settle):

```gdscript
const RAY_DEPTH_M: float = 50.0
const CORNER_INSET: float = 0.80
const MAX_SLOPE_ALLOWANCE_M: float = 0.35

func _collect_exclude_rids(node: Node, out_rids: Array[RID]) -> void:
	if node is CollisionObject3D:
		out_rids.append((node as CollisionObject3D).get_rid())
	for child in node.get_children():
		_collect_exclude_rids(child, out_rids)

func _has_animated_rig(node: Node) -> bool:
	if node is Skeleton3D or node is AnimationPlayer:
		return true
	for child in node.get_children():
		if _has_animated_rig(child):
			return true
	return false

func _entity_support_box(node: Node3D) -> Dictionary:
	# Stabilize animated rigs using CollisionShape3D bottom when present
	if _has_animated_rig(node):
		for child in node.get_children():
			if child is CollisionShape3D and (child as CollisionShape3D).shape != null:
				var cs: CollisionShape3D = child as CollisionShape3D
				var y_bot: float = cs.global_position.y
				if cs.shape is CapsuleShape3D:
					y_bot -= (cs.shape as CapsuleShape3D).height * 0.5
				elif cs.shape is BoxShape3D:
					y_bot -= ((cs.shape as BoxShape3D).size.y * 0.5)
				return {"has": true, "aabb": AABB(Vector3(node.global_position.x - 0.3, y_bot, node.global_position.z - 0.3), Vector3(0.6, 1.0, 0.6))}
	var box: Dictionary = {"has": false}
	_collect_entity_aabb(node, box)
	return box

func _sample_support_rays(space: PhysicsDirectSpaceState3D, aabb: AABB, exclude_rids: Array[RID]) -> Dictionary:
	var cx: float = aabb.position.x + aabb.size.x * 0.5
	var cz: float = aabb.position.z + aabb.size.z * 0.5
	var hx: float = maxf(0.05, aabb.size.x * 0.5 * CORNER_INSET)
	var hz: float = maxf(0.05, aabb.size.z * 0.5 * CORNER_INSET)
	var y_start: float = aabb.position.y + 0.05
	var offsets: Array[Vector2] = [
		Vector2(0.0, 0.0),
		Vector2(-hx, -hz), Vector2(hx, -hz),
		Vector2(-hx, hz), Vector2(hx, hz),
	]
	var best_hit: Dictionary = {}
	var best_y: float = -INF
	for off in offsets:
		var from_p: Vector3 = Vector3(cx + off.x, y_start, cz + off.y)
		var to_p: Vector3 = Vector3(from_p.x, aabb.position.y - RAY_DEPTH_M, from_p.z)
		var q: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(from_p, to_p, 0xFFFFFFFF, exclude_rids)
		q.hit_from_inside = true
		var hit: Dictionary = space.intersect_ray(q)
		if not hit.is_empty():
			var hp: Vector3 = hit["position"] as Vector3
			if hp.y > best_y:
				best_y = hp.y
				best_hit = hit
	return best_hit
```

### 2.3 Slope Tolerance & Finding Emission
Using `best_hit` (if non-empty):
- `support_y = (best_hit["position"] as Vector3).y`
- `gap_m = aabb.position.y - support_y`
- `slope_rad = acos(clampf((best_hit["normal"] as Vector3).dot(Vector3.UP), -1.0, 1.0))`
- `slope_allowance = minf(MAX_SLOPE_ALLOWANCE_M, tan(minf(slope_rad, deg_to_rad(45.0))) * maxf(hx, hz) * 0.5)`

| Condition | Code | Emitted Repair Telemetry |
|---|---|---|
| Zero hits across all 5 rays (unless `allow_float`) | `FC-RT-FLOAT` | `reason: "no_support_below"`, `node_path` |
| `gap_m > 0.08 + slope_allowance` | `FC-RT-FLOAT` | `snap_delta_y: -gap_m`, `support_node`, `support_y`, `slope_deg` |
| `gap_m < -(0.10 + slope_allowance)` (unless `allow_buried`) | `FC-RT-SUNK` | `snap_delta_y: -gap_m`, `support_node`, `support_y`, `slope_deg` |
| Within tolerance | Pass | No finding emitted |

### 2.4 Static vs. Runtime Handoff (Resolves Round 4 Audit Defect 2)
Upgrading `probe_runner.gd` alone would still fail valid elevated props because `static_checks.mjs:330` runs first and rejects any `.tscn` `MeshInstance3D` above `ground_y + 0.15`. We reconcile static, runtime, and repair across three files:
1. **Static XZ-AABB Support Check (`doubt-kit/float-check/checks/static_checks.mjs:320-336`):** Before flagging `FC-FLOAT-01` on a `.tscn` node, build a list of sibling/ancestor `BoxMesh`/`PlaneMesh`/`StaticBody3D` XZ footprints and top-Y values in the same scene. Only check vs. `groundY` if no static support footprint overlaps the node's `(x, z)` center within `±0.25 m`; otherwise validate against that supporter's `top_y`. Result: floating boxes over empty void (`MM-001`) still fail `--tier fast`, while a lamp on a table (`MM-GOOD-01`) passes `--tier fast`.
2. **Runtime Authority Deduplication (`doubt-kit/float-check/cli.mjs:7-26`):** On `--tier full` or `--tier visual`, `probe_runner.gd`'s 5-ray physics raycast is authoritative for `.tscn` grounding; filter out superseded static `FC-FLOAT-01` findings whose `nodePath` already passed 5-ray runtime verification (preserving `FC-FLOAT-01` on `data/recipe_baked.json`).
3. **`snap_delta_y`-First Multi-Surface Repair (`doubt-kit/float-fix/fixers/scene_fixer.mjs:158-181`):** If `runtimeProbeReport?.findings` supplies `{ nodePath, snap_delta_y }` for a `.tscn` node, adjust that node's local `Y` by `snap_delta_y` directly (`localY += snap_delta_y`) rather than computing `groundY + halfH - parentWorldY`.

### 2.5 Exact `probe_report.json` v2 Schema
```json
{
  "schema": "wishsmith.probe_report/2",
  "ok": false,
  "findings": [
    {
      "severity": "error",
      "code": "FC-RT-FLOAT",
      "node_path": "TableLamp",
      "detail": "Entity 'TableLamp' gap_m=0.55 above 'DeskTop'",
      "snap_delta_y": -0.55,
      "support_node": "DeskTop",
      "support_y": 0.85,
      "slope_deg": 0.0
    }
  ],
  "stats": {
    "cameras": 1,
    "collision_objects": 6,
    "entities_checked": 4,
    "raycast_samples": 20,
    "bot_playtest": { "executed": true, "net_displacement_m": 4.82, "stations_completed": 3 },
    "hud_audit": { "controls_checked": 9, "overlaps": 0, "clipped": 0 },
    "pixel_sanity": {
      "enabled": true,
      "blowout_fraction": 0.02,
      "dark_fraction": 0.05,
      "low_sat_fraction": 0.18,
      "histogram_bins": 13
    }
  }
}
```

---

## 3. RFC-02: Collision Layer/Mask Reachability Graph & Jolt Auditor

GameCraft-Bench shows LLMs routinely break physics silently via mismatched bitmasks and Jolt incompatibility:
1. **Godot Default Bit Rule (`static_checks.mjs`):** When `.tscn` omits `collision_layer` or `collision_mask`, Godot 4 defaults both to integer bitmask `1` (Layer 1). Parsers MUST treat missing properties as `1`, never `0`.
2. **`FC-MASK-01` (Layer/Mask Desync):**
   - For every `CharacterBody3D` / `RigidBody3D`, compute `(body.collision_mask & floor.collision_layer)` across all terrain/floor `StaticBody3D`s. If `0`, emit error `FC-MASK-01`.
   - For every non-empty `Area3D` trigger/portal, verify `(area.collision_mask & player.collision_layer) != 0`; else emit error `FC-MASK-01`.
3. **`FC-SHAPE-01` (Concave Dynamic Collider):** Flag any `RigidBody3D` or `CharacterBody3D` owning a `ConcavePolygonShape3D` (unstable/ignored for moving bodies in both GodotPhysics and Jolt).
4. **`FC-JOLT-01` (Jolt `Area3D` Static Overlap Divergence):** Inspect `project.godot` for `physics/3d/physics_engine="Jolt Physics"`. If active AND the scene contains `Area3D` overlapping static bodies while `physics/jolt_physics_3d/simulation/areas_detect_static_bodies` is not `true`, emit `FC-JOLT-01`.

---

## 4. RFC-03: Real `InputEventAction` Playtest Bot & Semantic HUD `Rect2` Verifier

### 4.1 Deleting the Cheating Playthrough
`recipes/compiler/gd_templates/main.gd:208-218` currently ships `wishsmith_simulate_playthrough()`, which calls `_on_station_answered()` directly without moving the player. This creates fake `100/100 PASS` scores even when the player spawns stuck inside a wall. **Action:** Remove `wishsmith_simulate_playthrough()` in Phase 1 and drive the live game exclusively via `doubt-kit/playtest-bot/bot_probe.gd`.

### 4.2 Bot Contract & Deterministic State Machine
Compiled recipes AND third-party projects can optionally include `wishsmith_bot_contract.json` (with auto-discovery fallback for `Station_*` / `Area3D` / `CharacterBody3D`):

```json
{
  "schema": "wishsmith.bot_contract/1",
  "move_actions": { "forward": "move_forward", "back": "move_back", "left": "move_left", "right": "move_right" },
  "interact_action": "interact",
  "choice_actions": ["choice_1", "choice_2", "choice_3"],
  "min_displacement_m": 0.20,
  "max_ticks_per_target": 180
}
```

State machine executed inside `_physics_process`:
`BOOT -> DISCOVER_TARGETS -> STEER_INPUT_EVENT (Input.parse_input_event) -> CHECK_DISPLACEMENT (>= 0.20 m after 60 ticks else FC-RT-STUCK) -> SEND_INTERACT -> VERIFY_UI_OR_PROGRESS (else FC-RT-INTERACT / FC-RT-LOOP) -> COMPLETE`.

### 4.3 Automated HUD `Rect2` Overlap & Clip Gate
Inspired by `gua-project/gua`'s semantic UI tree:
- Traverse every visible leaf `Control` inside `CanvasLayer`s (`Label`, `Button`, `RichTextLabel`, `TextureRect`), intentionally skipping pure container panels (`PanelContainer`, `MarginContainer`, `VBoxContainer`, `HBoxContainer`).
- **`FC-RT-HUD-CLIP`:** Any leaf `get_global_rect()` extending outside `get_viewport_rect()` by `> 2.0 px`.
- **`FC-RT-HUD-OVERLAP`:** Any two unrelated sibling/non-ancestor visible leaf controls whose intersection `a.intersection(b)` has `area > 16.0 px²`.

---

## 5. RFC-04: `$0` Deterministic Visual Sanity Gate & 4-Panel Contact Sheet

During v0.1 testing, Windows `shader_cache` truncation turned the world flat grey and `#D8CBB8` plaza albedo clipped near-white under ACES + DirectionalLight3D (`world_builder.gd:75`) while Gatekeeper scored `100/100 PASS`. RFC-04 catches both deterministically inside Godot in `< 15 ms` (`ESTIMATE`) with zero VLM API fees:

```gdscript
func _analyze_visual_sanity(img: Image) -> Dictionary:
	var small: Image = img.duplicate()
	small.resize(320, 180, Image.INTERPOLATE_BILINEAR)
	var y_min: int = int(180 * 0.14) # Skip top/bottom 14% HUD bands
	var y_max: int = int(180 * 0.86)
	var total: int = 0
	var over_lum: int = 0
	var dark_lum: int = 0
	var low_sat: int = 0
	var bins: PackedInt32Array = PackedInt32Array()
	bins.resize(16)
	for y in range(y_min, y_max):
		for x in range(320):
			var c: Color = small.get_pixel(x, y)
			var lum: float = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
			var chroma: float = maxf(c.r, maxf(c.g, c.b)) - minf(c.r, minf(c.g, c.b))
			if lum > 0.94: over_lum += 1
			if lum < 0.07: dark_lum += 1
			if chroma < 0.04: low_sat += 1
			var b: int = clampi(int(lum * 15.999), 0, 15)
			bins[b] += 1
			total += 1
	var occupied: int = 0
	for cnt in bins:
		if float(cnt) / float(maxi(1, total)) > 0.01:
			occupied += 1
	return {
		"blowout_fraction": float(over_lum) / float(maxi(1, total)),
		"dark_fraction": float(dark_lum) / float(maxi(1, total)),
		"low_sat_fraction": float(low_sat) / float(maxi(1, total)),
		"histogram_bins": occupied,
	}
```

- **`FC-VIS-BLOWOUT`:** Trigger if `blowout_fraction > 0.30` OR `dark_fraction > 0.70`.
- **`FC-VIS-FLAT`:** Trigger if `low_sat_fraction > 0.85` AND `histogram_bins <= 3` (immediately flags failed GLES3 shaders!).
- **2×2 Contact Sheet Compositor (`1280×720`):** Capture 4 `640×360` views (**1. Spawn 3rd-Person**, **2. Bird's-Eye `y=+14 m`, `-45°`**, **3. Nearest Station Close-Up**, **4. Interior Room / Active Modal**) and composite with `sheet.blit_rect(panel, Rect2i(0, 0, 640, 360), Vector2i(px, py))`.
- **Portal Template Fixes Applied in Day 1 Block 3:** Change `world_builder.gd:75` `PlazaPad` color from `#D8CBB8` to matte `#8E8374` (`roughness = 0.95`) and `world_builder.gd:198-201` `StationTitle` `Label3D` to `position.y = 2.85`, `pixel_size = 0.0065`, `no_depth_test = false` so text stays crisp without overlapping background landmarks.

---

## 6. RFC-05: Free GitHub Actions Software-GPU Visual CI & `MAX_PATH` Guard

Godot's `--headless` driver skips rendering framebuffers (`VERIFIED`). Free `ubuntu-latest` GitHub Actions runners produce real 3D contact sheets via Mesa software OpenGL 3:

```yaml
- name: Install Xvfb & Mesa llvmpipe
  run: sudo apt-get update && sudo apt-get install -y xvfb libgl1-mesa-dri libglx-mesa0

- name: Visual Contact Sheet & Pixel Sanity CI
  env:
    GODOT: ${{ github.workspace }}/.godot-ci-bin/Godot_v4.4.1-stable_linux.x86_64
  run: |
    for recipe in recipes/templates/homeschool-portals/*.recipe.json; do
      name="$(basename "$recipe" .recipe.json)"
      xvfb-run --auto-servernum --server-args="-screen 0 1280x720x24" \
        env GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 \
        "${GODOT}" --rendering-driver opengl3 --version >/dev/null
      xvfb-run --auto-servernum --server-args="-screen 0 1280x720x24" \
        env GALLIUM_DRIVER=llvmpipe LIBGL_ALWAYS_SOFTWARE=1 \
        bash ./pipeline/build-and-verify.sh \
          --recipe "$recipe" --out "./build/${name}" --tier visual \
          --godot "$GODOT" --screenshot "./build/${name}_contact.png" --no-cache
    done
```
*(In implementation, `godot_runtime_check.mjs` injects `--rendering-driver opengl3` automatically when `tier === 'visual'`.)*

- **Calibration Policy:** Never compare `llvmpipe` PNG bytes against Windows hardware GPU baselines (shadow PCF and AA rounding differ slightly); enforce structural `FC-VIS-BLOWOUT` & `FC-VIS-FLAT` thresholds.
- **Windows `MAX_PATH` Guard (`VERIFIED`):** Keep isolated `APPDATA` short (`< 100` chars, as implemented in `godot_runtime_check.mjs:24-28`) so `Godot\shader_cache\GLES3\<hash>` never fails `CreateFile`.

---

## 7. RFC-06: Gatekeeper 6-Axis Scoring Upgrade (`doubt-kit/gatekeeper/scoring.mjs`)

Current `scoring.mjs:14-27` only has 5 axes and drops visual, shader, mask, shape, and `FC-RT-SUNK` error codes. Replace `computeScores()` mapping with **6 explicit axes** so **every** error code reduces its matching axis score:

| Axis | Mapped Error Code Prefixes / Exact Codes | Penalty / Error |
|---|---|---|
| `structural` | `FC-PROJ-*`, `FC-RES-*`, `FC-ASSET-*`, recipe errors | `-35` (`-25` per recipe error) |
| `geometry_grounding` | `FC-FLOAT-*`, `FC-SCALE-*`, `FC-CAM-*`, `FC-RT-FLOAT`, `FC-RT-SUNK`, `FC-RT-SCALE`, `FC-RT-CAM` | `-25` |
| `physics_collision` | `FC-PHYS-*`, `FC-MASK-*`, `FC-SHAPE-*`, `FC-JOLT-*`, `FC-SLIDE-*`, `FC-RT-COLLIDER`, `FC-RT-FALL` | `-30` |
| `script_safety` | `FC-GD-*`, `RC-NC-*`, `RC-KS-*` | `-40` |
| `runtime_playability` | `FC-RT-LOAD`, `FC-RT-EXEC`, `FC-RT-ERR`, `FC-RT-PROBE`, `FC-RT-STUCK`, `FC-RT-INTERACT`, `FC-RT-LOOP` (and museum failure `-50`) | `-40` |
| `visual_sanity` | `FC-VIS-*`, `FC-SHADER-*`, `FC-RT-VISUAL`, `FC-RT-HUD-OVERLAP`, `FC-RT-HUD-CLIP` | `-35` |

Invariant: Any non-empty error list keeps `verdict = 'BLOCK'` and drops `overall < 100`.
