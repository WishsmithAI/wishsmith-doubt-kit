# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Technique Kit 2: Creature Habitat Encounter & Field Album (wishsmith.recipe/2)
# Players walk into meadow habitat patches, read ecological clues, pick a token (1/2/3), and toss it (E/A) to befriend wild critters.

signal progress_changed(done_count: int, total_count: int, banner_text: String)

var _tokens: Array = []
var _habitats: Array = []
var _active_token_idx: int = 0
var _befriended: Dictionary = {}
var _flying_tokens: Array = []

func setup(kit_cfg: Dictionary, ground_y: float, _pantry_map: Dictionary = {}) -> void:
	name = "CreatureKit"
	_tokens = kit_cfg.get("token_types", [
		{"id": "producer_leaf", "label": "Producer Leaf", "color": "#52B788"},
		{"id": "pollinator_bloom", "label": "Pollinator Bloom", "color": "#FFB703"},
		{"id": "decomposer_log", "label": "Decomposer Log", "color": "#8ECAE6"}
	])
	_habitats = []
	_active_token_idx = 0
	_befriended.clear()

	for h_val in kit_cfg.get("habitats", []):
		if not (h_val is Dictionary):
			continue
		var h: Dictionary = h_val
		var zid: String = str(h.get("zone_id", "habitat"))
		var at_arr: Array = h.get("at", [0.0, ground_y, -5.0])
		var pos: Vector3 = Vector3(float(at_arr[0]), ground_y, float(at_arr[2]))
		var col_hex: String = str(h.get("color", "#52B788"))

		var root: Node3D = Node3D.new()
		root.name = "Habitat_" + zid
		root.position = pos
		root.set_meta("wishsmith_entity", true)
		add_child(root)

		# Glowing meadow habitat ring (flat on ground)
		var ring_mi: MeshInstance3D = MeshInstance3D.new()
		ring_mi.name = "HabitatPad"
		var cyl: CylinderMesh = CylinderMesh.new()
		cyl.top_radius = 1.65
		cyl.bottom_radius = 1.75
		cyl.height = 0.08
		ring_mi.mesh = cyl
		var rmat: StandardMaterial3D = StandardMaterial3D.new()
		rmat.albedo_color = Color.html(col_hex)
		rmat.roughness = 0.85
		ring_mi.material_override = rmat
		ring_mi.position = Vector3(0.0, 0.04, 0.0)
		ring_mi.set_meta("submesh_part", true)
		root.add_child(ring_mi)

		# Multi-part friendly wild critter resting cleanly at y = 0
		var crit_root: Node3D = Node3D.new()
		crit_root.name = "WildCritterRig"
		root.add_child(crit_root)

		var crit_mat: StandardMaterial3D = StandardMaterial3D.new()
		crit_mat.albedo_color = Color.html(col_hex).lightened(0.12)
		crit_mat.roughness = 0.58
		var accent_mat: StandardMaterial3D = StandardMaterial3D.new()
		accent_mat.albedo_color = Color.html(col_hex).darkened(0.28)
		accent_mat.roughness = 0.65
		var eye_mat: StandardMaterial3D = StandardMaterial3D.new()
		eye_mat.albedo_color = Color(0.08, 0.08, 0.12, 1.0)

		_add_part(crit_root, Vector3(0.68, 0.44, 0.78), Vector3(0.0, 0.30, 0.0), crit_mat, "Torso")
		for lx in [-0.22, 0.22]:
			for lz in [-0.24, 0.24]:
				_add_part(crit_root, Vector3(0.14, 0.16, 0.14), Vector3(lx, 0.08, lz), accent_mat, "Paw")
		_add_part(crit_root, Vector3(0.50, 0.42, 0.46), Vector3(0.0, 0.64, 0.26), crit_mat, "Head")
		_add_part(crit_root, Vector3(0.14, 0.24, 0.10), Vector3(-0.18, 0.94, 0.22), accent_mat, "EarL")
		_add_part(crit_root, Vector3(0.14, 0.24, 0.10), Vector3(0.18, 0.94, 0.22), accent_mat, "EarR")
		_add_part(crit_root, Vector3(0.08, 0.08, 0.06), Vector3(-0.12, 0.68, 0.50), eye_mat, "EyeL")
		_add_part(crit_root, Vector3(0.08, 0.08, 0.06), Vector3(0.12, 0.68, 0.50), eye_mat, "EyeR")
		_add_part(crit_root, Vector3(0.16, 0.16, 0.32), Vector3(0.0, 0.42, -0.48), accent_mat, "Tail")

		var lbl: Label3D = Label3D.new()
		lbl.name = "HabitatClue"
		lbl.text = "%s\n%s" % [str(h.get("species_name", zid)), str(h.get("clue", ""))]
		lbl.position = Vector3(0.0, 1.85, 0.0)
		lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		lbl.pixel_size = 0.0044
		lbl.font_size = 28
		lbl.outline_size = 6
		lbl.no_depth_test = false
		lbl.modulate = Color(1.0, 0.98, 0.88, 1.0)
		root.add_child(lbl)

		_habitats.append({"id": zid, "node": root, "rig": crit_root, "label": lbl, "ring": ring_mi, "data": h})

func _add_part(parent: Node3D, sz: Vector3, pos: Vector3, mat: StandardMaterial3D, nm: String) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = nm
	var bm: BoxMesh = BoxMesh.new()
	bm.size = sz
	mi.mesh = bm
	mi.material_override = mat
	mi.position = pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
	return mi

func select_token(idx: int) -> String:
	if _tokens.is_empty():
		return ""
	_active_token_idx = clampi(idx, 0, _tokens.size() - 1)
	var tok: Dictionary = _tokens[_active_token_idx] as Dictionary
	return "Active Habitat Token: %s (%d)" % [str(tok.get("label", "Token")), _active_token_idx + 1]

func try_interact(player_pos: Vector3) -> Dictionary:
	var best: Dictionary = {}
	var best_d: float = 4.6
	for h in _habitats:
		var node: Node3D = h["node"] as Node3D
		var d: float = Vector2(player_pos.x - node.global_position.x, player_pos.z - node.global_position.z).length()
		if d < best_d:
			best_d = d
			best = h
	if best.is_empty():
		return {"handled": false}

	var zid: String = str(best["id"])
	var data: Dictionary = best["data"] as Dictionary
	var species: String = str(data.get("species_name", zid))
	if _befriended.has(zid):
		return {"handled": true, "message": "%s is already recorded in your Field Album!" % species}

	var tok: Dictionary = _tokens[_active_token_idx] as Dictionary
	var tok_id: String = str(tok.get("id", ""))
	var req_id: String = str(data.get("required_token", ""))
	_spawn_toss_visual(player_pos + Vector3(0.0, 1.1, 0.0), (best["node"] as Node3D).global_position + Vector3(0.0, 0.6, 0.0), str(tok.get("color", "#FFD166")))

	if tok_id == req_id:
		_befriended[zid] = true
		var lbl: Label3D = best["label"] as Label3D
		lbl.text = "%s — Befriended! (%s)" % [species, str(tok.get("label", tok_id))]
		lbl.modulate = Color(0.62, 1.0, 0.72, 1.0)
		var msg: String = "Befriended %s! %s" % [species, str(data.get("fact", "Added to Field Album!"))]
		progress_changed.emit(_befriended.size(), _habitats.size(), msg)
		return {"handled": true, "message": msg, "befriended": true}
	else:
		var msg_try: String = "%s sniffed the %s... Check its clue and try another token (1, 2, or 3)!" % [species, str(tok.get("label", tok_id))]
		return {"handled": true, "message": msg_try, "befriended": false}

func _spawn_toss_visual(from_p: Vector3, to_p: Vector3, hex_col: String) -> void:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = "TossedToken"
	var sm: SphereMesh = SphereMesh.new()
	sm.radius = 0.16
	sm.height = 0.32
	mi.mesh = sm
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html(hex_col)
	mat.emission_enabled = true
	mat.emission = Color.html(hex_col)
	mat.emission_energy_multiplier = 1.2
	mi.material_override = mat
	mi.set_meta("allow_float", true)
	mi.position = from_p
	add_child(mi)
	_flying_tokens.append({"node": mi, "from": from_p, "to": to_p, "t": 0.0})

func _process(delta: float) -> void:
	var keep: Array = []
	for ft_val in _flying_tokens:
		var ft: Dictionary = ft_val as Dictionary
		var t: float = float(ft["t"]) + delta * 3.0
		var n: MeshInstance3D = ft["node"] as MeshInstance3D
		if t >= 1.0 or not is_instance_valid(n):
			if is_instance_valid(n):
				n.queue_free()
			continue
		ft["t"] = t
		var a: Vector3 = ft["from"] as Vector3
		var b: Vector3 = ft["to"] as Vector3
		var p: Vector3 = a.lerp(b, t)
		p.y += sin(t * PI) * 1.1
		n.position = p
		keep.append(ft)
	_flying_tokens = keep

func get_status_prompt() -> String:
	var tok: Dictionary = _tokens[_active_token_idx] as Dictionary if not _tokens.is_empty() else {}
	return "Field Album: %d/%d Critters  [1-3 Token: %s | E/A Toss Token]" % [
		_befriended.size(), _habitats.size(), str(tok.get("label", "Token"))
	]

func get_album_summary() -> String:
	var lines: Array[String] = []
	for h in _habitats:
		var zid: String = str(h["id"])
		var d: Dictionary = h["data"] as Dictionary
		var mark: String = "[OK]" if _befriended.has(zid) else "[  ]"
		lines.append("%s %s — %s" % [mark, str(d.get("species_name", zid)), str(d.get("clue", ""))])
	return "\n".join(lines)

func get_bot_observation() -> Dictionary:
	for h in _habitats:
		var zid: String = str(h["id"])
		if _befriended.has(zid):
			continue
		var d: Dictionary = h["data"] as Dictionary
		var req_id: String = str(d.get("required_token", ""))
		var want_idx: int = 0
		for i in range(_tokens.size()):
			if str((_tokens[i] as Dictionary).get("id", "")) == req_id:
				want_idx = i
				break
		return {
			"kind": "creature_collector",
			"done": false,
			"completed": _befriended.size(),
			"total": _habitats.size(),
			"target_pos": (h["node"] as Node3D).global_position,
			"desired_choice_idx": want_idx,
			"active_choice_idx": _active_token_idx,
		}
	return {"kind": "creature_collector", "done": true, "completed": _befriended.size(), "total": _habitats.size()}
