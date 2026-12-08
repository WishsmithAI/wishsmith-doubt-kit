# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends RefCounted
# Builds grounded 3D landmarks, curriculum stations, and interior rooms from recipe_baked.json.

static func _make_mat(hex_col: String, roughness: float = 0.72, metallic: float = 0.05) -> StandardMaterial3D:
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html(hex_col)
	mat.roughness = roughness
	mat.metallic = metallic
	return mat

static func _add_box_part(parent: Node3D, size_v: Vector3, local_pos: Vector3, mat: StandardMaterial3D, part_name: String = "Part") -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = part_name
	var mesh: BoxMesh = BoxMesh.new()
	mesh.size = size_v
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = local_pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
	return mi

static func _add_cyl_part(parent: Node3D, r_top: float, r_bot: float, h: float, local_pos: Vector3, mat: StandardMaterial3D, part_name: String = "CylPart") -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = part_name
	var mesh: CylinderMesh = CylinderMesh.new()
	mesh.top_radius = r_top
	mesh.bottom_radius = r_bot
	mesh.height = h
	mesh.radial_segments = 12
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = local_pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
	return mi

static func _attach_box_collider(body: StaticBody3D, size_v: Vector3, local_center: Vector3) -> void:
	var col: CollisionShape3D = CollisionShape3D.new()
	col.name = "CollisionShape3D"
	var shape: BoxShape3D = BoxShape3D.new()
	shape.size = size_v
	col.shape = shape
	col.position = local_center
	body.add_child(col)

static func _sanitize_glb_subtree(node: Node, mark_allow_float: bool = false) -> void:
	var to_remove: Array[Node] = []
	for child in node.get_children():
		if child is CollisionObject3D or child is CollisionShape3D:
			to_remove.append(child)
		else:
			if child is MeshInstance3D:
				child.set_meta("submesh_part", true)
				if mark_allow_float:
					child.set_meta("allow_float", true)
			_sanitize_glb_subtree(child, mark_allow_float)
	for rm in to_remove:
		node.remove_child(rm)
		rm.queue_free()

static func _try_instantiate_pantry(parent: Node3D, entry: Dictionary, target_h: float, mark_allow_float: bool = false) -> Node3D:
	var res_path: String = str(entry.get("res_path", ""))
	if res_path == "" or not ResourceLoader.exists(res_path):
		return null
	var res: Resource = load(res_path)
	if not (res is PackedScene):
		return null
	var inst: Node = (res as PackedScene).instantiate()
	if not (inst is Node3D):
		inst.queue_free()
		return null
	var n3d: Node3D = inst as Node3D
	n3d.name = "PantryVisual"
	var max_y: float = maxf(0.2, float(entry.get("max_y", 1.0)))
	var piv_y: float = float(entry.get("pivot_y_offset", 0.0))
	var sc: float = clampf(target_h / max_y, 0.7, 5.5)
	n3d.scale = Vector3(sc, sc, sc)
	n3d.position = Vector3(0.0, piv_y * sc, 0.0)
	if mark_allow_float:
		n3d.set_meta("allow_float", true)
	_sanitize_glb_subtree(n3d, mark_allow_float)
	parent.add_child(n3d)
	return n3d

static func build_town(parent: Node3D, town: Dictionary, genre_style: String, pantry_map: Dictionary = {}) -> void:
	var ground_y: float = float(town.get("ground_y", 0.0))
	var radius: float = float(town.get("radius_m", 40.0))
	var ground_hex: String = str(town.get("ground_color", "#74C69D"))

	var floor_body: StaticBody3D = StaticBody3D.new()
	floor_body.name = "GroundBody"
	floor_body.position = Vector3(0.0, ground_y, 0.0)
	floor_body.set_meta("ground_surface", true)
	parent.add_child(floor_body)

	_attach_box_collider(floor_body, Vector3(radius * 2.2, 1.0, radius * 2.2), Vector3(0.0, -0.5, 0.0))

	var ground_mi: MeshInstance3D = MeshInstance3D.new()
	ground_mi.name = "GroundMesh"
	var plane: PlaneMesh = PlaneMesh.new()
	plane.size = Vector2(radius * 2.1, radius * 2.1)
	ground_mi.mesh = plane
	ground_mi.material_override = _make_mat(ground_hex, 0.88, 0.0)
	ground_mi.position = Vector3(0.0, 0.0, 0.0)
	ground_mi.set_meta("ground_surface", true)
	floor_body.add_child(ground_mi)

	var plaza_mi: MeshInstance3D = MeshInstance3D.new()
	plaza_mi.name = "PlazaPad"
	var plaza_box: BoxMesh = BoxMesh.new()
	plaza_box.size = Vector3(12.0, 0.04, 12.0)
	plaza_mi.mesh = plaza_box
	plaza_mi.material_override = _make_mat("#8E8374", 0.95, 0.0)
	plaza_mi.position = Vector3(0.0, 0.02, -4.0)
	plaza_mi.set_meta("ground_surface", true)
	floor_body.add_child(plaza_mi)

	# Perimeter decorative border ring so world feels bounded
	var border_mat: StandardMaterial3D = _make_mat("#52796F", 0.9, 0.0)
	for i in range(8):
		var angle: float = float(i) * (TAU / 8.0)
		var bx: float = cos(angle) * (radius * 0.72)
		var bz: float = sin(angle) * (radius * 0.72)
		var marker: StaticBody3D = StaticBody3D.new()
		marker.name = "PerimeterStone_%d" % i
		marker.position = Vector3(bx, ground_y, bz)
		marker.set_meta("wishsmith_entity", true)
		parent.add_child(marker)
		_add_box_part(marker, Vector3(1.6, 1.0, 1.6), Vector3(0.0, 0.5, 0.0), border_mat, "Stone")
		_attach_box_collider(marker, Vector3(1.6, 1.0, 1.6), Vector3(0.0, 0.5, 0.0))

	var landmarks: Array = town.get("landmarks", [])
	var kind_counts: Dictionary = {}
	for lm_val in landmarks:
		if not (lm_val is Dictionary):
			continue
		var lm: Dictionary = lm_val
		var lkind: String = str(lm.get("kind", "quarry_block"))
		var v_idx: int = int(kind_counts.get(lkind, 0))
		kind_counts[lkind] = v_idx + 1
		_build_landmark(parent, lm, ground_y, genre_style, pantry_map, v_idx)

	# Scenic CC0 sky clouds high overhead (marked allow_float so grounding probe ignores them)
	if pantry_map.has("sky"):
		var sky_entry: Dictionary = pantry_map["sky"] as Dictionary
		var cloud_positions: Array[Vector3] = [
			Vector3(-15.0, ground_y + 11.5, -24.0),
			Vector3(9.0, ground_y + 13.0, -28.0),
			Vector3(21.0, ground_y + 12.0, -17.0),
		]
		for ci in range(cloud_positions.size()):
			var croot: Node3D = Node3D.new()
			croot.name = "SkyCloud_%d" % ci
			croot.position = cloud_positions[ci]
			croot.set_meta("allow_float", true)
			parent.add_child(croot)
			_try_instantiate_pantry(croot, sky_entry, 2.4, true)

static func _build_landmark(parent: Node3D, lm: Dictionary, ground_y: float, _genre_style: String, pantry_map: Dictionary = {}, variant_idx: int = 0) -> void:
	var lid: String = str(lm.get("id", "landmark"))
	var kind: String = str(lm.get("kind", "quarry_block"))
	var at_arr: Array = lm.get("at", [0.0, 0.0, 0.0])
	var sz_arr: Array = lm.get("size_m", [2.0, 2.0, 2.0])
	var col_hex: String = str(lm.get("color", "#D4A373"))
	var solid: bool = bool(lm.get("solid", true))
	var w: float = maxf(0.2, float(sz_arr[0]))
	var h: float = maxf(0.1, float(sz_arr[1]))
	var d: float = maxf(0.2, float(sz_arr[2]))

	var root: Node3D
	if solid:
		root = StaticBody3D.new()
	else:
		root = Node3D.new()
	root.name = "Landmark_" + lid
	root.position = Vector3(float(at_arr[0]), ground_y, float(at_arr[2]))
	root.set_meta("wishsmith_entity", true)
	parent.add_child(root)

	var used_glb: bool = false
	if kind != "arch" and kind != "pond" and pantry_map.has(kind):
		var role_entry: Dictionary = pantry_map[kind] as Dictionary
		var chosen: Dictionary = role_entry
		var variants: Array = role_entry.get("variants", [])
		if variants.size() > 0:
			chosen = variants[variant_idx % variants.size()] as Dictionary
		var glb_node: Node3D = _try_instantiate_pantry(root, chosen, h, false)
		used_glb = glb_node != null

	if not used_glb:
		var main_mat: StandardMaterial3D = _make_mat(col_hex, 0.72, 0.04)
		var trim_mat: StandardMaterial3D = _make_mat("#3D405B", 0.75, 0.1)
		var roof_mat: StandardMaterial3D = _make_mat("#E07A5F", 0.75, 0.05)

		match kind:
			"cottage":
				var wall_h: float = h * 0.65
				var roof_h: float = h * 0.35
				_add_box_part(root, Vector3(w, wall_h, d), Vector3(0.0, wall_h * 0.5, 0.0), main_mat, "Walls")
				_add_box_part(root, Vector3(w * 1.12, roof_h, d * 1.12), Vector3(0.0, wall_h + roof_h * 0.5, 0.0), roof_mat, "Roof")
				_add_box_part(root, Vector3(w * 0.25, wall_h * 0.6, 0.12), Vector3(0.0, wall_h * 0.3, d * 0.5 + 0.04), trim_mat, "Door")
			"arch":
				var col_w: float = maxf(0.6, w * 0.22)
				var leg_h: float = h * 0.78
				var top_h: float = h * 0.22
				_add_box_part(root, Vector3(col_w, leg_h, d), Vector3(-w * 0.5 + col_w * 0.5, leg_h * 0.5, 0.0), main_mat, "PillarL")
				_add_box_part(root, Vector3(col_w, leg_h, d), Vector3(w * 0.5 - col_w * 0.5, leg_h * 0.5, 0.0), main_mat, "PillarR")
				_add_box_part(root, Vector3(w, top_h, d * 1.08), Vector3(0.0, leg_h + top_h * 0.5, 0.0), trim_mat, "Lintel")
			"quarry_block":
				_add_box_part(root, Vector3(w, h * 0.6, d), Vector3(0.0, h * 0.3, 0.0), main_mat, "BaseStep")
				_add_box_part(root, Vector3(w * 0.68, h * 0.4, d * 0.68), Vector3(0.0, h * 0.8, 0.0), _make_mat("#F4A261"), "TopStep")
			"tree":
				var trunk_h: float = h * 0.45
				var crown_h: float = h * 0.55
				_add_cyl_part(root, w * 0.16, w * 0.22, trunk_h, Vector3(0.0, trunk_h * 0.5, 0.0), _make_mat("#7F5539"), "Trunk")
				_add_cyl_part(root, w * 0.2, w * 0.55, crown_h, Vector3(0.0, trunk_h + crown_h * 0.5, 0.0), main_mat, "Canopy")
			"lantern":
				var post_h: float = h * 0.78
				var lamp_h: float = h * 0.22
				_add_cyl_part(root, w * 0.2, w * 0.25, post_h, Vector3(0.0, post_h * 0.5, 0.0), trim_mat, "Post")
				var glow_mat: StandardMaterial3D = _make_mat(col_hex, 0.3, 0.0)
				glow_mat.emission_enabled = true
				glow_mat.emission = Color.html(col_hex)
				glow_mat.emission_energy_multiplier = 1.6
				_add_box_part(root, Vector3(w * 0.75, lamp_h, d * 0.75), Vector3(0.0, post_h + lamp_h * 0.5, 0.0), glow_mat, "LanternHead")
			"tall_grass":
				for b in range(3):
					var ox: float = (float(b) - 1.0) * (w * 0.26)
					_add_box_part(root, Vector3(w * 0.22, h, d * 0.22), Vector3(ox, h * 0.5, 0.0), main_mat, "Blade_%d" % b)
			_:
				_add_box_part(root, Vector3(w, h, d), Vector3(0.0, h * 0.5, 0.0), main_mat, "Body")

	if solid and root is StaticBody3D:
		_attach_box_collider(root as StaticBody3D, Vector3(w, h, d), Vector3(0.0, h * 0.5, 0.0))

static func build_stations(parent: Node3D, stations: Array, ground_y: float) -> Array:
	var built: Array = []
	for st_val in stations:
		if not (st_val is Dictionary):
			continue
		var st: Dictionary = st_val
		var sid: String = str(st.get("id", "station"))
		var at_arr: Array = st.get("at", [0.0, 0.0, 0.0])
		var col_hex: String = str(st.get("color", "#3A86FF"))

		var body: StaticBody3D = StaticBody3D.new()
		body.name = "Station_" + sid
		body.position = Vector3(float(at_arr[0]), ground_y, float(at_arr[2]))
		body.set_meta("wishsmith_entity", true)
		body.set_meta("station_id", sid)
		parent.add_child(body)

		var base_mat: StandardMaterial3D = _make_mat("#EAEAEA", 0.55, 0.1)
		var glow_mat: StandardMaterial3D = _make_mat(col_hex, 0.35, 0.15)
		glow_mat.emission_enabled = true
		glow_mat.emission = Color.html(col_hex)
		glow_mat.emission_energy_multiplier = 1.4

		_add_box_part(body, Vector3(1.5, 0.35, 1.5), Vector3(0.0, 0.175, 0.0), base_mat, "Plinth")
		_add_cyl_part(body, 0.35, 0.45, 1.25, Vector3(0.0, 0.35 + 0.625, 0.0), glow_mat, "Beacon")
		_add_box_part(body, Vector3(0.95, 0.55, 0.18), Vector3(0.0, 1.85, 0.0), _make_mat("#264653"), "SignBoard")
		_attach_box_collider(body, Vector3(1.5, 1.6, 1.5), Vector3(0.0, 0.8, 0.0))

		var label: Label3D = Label3D.new()
		label.name = "StationTitle"
		label.text = str(st.get("title", sid))
		label.position = Vector3(0.0, 2.42, 0.0)
		label.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		label.pixel_size = 0.0055
		label.no_depth_test = false
		label.font_size = 42
		label.modulate = Color(1.0, 0.98, 0.88, 1.0)
		label.outline_size = 10
		body.add_child(label)

		built.append({"id": sid, "node": body, "data": st, "completed": false})
	return built

static func build_room(parent: Node3D, room: Dictionary) -> void:
	var floor_y: float = float(room.get("floor_y", 0.0))
	var sz: Array = room.get("size_m", [12.0, 4.5, 12.0])
	var w: float = maxf(4.0, float(sz[0]))
	var h: float = maxf(2.8, float(sz[1]))
	var d: float = maxf(4.0, float(sz[2]))
	var wall_hex: String = str(room.get("wall_color", "#EAE2B7"))
	var floor_hex: String = str(room.get("floor_color", "#8D99AE"))

	var floor_body: StaticBody3D = StaticBody3D.new()
	floor_body.name = "RoomFloorBody"
	floor_body.position = Vector3(0.0, floor_y, 0.0)
	floor_body.set_meta("ground_surface", true)
	parent.add_child(floor_body)
	_attach_box_collider(floor_body, Vector3(w, 1.0, d), Vector3(0.0, -0.5, 0.0))

	var floor_mi: MeshInstance3D = MeshInstance3D.new()
	floor_mi.name = "RoomFloorMesh"
	var plane: PlaneMesh = PlaneMesh.new()
	plane.size = Vector2(w, d)
	floor_mi.mesh = plane
	var floor_mat: StandardMaterial3D = _make_mat(floor_hex, 0.94, 0.0)
	floor_mat.albedo_color = floor_mat.albedo_color.darkened(0.25)
	floor_mi.material_override = floor_mat
	floor_mi.set_meta("ground_surface", true)
	floor_body.add_child(floor_mi)

	var wall_mat: StandardMaterial3D = _make_mat(wall_hex, 0.96, 0.0)
	wall_mat.albedo_color = wall_mat.albedo_color.darkened(0.32)
	var wall_specs: Array = [
		["WallNorth", Vector3(w, h, 0.3), Vector3(0.0, h * 0.5, -d * 0.5)],
		["WallWest", Vector3(0.3, h, d), Vector3(-w * 0.5, h * 0.5, 0.0)],
		["WallEast", Vector3(0.3, h, d), Vector3(w * 0.5, h * 0.5, 0.0)],
	]
	for ws in wall_specs:
		var wb: StaticBody3D = StaticBody3D.new()
		wb.name = str(ws[0])
		wb.position = Vector3(0.0, floor_y, 0.0)
		wb.set_meta("wishsmith_entity", true)
		parent.add_child(wb)
		_add_box_part(wb, ws[1] as Vector3, ws[2] as Vector3, wall_mat, "WallMesh")
		_attach_box_collider(wb, ws[1] as Vector3, ws[2] as Vector3)

	var props: Array = room.get("props", [])
	for pr_val in props:
		if not (pr_val is Dictionary):
			continue
		spawn_room_prop(parent, pr_val as Dictionary, floor_y)

static func spawn_room_prop(room_root: Node3D, pr: Dictionary, floor_y: float) -> void:
	var pid: String = str(pr.get("id", "prop"))
	var kind: String = str(pr.get("kind", "crate"))
	var pat: Array = pr.get("at", [0.0, 0.0, 0.0])
	var psz: Array = pr.get("size_m", [1.0, 1.0, 1.0])
	var pcol: String = str(pr.get("color", "#B07D4F"))
	var solid: bool = bool(pr.get("solid", true))
	var pw: float = maxf(0.2, float(psz[0]))
	var ph: float = maxf(0.06, float(psz[1]))
	var pd: float = maxf(0.2, float(psz[2]))

	var prop_node: Node3D = StaticBody3D.new() if solid else Node3D.new()
	prop_node.name = "Prop_" + pid
	prop_node.position = Vector3(float(pat[0]), floor_y, float(pat[2]))
	prop_node.set_meta("wishsmith_entity", true)
	room_root.add_child(prop_node)

	var base_mat: StandardMaterial3D = _make_mat(pcol, 0.78, 0.04)
	var dark_mat: StandardMaterial3D = _make_mat(pcol, 0.85, 0.02)
	dark_mat.albedo_color = dark_mat.albedo_color.darkened(0.26)
	var accent_mat: StandardMaterial3D = _make_mat("#F4A261", 0.65, 0.05)

	match kind:
		"desk", "workbench", "table":
			var leg_h: float = ph * 0.82
			var top_h: float = ph * 0.18
			var lx: float = pw * 0.42
			var lz: float = pd * 0.40
			for sx in [-1.0, 1.0]:
				for sz in [-1.0, 1.0]:
					_add_box_part(prop_node, Vector3(0.11, leg_h, 0.11), Vector3(sx * lx, leg_h * 0.5, sz * lz), dark_mat, "Leg")
			_add_box_part(prop_node, Vector3(pw, top_h, pd), Vector3(0.0, leg_h + top_h * 0.5, 0.0), base_mat, "TableTop")
			_add_box_part(prop_node, Vector3(pw * 0.24, 0.06, pd * 0.30), Vector3(-pw * 0.18, ph + 0.03, 0.0), _make_mat("#457B9D"), "OpenBook")
		"bookshelf":
			_add_box_part(prop_node, Vector3(pw, ph, pd * 0.22), Vector3(0.0, ph * 0.5, -pd * 0.39), dark_mat, "BackBoard")
			_add_box_part(prop_node, Vector3(0.12, ph, pd), Vector3(-pw * 0.46, ph * 0.5, 0.0), base_mat, "SideL")
			_add_box_part(prop_node, Vector3(0.12, ph, pd), Vector3(pw * 0.46, ph * 0.5, 0.0), base_mat, "SideR")
			var book_cols: Array[String] = ["#E76F51", "#2A9D8F", "#E9C46A", "#457B9D"]
			for s in range(4):
				var sy: float = ph * (0.04 + float(s) * 0.30)
				_add_box_part(prop_node, Vector3(pw, 0.08, pd), Vector3(0.0, sy, 0.0), base_mat, "Shelf_%d" % s)
				if s < 3:
					for b in range(4):
						var bx: float = -pw * 0.30 + float(b) * (pw * 0.20)
						_add_box_part(prop_node, Vector3(pw * 0.14, ph * 0.20, pd * 0.58), Vector3(bx, sy + ph * 0.12, 0.05), _make_mat(book_cols[(s + b) % 4]), "Book_%d_%d" % [s, b])
		"lamp":
			var base_h: float = ph * 0.10
			var stem_h: float = ph * 0.62
			var shade_h: float = ph * 0.28
			_add_cyl_part(prop_node, pw * 0.42, pw * 0.48, base_h, Vector3(0.0, base_h * 0.5, 0.0), dark_mat, "LampBase")
			_add_cyl_part(prop_node, 0.06, 0.07, stem_h, Vector3(0.0, base_h + stem_h * 0.5, 0.0), dark_mat, "LampStem")
			var shade_mat: StandardMaterial3D = _make_mat(pcol, 0.4, 0.0)
			shade_mat.emission_enabled = true
			shade_mat.emission = Color.html(pcol)
			shade_mat.emission_energy_multiplier = 0.75
			_add_cyl_part(prop_node, pw * 0.32, pw * 0.54, shade_h, Vector3(0.0, base_h + stem_h + shade_h * 0.5, 0.0), shade_mat, "LampShade")
		"chair":
			var seat_h: float = ph * 0.45
			_add_box_part(prop_node, Vector3(pw, seat_h, pd), Vector3(0.0, seat_h * 0.5, 0.0), base_mat, "Seat")
			_add_box_part(prop_node, Vector3(pw, ph * 0.55, pd * 0.24), Vector3(0.0, seat_h + ph * 0.275, -pd * 0.38), dark_mat, "Backrest")
			_add_box_part(prop_node, Vector3(pw * 0.16, ph * 0.22, pd * 0.85), Vector3(-pw * 0.42, seat_h + ph * 0.11, 0.0), dark_mat, "ArmL")
			_add_box_part(prop_node, Vector3(pw * 0.16, ph * 0.22, pd * 0.85), Vector3(pw * 0.42, seat_h + ph * 0.11, 0.0), dark_mat, "ArmR")
		"plant":
			var pot_h: float = ph * 0.38
			_add_cyl_part(prop_node, pw * 0.38, pw * 0.28, pot_h, Vector3(0.0, pot_h * 0.5, 0.0), _make_mat("#BC6C25"), "Pot")
			_add_cyl_part(prop_node, pw * 0.14, pw * 0.46, ph * 0.62, Vector3(0.0, pot_h + ph * 0.31, 0.0), base_mat, "Foliage")
		"rug":
			_add_box_part(prop_node, Vector3(pw, ph, pd), Vector3(0.0, ph * 0.5, 0.0), base_mat, "RugBase")
			_add_box_part(prop_node, Vector3(pw * 0.78, ph * 0.4, pd * 0.74), Vector3(0.0, ph * 0.9, 0.0), accent_mat, "RugPattern")
		_:
			_add_box_part(prop_node, Vector3(pw, ph, pd), Vector3(0.0, ph * 0.5, 0.0), base_mat, "PropMesh")
			_add_box_part(prop_node, Vector3(pw * 0.86, ph * 0.12, pd * 0.86), Vector3(0.0, ph + ph * 0.06, 0.0), dark_mat, "PropTrim")

	if solid and prop_node is StaticBody3D:
		_attach_box_collider(prop_node as StaticBody3D, Vector3(pw, ph, pd), Vector3(0.0, ph * 0.5, 0.0))
