# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Technique Kit 5: Botany & Plant Growth Greenhouse (wishsmith.recipe/2)
# Players choose gardening tools (1: Water, 2: Sun Mirror, 3: Rich Compost) and grow 3D plants through Seed -> Sprout -> Full Bloom.

signal progress_changed(done_count: int, total_count: int, banner_text: String)

var _tools: Array = []
var _beds: Array = []
var _active_tool_idx: int = 0

func setup(kit_cfg: Dictionary, ground_y: float, _pantry_map: Dictionary = {}) -> void:
	name = "GardenKit"
	_tools = kit_cfg.get("tools", [
		{"id": "water", "label": "Watering Can", "color": "#48CAE4"},
		{"id": "sun", "label": "Sun Mirror", "color": "#FFD166"},
		{"id": "compost", "label": "Rich Compost", "color": "#8D6E63"}
	])
	_beds = []
	_active_tool_idx = 0

	for b_val in kit_cfg.get("beds", []):
		if not (b_val is Dictionary):
			continue
		var b: Dictionary = b_val
		var bid: String = str(b.get("bed_id", "bed"))
		var at_arr: Array = b.get("at", [0.0, ground_y, -5.0])
		var pos: Vector3 = Vector3(float(at_arr[0]), ground_y, float(at_arr[2]))
		var recipe_steps: Array = b.get("care_steps", ["water", "sun"])

		var root: StaticBody3D = StaticBody3D.new()
		root.name = "GardenBed_" + bid
		root.position = pos
		root.set_meta("wishsmith_entity", true)
		add_child(root)

		# Timber raised planter box + dark soil bed resting cleanly at y = 0
		_add_box(root, Vector3(2.2, 0.42, 1.8), Vector3(0.0, 0.21, 0.0), "#9C6644", "TimberFrame")
		_add_box(root, Vector3(1.9, 0.10, 1.5), Vector3(0.0, 0.43, 0.0), "#4A3525", "SoilBed")
		var col: CollisionShape3D = CollisionShape3D.new()
		var shp: BoxShape3D = BoxShape3D.new()
		shp.size = Vector3(2.2, 0.5, 1.8)
		col.shape = shp
		col.position = Vector3(0.0, 0.25, 0.0)
		root.add_child(col)

		var plant_root: Node3D = Node3D.new()
		plant_root.name = "GrowingPlant"
		plant_root.position = Vector3(0.0, 0.46, 0.0)
		root.add_child(plant_root)
		# Initial seed mound
		_add_box(plant_root, Vector3(0.26, 0.10, 0.26), Vector3(0.0, 0.05, 0.0), "#6F4E37", "SeedMound")

		var lbl: Label3D = Label3D.new()
		lbl.name = "PlantSign"
		lbl.position = Vector3(0.0, 2.05, 0.0)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.pixel_size = 0.0044
		lbl.font_size = 28
		lbl.outline_size = 6
		lbl.no_depth_test = false
		lbl.modulate = Color(1.0, 0.98, 0.88, 1.0)
		root.add_child(lbl)

		var bed_entry: Dictionary = {
			"id": bid,
			"node": root,
			"plant_root": plant_root,
			"label": lbl,
			"steps": recipe_steps,
			"stage": 0,
			"data": b
		}
		_beds.append(bed_entry)
		_refresh_bed_label(bed_entry)

func select_palette(idx: int) -> String:
	if _tools.is_empty():
		return ""
	_active_tool_idx = clampi(idx, 0, _tools.size() - 1)
	var t: Dictionary = _tools[_active_tool_idx] as Dictionary
	return "Garden Tool: %s (%d)" % [str(t.get("label", "Tool")), _active_tool_idx + 1]

func try_interact(player_pos: Vector3) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = 4.2
	for b in _beds:
		var node: Node3D = b["node"] as Node3D
		var d: float = Vector2(player_pos.x - node.global_position.x, player_pos.z - node.global_position.z).length()
		if d < best_d:
			best_d = d
			best = b
	if best.is_empty():
		return {"handled": false}

	var data: Dictionary = best["data"] as Dictionary
	var plant_name: String = str(data.get("plant_name", best["id"]))
	var steps: Array = best["steps"] as Array
	var stage: int = int(best["stage"])
	if stage >= steps.size():
		return {"handled": true, "message": "%s is already in full bloom!" % plant_name}

	var tool_item: Dictionary = _tools[_active_tool_idx] as Dictionary
	var tool_id: String = str(tool_item.get("id", ""))
	var want_id: String = str(steps[stage])
	if tool_id == want_id:
		stage += 1
		best["stage"] = stage
		_render_plant_stage(best["plant_root"] as Node3D, stage, steps.size(), str(data.get("bloom_color", "#FFBE0B")))
		_refresh_bed_label(best)
		var done_cnt: int = _count_bloomed()
		var msg: String
		if stage >= steps.size():
			msg = "%s bloomed! %s" % [plant_name, str(data.get("fact", "Healthy plant cycle complete!"))]
			progress_changed.emit(done_cnt, _beds.size(), msg)
		else:
			msg = "Applied %s to %s (Stage %d/%d)!" % [str(tool_item.get("label", tool_id)), plant_name, stage, steps.size()]
		return {"handled": true, "message": msg, "stage": stage}
	else:
		var msg_try: String = "%s needs '%s' next — switch tools with 1, 2, or 3!" % [plant_name, want_id]
		return {"handled": true, "message": msg_try}

func _render_plant_stage(plant_root: Node3D, stage: int, total_stages: int, bloom_hex: String) -> void:
	for c in plant_root.get_children():
		c.queue_free()
	var stem_h: float = 0.45 if stage < total_stages else 1.05
	_add_box(plant_root, Vector3(0.14, stem_h, 0.14), Vector3(0.0, stem_h * 0.5, 0.0), "#2D6A4F", "Stem")
	_add_box(plant_root, Vector3(0.46, 0.10, 0.22), Vector3(-0.24, stem_h * 0.52, 0.0), "#52B788", "LeafL")
	_add_box(plant_root, Vector3(0.46, 0.10, 0.22), Vector3(0.24, stem_h * 0.62, 0.0), "#52B788", "LeafR")
	if stage >= total_stages:
		# Full 3D flower crown
		_add_box(plant_root, Vector3(0.56, 0.24, 0.56), Vector3(0.0, stem_h + 0.12, 0.0), bloom_hex, "PetalRing")
		_add_box(plant_root, Vector3(0.28, 0.28, 0.28), Vector3(0.0, stem_h + 0.22, 0.0), "#7F4F24", "FlowerCenter")

func _refresh_bed_label(b: Dictionary) -> void:
	var lbl: Label3D = b["label"] as Label3D
	var d: Dictionary = b["data"] as Dictionary
	var steps: Array = b["steps"] as Array
	var stage: int = int(b["stage"])
	var pname: String = str(d.get("plant_name", b["id"]))
	if stage >= steps.size():
		lbl.text = "%s — Full Bloom!" % pname
		lbl.modulate = Color(0.62, 1.0, 0.72, 1.0)
	else:
		lbl.text = "%s (%d/%d)\nNext Care: %s" % [pname, stage, steps.size(), str(steps[stage]).capitalize()]

func _count_bloomed() -> int:
	var cnt: int = 0
	for b in _beds:
		if int(b["stage"]) >= (b["steps"] as Array).size():
			cnt += 1
	return cnt

func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, hex_col: String, nm: String) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = nm
	var b: BoxMesh = BoxMesh.new()
	b.size = sz
	mi.mesh = b
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html(hex_col)
	mat.roughness = 0.72
	mi.material_override = mat
	mi.position = pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
	return mi

func get_status_prompt() -> String:
	var t: Dictionary = _tools[_active_tool_idx] as Dictionary if not _tools.is_empty() else {}
	return "Bloomed Plants: %d/%d  [1-3 Tool: %s | E/A Tend Bed]" % [
		_count_bloomed(), _beds.size(), str(t.get("label", "Tool"))
	]

func get_bot_observation() -> Dictionary:
	for b in _beds:
		var steps: Array = b["steps"] as Array
		var stage: int = int(b["stage"])
		if stage >= steps.size():
			continue
		var want_id: String = str(steps[stage])
		var want_idx: int = 0
		for i in range(_tools.size()):
			if str((_tools[i] as Dictionary).get("id", "")) == want_id:
				want_idx = i
				break
		return {
			"kind": "garden_alchemy",
			"done": false,
			"completed": _count_bloomed(),
			"total": _beds.size(),
			"target_pos": (b["node"] as Node3D).global_position,
			"desired_choice_idx": want_idx,
			"active_choice_idx": _active_tool_idx,
		}
	return {"kind": "garden_alchemy", "done": true, "completed": _count_bloomed(), "total": _beds.size()}
