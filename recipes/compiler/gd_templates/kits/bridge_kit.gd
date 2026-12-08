# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Technique Kit 4: Bridge Engineering & Simple Machines Lab (wishsmith.recipe/2)
# Players choose structural materials (1/2/3), inspect canyon spans, and press E/A to build physical 3D bridges & verify load stability.

signal progress_changed(done_count: int, total_count: int, banner_text: String)

var _materials: Array = []
var _spans: Array = []
var _active_mat_idx: int = 0
var _built_ids: Dictionary = {}

func setup(kit_cfg: Dictionary, ground_y: float, _pantry_map: Dictionary = {}) -> void:
	name = "BridgeKit"
	_materials = kit_cfg.get("materials", [
		{"id": "truss_beam", "label": "Timber Truss", "color": "#E09F3E"},
		{"id": "stone_arch", "label": "Keystone Arch", "color": "#8D99AE"},
		{"id": "cable_span", "label": "Suspension Cable", "color": "#3A86FF"}
	])
	_spans = []
	_active_mat_idx = 0
	_built_ids.clear()

	for s_val in kit_cfg.get("spans", []):
		if not (s_val is Dictionary):
			continue
		var s: Dictionary = s_val
		var sid: String = str(s.get("span_id", "span"))
		var at_arr: Array = s.get("at", [0.0, ground_y, -6.0])
		var pos: Vector3 = Vector3(float(at_arr[0]), ground_y, float(at_arr[2]))

		var root: Node3D = Node3D.new()
		root.name = "BridgeDeck_" + sid
		root.position = pos
		root.set_meta("wishsmith_entity", true)
		add_child(root)

		# Blue shallow creek channel resting cleanly at y = 0
		var creek: MeshInstance3D = _add_box(root, Vector3(3.4, 0.06, 2.2), Vector3(0.0, 0.03, 0.0), "#48CAE4", "CreekWater")
		creek.set_meta("ground_surface", true)

		# Two stone bank abutments resting on ground_y
		_add_box(root, Vector3(0.75, 0.55, 2.3), Vector3(-1.85, 0.275, 0.0), "#6C757D", "AbutmentL")
		_add_box(root, Vector3(0.75, 0.55, 2.3), Vector3(1.85, 0.275, 0.0), "#6C757D", "AbutmentR")

		# Constructed bridge container (populated when solved)
		var deck_root: Node3D = Node3D.new()
		deck_root.name = "ConstructedSpan"
		root.add_child(deck_root)

		var lbl: Label3D = Label3D.new()
		lbl.name = "SpanSign"
		lbl.text = "%s\n%s" % [str(s.get("title", sid)), str(s.get("clue", ""))]
		lbl.position = Vector3(0.0, 1.95, 0.0)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.pixel_size = 0.0044
		lbl.font_size = 28
		lbl.outline_size = 6
		lbl.no_depth_test = false
		lbl.modulate = Color(1.0, 0.96, 0.84, 1.0)
		root.add_child(lbl)

		_spans.append({"id": sid, "node": root, "deck": deck_root, "label": lbl, "data": s})

func select_palette(idx: int) -> String:
	if _materials.is_empty():
		return ""
	_active_mat_idx = clampi(idx, 0, _materials.size() - 1)
	var item: Dictionary = _materials[_active_mat_idx] as Dictionary
	return "Selected Structure: %s (%d)" % [str(item.get("label", "Beam")), _active_mat_idx + 1]

func try_interact(player_pos: Vector3) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = 4.6
	for s in _spans:
		var node: Node3D = s["node"] as Node3D
		var d: float = Vector2(player_pos.x - node.global_position.x, player_pos.z - node.global_position.z).length()
		if d < best_d:
			best_d = d
			best = s
	if best.is_empty():
		return {"handled": false}

	var sid: String = str(best["id"])
	var data: Dictionary = best["data"] as Dictionary
	var title: String = str(data.get("title", sid))
	if _built_ids.has(sid):
		return {"handled": true, "message": "%s is already load-certified!" % title}

	var mat_item: Dictionary = _materials[_active_mat_idx] as Dictionary
	var mat_id: String = str(mat_item.get("id", ""))
	var req_id: String = str(data.get("required_material", ""))
	if mat_id == req_id:
		_built_ids[sid] = true
		_build_span_mesh(best["deck"] as Node3D, mat_id, str(mat_item.get("color", "#E09F3E")))
		var lbl: Label3D = best["label"] as Label3D
		lbl.text = "%s — Certified! (%s)" % [title, str(mat_item.get("label", mat_id))]
		lbl.modulate = Color(0.60, 1.0, 0.72, 1.0)
		var msg: String = "Bridge Certified: %s! %s" % [title, str(data.get("fact", "Load test passed!"))]
		progress_changed.emit(_built_ids.size(), _spans.size(), msg)
		return {"handled": true, "message": msg, "built": true}
	else:
		var msg_try: String = "%s wobbled under test load with %s — check the clue and try material 1, 2, or 3!" % [title, str(mat_item.get("label", mat_id))]
		return {"handled": true, "message": msg_try, "built": false}

func _build_span_mesh(deck_root: Node3D, mat_id: String, hex_col: String) -> void:
	# Grounded deck roadway + structural supports resting on abutments
	_add_box(deck_root, Vector3(3.9, 0.16, 1.9), Vector3(0.0, 0.56, 0.0), hex_col, "RoadDeck")
	_add_box(deck_root, Vector3(3.9, 0.22, 0.12), Vector3(0.0, 0.75, -0.88), "#3D405B", "RailN")
	_add_box(deck_root, Vector3(3.9, 0.22, 0.12), Vector3(0.0, 0.75, 0.88), "#3D405B", "RailS")
	if mat_id == "truss_beam":
		for bx in [-1.2, 0.0, 1.2]:
			_add_box(deck_root, Vector3(0.16, 0.95, 0.16), Vector3(bx, 1.05, -0.85), hex_col, "TrussPostN")
			_add_box(deck_root, Vector3(0.16, 0.95, 0.16), Vector3(bx, 1.05, 0.85), hex_col, "TrussPostS")
		_add_box(deck_root, Vector3(2.8, 0.16, 0.16), Vector3(0.0, 1.52, -0.85), hex_col, "TopChordN")
		_add_box(deck_root, Vector3(2.8, 0.16, 0.16), Vector3(0.0, 1.52, 0.85), hex_col, "TopChordS")
	elif mat_id == "stone_arch":
		_add_box(deck_root, Vector3(0.65, 0.48, 1.75), Vector3(0.0, 0.24, 0.0), "#ADB5BD", "CenterPier")
		_add_box(deck_root, Vector3(1.1, 0.32, 1.8), Vector3(-0.9, 0.38, 0.0), hex_col, "ArchShoulderL")
		_add_box(deck_root, Vector3(1.1, 0.32, 1.8), Vector3(0.9, 0.38, 0.0), hex_col, "ArchShoulderR")
	else:
		for px in [-1.45, 1.45]:
			_add_box(deck_root, Vector3(0.22, 1.8, 0.22), Vector3(px, 0.90, -0.86), hex_col, "TowerN")
			_add_box(deck_root, Vector3(0.22, 1.8, 0.22), Vector3(px, 0.90, 0.86), hex_col, "TowerS")
		_add_box(deck_root, Vector3(3.1, 0.10, 0.10), Vector3(0.0, 1.72, -0.86), "#FFD166", "CableN")
		_add_box(deck_root, Vector3(3.1, 0.10, 0.10), Vector3(0.0, 1.72, 0.86), "#FFD166", "CableS")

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
	var item: Dictionary = _materials[_active_mat_idx] as Dictionary if not _materials.is_empty() else {}
	return "Bridges Certified: %d/%d  [1-3 Structure: %s | E/A Build & Test]" % [
		_built_ids.size(), _spans.size(), str(item.get("label", "Beam"))
	]

func get_bot_observation() -> Dictionary:
	for s in _spans:
		var sid: String = str(s["id"])
		if _built_ids.has(sid):
			continue
		var d: Dictionary = s["data"] as Dictionary
		var req_id: String = str(d.get("required_material", ""))
		var want_idx: int = 0
		for i in range(_materials.size()):
			if str((_materials[i] as Dictionary).get("id", "")) == req_id:
				want_idx = i
				break
		return {
			"kind": "bridge_engineer",
			"done": false,
			"completed": _built_ids.size(),
			"total": _spans.size(),
			"target_pos": (s["node"] as Node3D).global_position,
			"desired_choice_idx": want_idx,
			"active_choice_idx": _active_mat_idx,
		}
	return {"kind": "bridge_engineer", "done": true, "completed": _built_ids.size(), "total": _spans.size()}
