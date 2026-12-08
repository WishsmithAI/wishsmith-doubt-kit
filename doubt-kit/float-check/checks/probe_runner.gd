# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
extends SceneTree

const RAY_DEPTH_M: float = 50.0
const CORNER_INSET: float = 0.80
const MAX_SLOPE_ALLOWANCE_M: float = 0.35

var _probe_out_path: String = ""
var _screenshot_path: String = ""
var _instance: Node = null
var _phys_frames: int = 0
var _proc_frames: int = 0
var _vis_stage: int = 0
var _phase: String = "boot"
var _ground_y: float = 0.0
var _panels: Array = [null, null, null, null]
var _probe_cam: Camera3D = null
var _orig_cam: Camera3D = null
var _saved_town_vis: bool = true
var _saved_room_vis: bool = false
var _toggled_room: bool = false
var _bot: RefCounted = null
var _hud_seen_keys: Dictionary = {}
var _initial_cb_y: Dictionary = {}
var _total_world_colliders: int = 0
var _min_world_y: float = 0.0
var _findings: Array = []
var _stats: Dictionary = {}

func _initialize() -> void:
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--wishsmith-probe-out="):
			_probe_out_path = a.substr("--wishsmith-probe-out=".length())
		elif a.begins_with("--wishsmith-screenshot="):
			_screenshot_path = a.substr("--wishsmith-screenshot=".length())

	var main_scene_path: String = str(ProjectSettings.get_setting("application/run/main_scene", ""))
	if main_scene_path == "" or not ResourceLoader.exists(main_scene_path):
		_write_and_quit([{"severity": "error", "code": "FC-RT-LOAD", "detail": "main_scene missing: " + main_scene_path}], {})
		return

	var packed: Resource = ResourceLoader.load(main_scene_path)
	if packed == null or not (packed is PackedScene):
		_write_and_quit([{"severity": "error", "code": "FC-RT-LOAD", "detail": "failed to load PackedScene: " + main_scene_path}], {})
		return

	var vw: int = int(ProjectSettings.get_setting("display/window/size/viewport_width", 1280))
	var vh: int = int(ProjectSettings.get_setting("display/window/size/viewport_height", 720))
	if get_root().size.x < 320 or get_root().size.y < 240:
		get_root().size = Vector2i(maxi(vw, 640), maxi(vh, 480))

	_instance = (packed as PackedScene).instantiate()
	packed = null
	get_root().add_child(_instance)
	_phase = "physics"

func _physics_process(_delta: float) -> bool:
	if _phase == "bot":
		if _bot == null or _bot.step_physics(_findings):
			if _bot != null:
				var bs: Dictionary = _bot.get("stats") as Dictionary
				_stats["bot_playtest"] = bs
				var st_tot: int = int(bs.get("stations_total", 0))
				var st_done: int = int(bs.get("stations_completed", 0))
				if st_tot > 0:
					_stats["playthrough_ok"] = (st_done == st_tot)
				else:
					_stats["playthrough_ok"] = true
			_advance_after_bot()
		return false

	if _phase != "physics":
		return false
	_phys_frames += 1
	if _phys_frames == 1:
		_initial_cb_y = {}
		_record_initial_bodies(_instance)
	if _phys_frames < 24:
		return false

	var ground_y: float = _detect_ground_y()
	_ground_y = ground_y
	_total_world_colliders = 0
	_min_world_y = ground_y
	_prescan_scene(_instance)
	_findings = []
	_hud_seen_keys = {}
	_stats = {
		"schema": "wishsmith.probe_report/2",
		"ground_y": ground_y,
		"cameras": 0,
		"collision_objects": 0,
		"entities_checked": 0,
		"raycast_samples": 0,
		"playthrough_ok": false,
		"hud_audit": {"controls_checked": 0, "overlaps": 0, "clipped": 0},
		"bot_playtest": {"executed": false, "reason": "not_run", "net_displacement_m": 0.0, "stations_total": 0, "stations_completed": 0}
	}

	var space: PhysicsDirectSpaceState3D = null
	if get_root().world_3d != null:
		space = get_root().world_3d.direct_space_state

	_audit_tree(_instance, ground_y, space, _findings, _stats)
	_audit_hud_now()

	var is_2d_or_ui_root: bool = (_instance is Control) or (_instance is Node2D)
	if int(_stats["cameras"]) == 0 and not is_2d_or_ui_root:
		_findings.append({"severity": "error", "code": "FC-RT-CAM", "detail": "no Camera3D present in live scene tree"})

	var has_fall_error: bool = false
	for f in _findings:
		if f is Dictionary and str((f as Dictionary).get("code", "")) == "FC-RT-FALL":
			has_fall_error = true
			break

	if not has_fall_error and ResourceLoader.exists("res://.wishsmith_bot_probe.gd"):
		var bot_res: Resource = ResourceLoader.load("res://.wishsmith_bot_probe.gd")
		if bot_res is GDScript:
			_bot = (bot_res as GDScript).new()
			_bot.call("start", _instance, Callable(self, "_audit_hud_now"))
			if bool(_bot.get("active")):
				_phase = "bot"
				return false
			else:
				_stats["bot_playtest"] = _bot.get("stats") as Dictionary

	_advance_after_bot()
	return false

func _advance_after_bot() -> void:
	if _screenshot_path != "":
		_phase = "screenshot"
		_vis_stage = 0
		_proc_frames = 0
	else:
		_finish()

func _is_hud_leaf_control(node: Node) -> bool:
	if not (node is Control):
		return false
	var c: Control = node as Control
	if not c.is_visible_in_tree():
		return false
	var anc: Node = c
	while anc != null:
		if anc is CanvasItem and (anc as CanvasItem).modulate.a <= 0.05:
			return false
		anc = anc.get_parent()
	if c is Label:
		return (c as Label).text.strip_edges() != ""
	if c is RichTextLabel:
		return (c as RichTextLabel).text.strip_edges() != ""
	if c is Button or c is LineEdit or c is CheckBox:
		return true
	return false

func _is_ancestor_of(a: Node, b: Node) -> bool:
	var p: Node = b.get_parent()
	while p != null:
		if p == a:
			return true
		p = p.get_parent()
	return false

func _collect_hud_controls(node: Node, layer_id: int, out_list: Array) -> void:
	var cur_layer: int = layer_id
	if node is CanvasLayer:
		cur_layer = (node as CanvasLayer).layer
	if cur_layer >= 0 and _is_hud_leaf_control(node):
		var c: Control = node as Control
		var r: Rect2 = c.get_global_rect()
		if r.size.x >= 4.0 and r.size.y >= 4.0:
			out_list.append({"node": c, "rect": r, "layer": cur_layer, "path": _node_path_rel(c)})
	for ch in node.get_children():
		_collect_hud_controls(ch, cur_layer, out_list)

func _has_screen_anchor_ancestor(node: Node) -> bool:
	var cur: Node = node
	while cur != null and not (cur is CanvasLayer):
		if cur is Control:
			var c: Control = cur as Control
			if c.anchor_left > 0.01 or c.anchor_top > 0.01 or c.anchor_right > 0.01 or c.anchor_bottom > 0.01:
				return true
		cur = cur.get_parent()
	return false

func _audit_hud_now() -> void:
	if _instance == null:
		return
	var controls: Array = []
	_collect_hud_controls(_instance, -1, controls)
	var hud_stats: Dictionary = _stats.get("hud_audit", {"controls_checked": 0, "overlaps": 0, "clipped": 0})
	hud_stats["controls_checked"] = int(hud_stats["controls_checked"]) + controls.size()
	var vp: Rect2 = get_root().get_visible_rect()
	var real_vp: bool = vp.size.x >= 320.0 and vp.size.y >= 240.0
	hud_stats["viewport"] = [int(vp.size.x), int(vp.size.y)]

	if real_vp:
		for item in controls:
			var r: Rect2 = item["rect"] as Rect2
			var p: String = str(item["path"])
			if r.position.x < -2.0 or r.position.y < -2.0 or r.end.x > vp.size.x + 2.0 or r.end.y > vp.size.y + 2.0:
				var ck: String = "CLIP:" + p
				if not _hud_seen_keys.has(ck):
					_hud_seen_keys[ck] = true
					hud_stats["clipped"] = int(hud_stats["clipped"]) + 1
					_findings.append({
						"severity": "error",
						"code": "FC-RT-HUD-CLIP",
						"node_path": p,
						"detail": "HUD control '%s' clipped outside viewport %s (rect=%s)" % [p, str(vp.size), str(r)]
					})

	for i in range(controls.size()):
		for j in range(i + 1, controls.size()):
			var a: Dictionary = controls[i]
			var b: Dictionary = controls[j]
			if int(a["layer"]) != int(b["layer"]):
				continue
			var na: Node = a["node"] as Node
			var nb: Node = b["node"] as Node
			if _is_ancestor_of(na, nb) or _is_ancestor_of(nb, na):
				continue
			if not real_vp and (_has_screen_anchor_ancestor(na) or _has_screen_anchor_ancestor(nb)):
				continue
			var ra: Rect2 = a["rect"] as Rect2
			var rb: Rect2 = b["rect"] as Rect2
			var inter: Rect2 = ra.intersection(rb)
			var area: float = inter.size.x * inter.size.y
			if inter.size.x > 0.0 and inter.size.y > 0.0 and area > 16.0:
				var pa: String = str(a["path"])
				var pb: String = str(b["path"])
				var ok_key: String = "OVL:" + (pa + "|" + pb if pa < pb else pb + "|" + pa)
				if not _hud_seen_keys.has(ok_key):
					_hud_seen_keys[ok_key] = true
					hud_stats["overlaps"] = int(hud_stats["overlaps"]) + 1
					_findings.append({
						"severity": "error",
						"code": "FC-RT-HUD-OVERLAP",
						"node_path": pa,
						"detail": "HUD controls '%s' and '%s' overlap by %.0f px^2" % [pa, pb, area]
					})
	_stats["hud_audit"] = hud_stats

func _aim_probe_cam(pos: Vector3, target: Vector3) -> void:
	if _probe_cam == null or not is_instance_valid(_probe_cam):
		return
	_probe_cam.global_position = pos
	if pos.distance_to(target) > 0.05:
		var up_vec: Vector3 = Vector3.UP
		var dir_n: Vector3 = (target - pos).normalized()
		if absf(dir_n.dot(Vector3.UP)) > 0.99:
			up_vec = Vector3.FORWARD
		_probe_cam.look_at(target, up_vec)

func _find_closeup_target() -> Node3D:
	if _instance == null:
		return null
	var queue: Array[Node] = [_instance]
	var kit_centerpiece: Node3D = null
	var station_target: Node3D = null
	var fallback: Node3D = null
	while not queue.is_empty():
		var n: Node = queue.pop_front()
		if n is Node3D and n != _instance:
			var n3: Node3D = n as Node3D
			if n3.is_visible_in_tree():
				if kit_centerpiece == null and (
					n3.name == "VoxelBuildPad"
					or n3.name.begins_with("Habitat_")
					or n3.name.begins_with("Mailbox_")
					or n3.name.begins_with("BridgeDeck_")
					or n3.name.begins_with("GardenBed_")
					or n3.name.begins_with("LanternAltar_")
				):
					kit_centerpiece = n3
				elif station_target == null and n3.name.begins_with("Station_"):
					station_target = n3
				elif (
					fallback == null
					and n3.has_meta("wishsmith_entity")
					and n3.name != "Player"
					and not n3.name.begins_with("PerimeterStone_")
				):
					fallback = n3
		for c in n.get_children():
			queue.append(c)
	if kit_centerpiece != null:
		return kit_centerpiece
	if station_target != null:
		return station_target
	return fallback

func _detect_room_floor_y() -> float:
	if FileAccess.file_exists("res://data/recipe_baked.json"):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://data/recipe_baked.json"))
		if parsed is Dictionary:
			var rooms: Array = (parsed as Dictionary).get("rooms", [])
			if rooms.size() > 0 and rooms[0] is Dictionary:
				return float((rooms[0] as Dictionary).get("floor_y", 0.0))
	return 0.0

func _analyze_visual_sanity(img: Image) -> Dictionary:
	var small: Image = img.duplicate()
	small.resize(320, 180, Image.INTERPOLATE_BILINEAR)
	var y_min: int = int(180 * 0.14)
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
			if lum > 0.94:
				over_lum += 1
			if lum < 0.07:
				dark_lum += 1
			if chroma < 0.04:
				low_sat += 1
			var b: int = clampi(int(lum * 15.999), 0, 15)
			bins[b] += 1
			total += 1
	var occupied: int = 0
	for cnt in bins:
		if float(cnt) / float(maxi(1, total)) > 0.01:
			occupied += 1
	return {
		"enabled": true,
		"blowout_fraction": snappedf(float(over_lum) / float(maxi(1, total)), 0.0001),
		"dark_fraction": snappedf(float(dark_lum) / float(maxi(1, total)), 0.0001),
		"low_sat_fraction": snappedf(float(low_sat) / float(maxi(1, total)), 0.0001),
		"histogram_bins": occupied,
	}

func _process(_delta: float) -> bool:
	if _phase != "screenshot":
		return false
	_proc_frames += 1
	var wait_frames: int = 10 if _vis_stage == 0 else 4
	if _proc_frames < wait_frames:
		return false

	var tex: ViewportTexture = get_root().get_texture()
	var captured: Image = tex.get_image() if tex != null else null

	if _vis_stage == 0:
		if captured != null:
			var ps: Dictionary = _analyze_visual_sanity(captured)
			_stats["pixel_sanity"] = ps
			var blow: float = float(ps.get("blowout_fraction", 0.0))
			var dark: float = float(ps.get("dark_fraction", 0.0))
			var low_sat: float = float(ps.get("low_sat_fraction", 0.0))
			var h_bins: int = int(ps.get("histogram_bins", 0))
			if blow > 0.30 or dark > 0.70:
				_findings.append({
					"severity": "error",
					"code": "FC-VIS-BLOWOUT",
					"node_path": ".",
					"detail": "Viewport luminance out of range (blowout=%.2f, dark=%.2f)" % [blow, dark]
				})
			if low_sat > 0.85 and h_bins <= 3:
				_findings.append({
					"severity": "error",
					"code": "FC-VIS-FLAT",
					"node_path": ".",
					"detail": "Flat/grey render detected (low_sat=%.2f, bins=%d)" % [low_sat, h_bins]
				})
			_panels[0] = captured

		_orig_cam = get_root().get_camera_3d()
		_probe_cam = Camera3D.new()
		_probe_cam.name = "WishsmithProbeCam"
		_probe_cam.fov = 58.0
		_instance.add_child(_probe_cam)
		_probe_cam.current = true
		_aim_probe_cam(Vector3(0.0, _ground_y + 14.0, 14.0), Vector3(0.0, _ground_y, -2.0))
		_vis_stage = 1
		_proc_frames = 0
		return false

	if _vis_stage == 1:
		_panels[1] = captured
		var target_node: Node3D = _find_closeup_target()
		if target_node != null:
			var offset_center: Vector3 = Vector3(1.5, 0.0, 1.5) if target_node.name == "VoxelBuildPad" else Vector3.ZERO
			var tp: Vector3 = Vector3(target_node.global_position.x + offset_center.x, _ground_y + 1.05, target_node.global_position.z + offset_center.z)
			_aim_probe_cam(tp + Vector3(1.4, 2.2, 4.8), tp)
		else:
			_aim_probe_cam(Vector3(4.0, _ground_y + 2.2, 4.5), Vector3(0.0, _ground_y + 0.8, 0.0))
		_vis_stage = 2
		_proc_frames = 0
		return false

	if _vis_stage == 2:
		_panels[2] = captured
		var town_root: Node = _instance.get_node_or_null("TownRoot")
		var room_root: Node = _instance.get_node_or_null("RoomRoot")
		if town_root is Node3D and room_root is Node3D:
			_saved_town_vis = (town_root as Node3D).visible
			_saved_room_vis = (room_root as Node3D).visible
			(town_root as Node3D).visible = false
			(room_root as Node3D).visible = true
			_toggled_room = true
			var fy: float = _detect_room_floor_y()
			_aim_probe_cam(Vector3(0.0, fy + 2.4, 4.8), Vector3(0.0, fy + 0.9, -1.5))
		else:
			_aim_probe_cam(Vector3(-10.0, _ground_y + 6.5, -10.0), Vector3(0.0, _ground_y + 1.0, 0.0))
		_vis_stage = 3
		_proc_frames = 0
		return false

	_panels[3] = captured
	if _toggled_room and _instance != null:
		var tr: Node = _instance.get_node_or_null("TownRoot")
		var rr: Node = _instance.get_node_or_null("RoomRoot")
		if tr is Node3D:
			(tr as Node3D).visible = _saved_town_vis
		if rr is Node3D:
			(rr as Node3D).visible = _saved_room_vis
	if _orig_cam != null and is_instance_valid(_orig_cam):
		_orig_cam.current = true
	if _probe_cam != null and is_instance_valid(_probe_cam):
		_probe_cam.queue_free()

	var sheet: Image = Image.create_empty(1280, 720, false, Image.FORMAT_RGBA8)
	var slots: Array[Vector2i] = [
		Vector2i(0, 0),
		Vector2i(640, 0),
		Vector2i(0, 360),
		Vector2i(640, 360),
	]
	for idx in range(4):
		var p_img = _panels[idx]
		if p_img is Image:
			var tile: Image = (p_img as Image).duplicate()
			if tile.get_format() != Image.FORMAT_RGBA8:
				tile.convert(Image.FORMAT_RGBA8)
			tile.resize(640, 360, Image.INTERPOLATE_BILINEAR)
			sheet.blit_rect(tile, Rect2i(0, 0, 640, 360), slots[idx])
	sheet.save_png(_screenshot_path)
	_finish()
	return false

func _finish() -> void:
	_phase = "done"
	_write_and_quit(_findings, _stats)

func _detect_ground_y() -> float:
	if FileAccess.file_exists("res://data/recipe_baked.json"):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://data/recipe_baked.json"))
		if parsed is Dictionary:
			var towns: Array = (parsed as Dictionary).get("towns", [])
			if towns.size() > 0 and towns[0] is Dictionary:
				return float((towns[0] as Dictionary).get("ground_y", 0.0))
	return 0.0

func _world_mesh_aabb(mi: MeshInstance3D) -> AABB:
	var local_aabb: AABB = mi.get_aabb()
	var xf: Transform3D = mi.global_transform
	var first: bool = true
	var out: AABB = AABB()
	for i in range(8):
		var corner: Vector3 = xf * local_aabb.get_endpoint(i)
		if first:
			out = AABB(corner, Vector3.ZERO)
			first = false
		else:
			out = out.expand(corner)
	return out

func _collect_entity_aabb(node: Node, out_box: Dictionary) -> void:
	if node is MeshInstance3D:
		var mi: MeshInstance3D = node as MeshInstance3D
		if mi.is_visible_in_tree() and mi.mesh != null and not mi.has_meta("ground_surface"):
			var wa: AABB = _world_mesh_aabb(mi)
			if not bool(out_box.get("has", false)):
				out_box["has"] = true
				out_box["aabb"] = wa
			else:
				out_box["aabb"] = (out_box["aabb"] as AABB).merge(wa)
	for c in node.get_children():
		_collect_entity_aabb(c, out_box)

func _has_animated_rig(node: Node) -> bool:
	if node is Skeleton3D or node is AnimationPlayer:
		return true
	for c in node.get_children():
		if _has_animated_rig(c):
			return true
	return false

func _entity_support_box(node: Node3D) -> Dictionary:
	if _has_animated_rig(node):
		for c in node.get_children():
			if c is CollisionShape3D and (c as CollisionShape3D).shape != null:
				var cs: CollisionShape3D = c as CollisionShape3D
				var y_bot: float = cs.global_position.y
				if cs.shape is CapsuleShape3D:
					y_bot -= (cs.shape as CapsuleShape3D).height * 0.5
				elif cs.shape is BoxShape3D:
					y_bot -= (cs.shape as BoxShape3D).size.y * 0.5
				elif cs.shape is CylinderShape3D:
					y_bot -= (cs.shape as CylinderShape3D).height * 0.5
				elif cs.shape is SphereShape3D:
					y_bot -= (cs.shape as SphereShape3D).radius
				return {
					"has": true,
					"aabb": AABB(Vector3(node.global_position.x - 0.3, y_bot, node.global_position.z - 0.3), Vector3(0.6, 1.0, 0.6))
				}
	var box: Dictionary = {"has": false}
	_collect_entity_aabb(node, box)
	return box

func _collect_exclude_rids(node: Node, out_rids: Array[RID]) -> void:
	if node is CollisionObject3D:
		out_rids.append((node as CollisionObject3D).get_rid())
	for c in node.get_children():
		_collect_exclude_rids(c, out_rids)

func _node_path_rel(node: Node) -> String:
	if _instance == null or not is_instance_valid(node):
		return str(node.name)
	if node == _instance:
		return "."
	return str(_instance.get_path_to(node))

func _has_ancestor_entity(node: Node) -> bool:
	var p: Node = node.get_parent()
	while p != null:
		if p.has_meta("wishsmith_entity") or p.has_meta("ground_surface"):
			return true
		p = p.get_parent()
	return false

func _sample_support_rays(space: PhysicsDirectSpaceState3D, aabb: AABB, exclude_rids: Array[RID], stats: Dictionary) -> Dictionary:
	var cx: float = aabb.position.x + aabb.size.x * 0.5
	var cz: float = aabb.position.z + aabb.size.z * 0.5
	var hx: float = maxf(0.05, aabb.size.x * 0.5 * CORNER_INSET)
	var hz: float = maxf(0.05, aabb.size.z * 0.5 * CORNER_INSET)
	var y_start: float = aabb.position.y + minf(0.45, maxf(0.12, aabb.size.y * 0.45))
	var offsets: Array[Vector2] = [
		Vector2(0.0, 0.0),
		Vector2(-hx, -hz),
		Vector2(hx, -hz),
		Vector2(-hx, hz),
		Vector2(hx, hz),
	]
	var best_hit: Dictionary = {}
	var best_y: float = -INF
	var all_hits: Array = []
	for off in offsets:
		var from_p: Vector3 = Vector3(cx + off.x, y_start, cz + off.y)
		var to_p: Vector3 = Vector3(from_p.x, aabb.position.y - RAY_DEPTH_M, from_p.z)
		var q: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(from_p, to_p, 0xFFFFFFFF, exclude_rids)
		q.hit_from_inside = false
		stats["raycast_samples"] = int(stats["raycast_samples"]) + 1
		var hit: Dictionary = space.intersect_ray(q)
		if not hit.is_empty():
			var hcol = hit.get("collider", null)
			if hcol is CharacterBody3D:
				continue
			all_hits.append(hit)
			var hp: Vector3 = hit["position"] as Vector3
			if hp.y > best_y:
				best_y = hp.y
				best_hit = hit

	# Buried fallback: detect floor collider above a sunken mesh completely below surface
	if best_hit.is_empty():
		var top_from: Vector3 = Vector3(cx, aabb.end.y + 3.0, cz)
		var bot_to: Vector3 = Vector3(cx, aabb.position.y - 0.1, cz)
		var fq: PhysicsRayQueryParameters3D = PhysicsRayQueryParameters3D.create(top_from, bot_to, 0xFFFFFFFF, exclude_rids)
		fq.hit_from_inside = false
		stats["raycast_samples"] = int(stats["raycast_samples"]) + 1
		var fhit: Dictionary = space.intersect_ray(fq)
		if not fhit.is_empty() and not (fhit.get("collider", null) is CharacterBody3D):
			best_hit = fhit
			all_hits.append(fhit)

	if not best_hit.is_empty():
		best_hit["_all_hits"] = all_hits
	return best_hit

func _audit_support_grounding(node: Node3D, aabb: AABB, ground_y: float, space: PhysicsDirectSpaceState3D, findings: Array, stats: Dictionary) -> void:
	var allow_float: bool = node.has_meta("allow_float")
	var allow_buried: bool = node.has_meta("allow_buried")
	var node_path: String = _node_path_rel(node)
	var hx: float = maxf(0.05, aabb.size.x * 0.5 * CORNER_INSET)
	var hz: float = maxf(0.05, aabb.size.z * 0.5 * CORNER_INSET)

	if space == null:
		var bottom_y: float = aabb.position.y
		if not allow_float and bottom_y > ground_y + 0.22:
			findings.append({"severity": "error", "code": "FC-RT-FLOAT", "node_path": node_path, "detail": "Entity '%s' bottom_y=%.2f vs ground_y=%.2f" % [node.name, bottom_y, ground_y], "snap_delta_y": snappedf(ground_y - bottom_y, 0.001)})
		elif not allow_buried and bottom_y < ground_y - 0.22:
			findings.append({"severity": "error", "code": "FC-RT-SUNK", "node_path": node_path, "detail": "Entity '%s' bottom_y=%.2f sunk below ground_y=%.2f" % [node.name, bottom_y, ground_y], "snap_delta_y": snappedf(ground_y - bottom_y, 0.001)})
		return

	var exclude_rids: Array[RID] = []
	_collect_exclude_rids(node, exclude_rids)
	if node.get_parent() is CollisionObject3D:
		exclude_rids.append((node.get_parent() as CollisionObject3D).get_rid())

	var best_hit: Dictionary = _sample_support_rays(space, aabb, exclude_rids, stats)
	if best_hit.is_empty():
		if not allow_float:
			findings.append({
				"severity": "error",
				"code": "FC-RT-FLOAT",
				"node_path": node_path,
				"reason": "no_support_below",
				"detail": "Entity '%s' has no support surface below (bottom_y=%.2f)" % [node.name, aabb.position.y]
			})
		return

	var hit_pos: Vector3 = best_hit["position"] as Vector3
	var hit_normal: Vector3 = best_hit.get("normal", Vector3.UP) as Vector3
	var support_y: float = hit_pos.y
	var support_obj = best_hit.get("collider", null)
	var support_name: String = str(support_obj.name) if support_obj != null else "UnknownSupport"
	var gap_m: float = aabb.position.y - support_y
	var slope_rad: float = acos(clampf(hit_normal.dot(Vector3.UP), -1.0, 1.0))
	var slope_allowance: float = minf(MAX_SLOPE_ALLOWANCE_M, tan(minf(slope_rad, deg_to_rad(45.0))) * maxf(hx, hz) * 0.5)
	var slope_deg: float = snappedf(rad_to_deg(slope_rad), 0.1)

	# On angled slopes (>5 deg), downhill AABB corner rests on the lowest co-planar slope hit rather than the uphill max hit
	var sunk_ref_y: float = support_y
	if slope_deg > 5.0:
		var max_span_drop: float = tan(minf(slope_rad, deg_to_rad(45.0))) * maxf(aabb.size.x, aabb.size.z) + 0.15
		for ah in best_hit.get("_all_hits", []):
			if ah is Dictionary:
				var ay: float = ((ah as Dictionary)["position"] as Vector3).y
				if ay < sunk_ref_y and (support_y - ay) <= max_span_drop:
					sunk_ref_y = ay
	var sunk_gap_m: float = aabb.position.y - sunk_ref_y

	if not allow_float and gap_m > 0.08 + slope_allowance:
		findings.append({
			"severity": "error",
			"code": "FC-RT-FLOAT",
			"node_path": node_path,
			"detail": "Entity '%s' floats gap_m=%.2f above '%s' (y=%.2f)" % [node.name, gap_m, support_name, support_y],
			"snap_delta_y": snappedf(-gap_m, 0.001),
			"support_node": support_name,
			"support_y": snappedf(support_y, 0.001),
			"slope_deg": slope_deg
		})
	elif not allow_buried and sunk_gap_m < -(0.10 + slope_allowance):
		findings.append({
			"severity": "error",
			"code": "FC-RT-SUNK",
			"node_path": node_path,
			"detail": "Entity '%s' sunk gap_m=%.2f into '%s' (y=%.2f)" % [node.name, sunk_gap_m, support_name, sunk_ref_y],
			"snap_delta_y": snappedf(-sunk_gap_m, 0.001),
			"support_node": support_name,
			"support_y": snappedf(sunk_ref_y, 0.001),
			"slope_deg": slope_deg
		})

func _record_initial_bodies(node: Node) -> void:
	if node is CharacterBody3D:
		_initial_cb_y[node.get_instance_id()] = (node as CharacterBody3D).global_position.y
	for c in node.get_children():
		_record_initial_bodies(c)

func _prescan_scene(node: Node) -> void:
	if node is CollisionObject3D:
		_total_world_colliders += 1
		var yv: float = (node as Node3D).global_position.y
		if yv < _min_world_y:
			_min_world_y = yv
	elif node is GridMap:
		_total_world_colliders += 1
		var gy: float = (node as Node3D).global_position.y
		if gy < _min_world_y:
			_min_world_y = gy
	elif node is CSGShape3D and (node as CSGShape3D).use_collision:
		_total_world_colliders += 1
		var cy: float = (node as Node3D).global_position.y
		if cy < _min_world_y:
			_min_world_y = cy
	for c in node.get_children():
		_prescan_scene(c)

func _has_subviewport_ancestor(node: Node) -> bool:
	var p: Node = node.get_parent()
	while p != null:
		if p is SubViewport:
			return true
		p = p.get_parent()
	return false

func _has_implicit_skip_ancestor(node: Node) -> bool:
	var p: Node = node.get_parent()
	while p != null and p != _instance:
		if p.has_meta("wishsmith_entity") or p.has_meta("ground_surface"):
			return true
		if (
			p is Camera3D
			or p is Area3D
			or p is AnimatableBody3D
			or p is Skeleton3D
			or p is CharacterBody3D
			or p is RigidBody3D
			or p is StaticBody3D
			or p is SubViewport
			or p is GridMap
		):
			return true
		p = p.get_parent()
	return false

func _has_static_body_child(node: Node) -> bool:
	for c in node.get_children():
		if c is StaticBody3D:
			return true
	return false

func _is_sky_or_preview_prop(node: Node) -> bool:
	var cur: Node = node
	while cur != null and cur != _instance:
		var ln: String = cur.name.to_lower()
		var sp: String = cur.scene_file_path.to_lower()
		for kw in ["cloud", "sky", "sun", "moon", "star", "selector", "cursor", "preview", "ghost", "gizmo"]:
			if ln.contains(kw) or sp.contains(kw):
				return true
		cur = cur.get_parent()
	return false

func _is_structural_ground_mesh(mi: MeshInstance3D) -> bool:
	if mi.mesh is PlaneMesh:
		return true
	if _has_static_body_child(mi):
		return true
	if _is_sky_or_preview_prop(mi):
		return true
	var ln: String = mi.name.to_lower()
	for kw in ["ground", "floor", "terrain", "platform", "plane", "sky", "backdrop", "water", "ocean"]:
		if ln.contains(kw):
			return true
	return false

func _audit_tree(node: Node, ground_y: float, space: PhysicsDirectSpaceState3D, findings: Array, stats: Dictionary) -> void:
	if node is Node3D:
		var n3: Node3D = node as Node3D
		var sc: Vector3 = n3.global_transform.basis.get_scale()
		if is_nan(sc.x) or is_nan(sc.y) or is_nan(sc.z) or absf(sc.x) < 0.001 or absf(sc.y) < 0.001 or absf(sc.z) < 0.001:
			findings.append({"severity": "error", "code": "FC-RT-SCALE", "node_path": _node_path_rel(n3), "detail": "zero or NaN scale on node " + n3.name})

	if node is Camera3D:
		stats["cameras"] = int(stats["cameras"]) + 1
		var cam: Camera3D = node as Camera3D
		var cam_floor_ref: float = minf(ground_y, _min_world_y)
		if not _has_subviewport_ancestor(cam) and cam.global_position.y < cam_floor_ref - 0.15:
			findings.append({"severity": "error", "code": "FC-RT-CAM", "node_path": _node_path_rel(cam), "detail": "Camera3D '%s' below ground y=%.2f" % [cam.name, cam.global_position.y]})

	if node is CollisionObject3D:
		stats["collision_objects"] = int(stats["collision_objects"]) + 1
		var has_valid_col: bool = false
		for ch in node.get_children():
			if (ch is CollisionShape3D and (ch as CollisionShape3D).shape != null) or (ch is CollisionPolygon3D and not (ch as CollisionPolygon3D).polygon.is_empty()):
				has_valid_col = true
				break
		if not has_valid_col:
			findings.append({"severity": "error", "code": "FC-RT-COLLIDER", "node_path": _node_path_rel(node), "detail": "CollisionObject3D '%s' missing valid CollisionShape3D" % node.name})

	if node is CharacterBody3D:
		var cb: CharacterBody3D = node as CharacterBody3D
		var init_y: float = float(_initial_cb_y.get(cb.get_instance_id(), ground_y))
		var falling_into_void: bool = (cb.global_position.y < init_y - 0.45 and not cb.is_on_floor() and cb.velocity.y < -0.5)
		var deep_void: bool = cb.global_position.y < minf(ground_y, init_y) - 3.0
		if falling_into_void or deep_void:
			findings.append({"severity": "error", "code": "FC-RT-FALL", "node_path": _node_path_rel(cb), "detail": "CharacterBody3D '%s' fell below ground (y=%.2f, init_y=%.2f)" % [cb.name, cb.global_position.y, init_y]})

	if _total_world_colliders > 0:
		if node is Node3D and node.has_meta("wishsmith_entity") and (node as Node3D).is_visible_in_tree():
			stats["entities_checked"] = int(stats["entities_checked"]) + 1
			var box: Dictionary = _entity_support_box(node as Node3D)
			if bool(box.get("has", false)):
				_audit_support_grounding(node as Node3D, box["aabb"] as AABB, ground_y, space, findings, stats)
		elif node is MeshInstance3D:
			var mi: MeshInstance3D = node as MeshInstance3D
			if (
				mi.is_visible_in_tree()
				and mi.mesh != null
				and not mi.has_meta("submesh_part")
				and not mi.has_meta("ground_surface")
				and not _is_structural_ground_mesh(mi)
				and not _has_implicit_skip_ancestor(mi)
			):
				stats["entities_checked"] = int(stats["entities_checked"]) + 1
				var wa: AABB = _world_mesh_aabb(mi)
				_audit_support_grounding(mi, wa, ground_y, space, findings, stats)

	for child in node.get_children():
		_audit_tree(child, ground_y, space, findings, stats)

func _write_and_quit(findings: Array, stats: Dictionary) -> void:
	var payload: Dictionary = {
		"schema": "wishsmith.probe_report/2",
		"ok": findings.is_empty(),
		"findings": findings,
		"stats": stats
	}
	if _probe_out_path != "":
		var f: FileAccess = FileAccess.open(_probe_out_path, FileAccess.WRITE)
		if f != null:
			f.store_string(JSON.stringify(payload, "\t"))
			f.close()
	print("WISHSMITH_PROBE ok=%s findings=%d" % [str(findings.is_empty()).to_lower(), findings.size()])
	quit(0 if findings.is_empty() else 1)
