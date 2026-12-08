# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Technique Kit 1: Live 3D Voxel Fractions & Area Builder (wishsmith.recipe/2)
# Players walk on a 4x4 grid pad, swap stone pigments (1/2/3), and physically place/break 3D blocks.

signal progress_changed(done_count: int, total_count: int, banner_text: String)

const CELL_M: float = 1.0

var _grid_origin: Vector3 = Vector3(-1.5, 0.0, -5.5)
var _grid_w: int = 4
var _grid_d: int = 4
var _palette: Array = []
var _missions: Array = []
var _mission_idx: int = 0
var _active_palette_idx: int = 0
var _placed: Dictionary = {} # Vector2i -> { "palette_id": String, "node": Node3D }
var _pad_root: Node3D = null
var _blocks_root: Node3D = null
var _mission_label: Label3D = null
var _pantry_brick_path: String = ""
var _player_ref: Node3D = null
var _cursor_mesh: MeshInstance3D = null

func setup(kit_cfg: Dictionary, ground_y: float, pantry_map: Dictionary = {}) -> void:
	name = "VoxelKit"
	var grid: Dictionary = kit_cfg.get("grid", {})
	var orig: Array = grid.get("origin", [-1.5, ground_y, -5.5])
	var sz: Array = grid.get("size", [4, 1, 4])
	_grid_origin = Vector3(float(orig[0]), ground_y, float(orig[2]))
	_grid_w = maxi(2, int(sz[0]))
	_grid_d = maxi(2, int(sz[2]))
	_palette = kit_cfg.get("palette", [
		{"id": "gold", "hex": "#F4A261", "label": "Gold Stone"},
		{"id": "blue", "hex": "#457B9D", "label": "Blue Slate"},
		{"id": "sand", "hex": "#E9C46A", "label": "Sandstone"}
	])
	_missions = kit_cfg.get("missions", [])
	_mission_idx = 0
	_active_palette_idx = 0

	var brick_info: Dictionary = pantry_map.get("quarry_block", {})
	_pantry_brick_path = str(brick_info.get("res_path", ""))

	_pad_root = Node3D.new()
	_pad_root.name = "VoxelBuildPad"
	_pad_root.position = _grid_origin
	add_child(_pad_root)

	_blocks_root = Node3D.new()
	_blocks_root.name = "PlacedVoxels"
	add_child(_blocks_root)

	# Build visible recessed blueprint frame tiles (marked ground_surface so 5-ray probe passes cleanly)
	var pad_w: float = float(_grid_w) * CELL_M + 0.5
	var pad_d: float = float(_grid_d) * CELL_M + 0.5
	var center_local: Vector3 = Vector3((float(_grid_w) - 1.0) * 0.5 * CELL_M, 0.03, (float(_grid_d) - 1.0) * 0.5 * CELL_M)
	var base_mi: MeshInstance3D = MeshInstance3D.new()
	base_mi.name = "PadBase"
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(pad_w, 0.06, pad_d)
	base_mi.mesh = bm
	var bmat: StandardMaterial3D = StandardMaterial3D.new()
	bmat.albedo_color = Color.html("#4A5759")
	bmat.roughness = 0.92
	base_mi.material_override = bmat
	base_mi.position = center_local
	base_mi.set_meta("ground_surface", true)
	_pad_root.add_child(base_mi)

	var tile_mat_a: StandardMaterial3D = StandardMaterial3D.new()
	tile_mat_a.albedo_color = Color.html("#778DA9")
	tile_mat_a.roughness = 0.90
	var tile_mat_b: StandardMaterial3D = StandardMaterial3D.new()
	tile_mat_b.albedo_color = Color.html("#62768F")
	tile_mat_b.roughness = 0.90

	for gx in range(_grid_w):
		for gz in range(_grid_d):
			var tm: MeshInstance3D = MeshInstance3D.new()
			tm.name = "Tile_%d_%d" % [gx, gz]
			var tbox: BoxMesh = BoxMesh.new()
			tbox.size = Vector3(0.88, 0.02, 0.88)
			tm.mesh = tbox
			tm.material_override = tile_mat_a if ((gx + gz) % 2 == 0) else tile_mat_b
			tm.position = Vector3(float(gx) * CELL_M, 0.07, float(gz) * CELL_M)
			tm.set_meta("ground_surface", true)
			_pad_root.add_child(tm)

	_cursor_mesh = MeshInstance3D.new()
	_cursor_mesh.name = "TileCursor"
	var cbox: BoxMesh = BoxMesh.new()
	cbox.size = Vector3(0.92, 0.04, 0.92)
	_cursor_mesh.mesh = cbox
	var cmat: StandardMaterial3D = StandardMaterial3D.new()
	cmat.albedo_color = Color(0.2, 0.9, 1.0, 0.65)
	cmat.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	cmat.emission_enabled = true
	cmat.emission = Color(0.2, 0.9, 1.0, 1.0)
	cmat.emission_energy_multiplier = 1.1
	_cursor_mesh.material_override = cmat
	_cursor_mesh.set_meta("ground_surface", true)
	_cursor_mesh.set_meta("allow_float", true)
	_cursor_mesh.visible = false
	_pad_root.add_child(_cursor_mesh)

	_mission_label = Label3D.new()
	_mission_label.name = "VoxelMissionSign"
	_mission_label.position = center_local + Vector3(0.0, 2.05, -pad_d * 0.5 - 0.15)
	_mission_label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	_mission_label.pixel_size = 0.0048
	_mission_label.font_size = 34
	_mission_label.outline_size = 8
	_mission_label.no_depth_test = false
	_mission_label.modulate = Color(1.0, 0.96, 0.82, 1.0)
	_pad_root.add_child(_mission_label)
	_refresh_sign()

func bind_player(p: Node3D) -> void:
	_player_ref = p

func _process(_delta: float) -> void:
	if _cursor_mesh == null or _player_ref == null or not is_instance_valid(_player_ref):
		return
	if _mission_idx >= _missions.size():
		_cursor_mesh.visible = false
		return
	var cell: Vector2i = _nearest_cell(_player_ref.global_position, true)
	if cell.x >= 0:
		_cursor_mesh.visible = true
		_cursor_mesh.position = Vector3(float(cell.x) * CELL_M, 0.09, float(cell.y) * CELL_M)
	else:
		_cursor_mesh.visible = false

func select_palette(idx: int) -> String:
	if _palette.is_empty():
		return ""
	_active_palette_idx = clampi(idx, 0, _palette.size() - 1)
	var item: Dictionary = _palette[_active_palette_idx] as Dictionary
	return "Selected Pigment: %s (%d)" % [str(item.get("label", "Stone")), _active_palette_idx + 1]

func try_interact(player_pos: Vector3) -> Dictionary:
	if _mission_idx >= _missions.size():
		return {"handled": false}
	var cell: Vector2i = _nearest_cell(player_pos, true)
	if cell.x < 0:
		return {"handled": false}

	var pal: Dictionary = _palette[_active_palette_idx] as Dictionary
	var pid: String = str(pal.get("id", "gold"))
	var hex: String = str(pal.get("hex", "#F4A261"))
	_spawn_block(cell, pid, hex)

	var solved: bool = _check_active_mission()
	var msg: String = "Placed %s block (%d on pad)" % [str(pal.get("label", pid)), _placed.size()]
	if solved:
		var m: Dictionary = _missions[_mission_idx] as Dictionary
		msg = "Mission Verified! " + str(m.get("success_text", "Great fraction build!"))
		_mission_idx += 1
		if _mission_idx < _missions.size():
			_clear_blocks()
		_refresh_sign()
		progress_changed.emit(_mission_idx, _missions.size(), msg)
	else:
		_refresh_sign()
	return {"handled": true, "message": msg, "mission_solved": solved}

func try_remove(player_pos: Vector3) -> Dictionary:
	var cell: Vector2i = _nearest_cell(player_pos, false)
	if cell.x < 0 or not _placed.has(cell):
		return {"handled": false}
	var entry: Dictionary = _placed[cell] as Dictionary
	var n: Node = entry.get("node", null)
	if n != null and is_instance_valid(n):
		n.queue_free()
	_placed.erase(cell)
	_refresh_sign()
	return {"handled": true, "message": "Removed block (%d left on pad)" % _placed.size()}

func _nearest_cell(world_pos: Vector3, want_empty: bool) -> Vector2i:
	var pad_center: Vector3 = _grid_origin + Vector3((float(_grid_w) - 1.0) * 0.5 * CELL_M, 0.0, (float(_grid_d) - 1.0) * 0.5 * CELL_M)
	if Vector2(world_pos.x - pad_center.x, world_pos.z - pad_center.z).length() > maxf(float(_grid_w), float(_grid_d)) * 1.15 + 2.5:
		return Vector2i(-1, -1)
	var best: Vector2i = Vector2i(-1, -1)
	var best_d: float = 999.0
	for gx in range(_grid_w):
		for gz in range(_grid_d):
			var c: Vector2i = Vector2i(gx, gz)
			var occupied: bool = _placed.has(c)
			if want_empty and occupied:
				continue
			if not want_empty and not occupied:
				continue
			var wp: Vector3 = _cell_world_pos(c)
			var d: float = Vector2(world_pos.x - wp.x, world_pos.z - wp.z).length()
			if d < best_d:
				best_d = d
				best = c
	return best

func _cell_world_pos(c: Vector2i) -> Vector3:
	return _grid_origin + Vector3(float(c.x) * CELL_M, 0.0, float(c.y) * CELL_M)

func _spawn_block(cell: Vector2i, pid: String, hex_col: String) -> void:
	var blk: Node3D = Node3D.new()
	blk.name = "VoxelBlock_%d_%d" % [cell.x, cell.y]
	blk.position = _cell_world_pos(cell)
	blk.set_meta("wishsmith_entity", true)
	_blocks_root.add_child(blk)

	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html(hex_col)
	mat.roughness = 0.65

	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = "CubeMesh"
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.86, 0.82, 0.86)
	mi.mesh = bm
	mi.material_override = mat
	mi.position = Vector3(0.0, 0.41, 0.0)
	mi.set_meta("submesh_part", true)
	blk.add_child(mi)

	var cap: MeshInstance3D = MeshInstance3D.new()
	cap.name = "CubeBevelCap"
	var cap_m: BoxMesh = BoxMesh.new()
	cap_m.size = Vector3(0.72, 0.08, 0.72)
	cap.mesh = cap_m
	var cap_mat: StandardMaterial3D = StandardMaterial3D.new()
	cap_mat.albedo_color = Color.html(hex_col).lightened(0.18)
	cap_mat.roughness = 0.5
	cap.material_override = cap_mat
	cap.position = Vector3(0.0, 0.86, 0.0)
	cap.set_meta("submesh_part", true)
	blk.add_child(cap)

	_placed[cell] = {"palette_id": pid, "node": blk}

func _clear_blocks() -> void:
	for k in _placed.keys():
		var n: Node = (_placed[k] as Dictionary).get("node", null)
		if n != null and is_instance_valid(n):
			n.queue_free()
	_placed.clear()

func _check_active_mission() -> bool:
	if _mission_idx >= _missions.size():
		return false
	var m: Dictionary = _missions[_mission_idx] as Dictionary
	var val: Dictionary = m.get("validator", {})
	var req_total: int = int(val.get("total_blocks", 4))
	if _placed.size() != req_total:
		return false
	var ratios: Dictionary = val.get("ratios", {})
	if not ratios.is_empty():
		var counts: Dictionary = {}
		for entry in _placed.values():
			var pid: String = str((entry as Dictionary).get("palette_id", ""))
			counts[pid] = int(counts.get(pid, 0)) + 1
		for k in ratios.keys():
			var want_n: int = roundi(float(ratios[k]) * float(req_total))
			if int(counts.get(str(k), 0)) != want_n:
				return false
	return true

func _refresh_sign() -> void:
	if _mission_label == null:
		return
	if _mission_idx >= _missions.size():
		_mission_label.text = "All %d Voxel Builds Certified!" % _missions.size()
		return
	var m: Dictionary = _missions[_mission_idx] as Dictionary
	_mission_label.text = "Build %d/%d: %s (%d blocks)" % [_mission_idx + 1, _missions.size(), str(m.get("prompt", "")), _placed.size()]

func get_status_prompt() -> String:
	if _mission_idx >= _missions.size():
		return "All Voxel Builds Certified!"
	var m: Dictionary = _missions[_mission_idx] as Dictionary
	var pal: Dictionary = _palette[_active_palette_idx] as Dictionary if not _palette.is_empty() else {}
	return "Build %d/%d: %s  [1-3 Pigment: %s | E/A Place | Q Break]" % [
		_mission_idx + 1, _missions.size(), str(m.get("prompt", "")), str(pal.get("label", "Stone"))
	]

# Read-only sensory state for real InputEventAction playtest bot (never mutates state)
func get_bot_observation() -> Dictionary:
	if _mission_idx >= _missions.size():
		return {"kind": "voxel_builder", "done": true, "completed": _mission_idx, "total": _missions.size()}
	var m: Dictionary = _missions[_mission_idx] as Dictionary
	var val: Dictionary = m.get("validator", {})
	var req_total: int = int(val.get("total_blocks", 4))
	var ratios: Dictionary = val.get("ratios", {})
	var counts: Dictionary = {}
	for entry in _placed.values():
		var pid: String = str((entry as Dictionary).get("palette_id", ""))
		counts[pid] = int(counts.get(pid, 0)) + 1
	var desired_choice_idx: int = 0
	for i in range(_palette.size()):
		var pid: String = str((_palette[i] as Dictionary).get("id", ""))
		if ratios.has(pid):
			var want_n: int = roundi(float(ratios[pid]) * float(req_total))
			if int(counts.get(pid, 0)) < want_n:
				desired_choice_idx = i
				break
	var pad_center: Vector3 = _grid_origin + Vector3((float(_grid_w) - 1.0) * 0.5 * CELL_M, 0.0, (float(_grid_d) - 1.0) * 0.5 * CELL_M)
	return {
		"kind": "voxel_builder",
		"done": false,
		"completed": _mission_idx,
		"total": _missions.size(),
		"target_pos": pad_center,
		"desired_choice_idx": desired_choice_idx,
		"active_choice_idx": _active_palette_idx,
	}
