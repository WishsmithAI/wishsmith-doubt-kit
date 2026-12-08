# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Technique Kit 3: Cozy Village Story Mail Delivery & Reading Nook Unlock (wishsmith.recipe/2)
# Players pick up physical First/Next/Last story postcards, carry them visibly, deliver to cottage mailboxes, and unlock Reading Nook furniture.

signal progress_changed(done_count: int, total_count: int, banner_text: String)
signal nook_prop_unlocked(prop_cfg: Dictionary)

var _steps: Array = []
var _step_idx: int = 0
var _carrying: bool = false
var _carried_visual: MeshInstance3D = null
var _player_ref: Node3D = null

func setup(kit_cfg: Dictionary, ground_y: float, _pantry_map: Dictionary = {}) -> void:
	name = "CozyKit"
	_steps = []
	_step_idx = 0
	_carrying = false

	var route: Array = kit_cfg.get("mail_route", [])
	for r_val in route:
		if not (r_val is Dictionary):
			continue
		var r: Dictionary = r_val
		var order_n: int = int(r.get("step_order", _steps.size() + 1))
		var p_at: Array = r.get("pickup_at", [-4.0, ground_y, -3.0])
		var m_at: Array = r.get("mailbox_at", [6.0, ground_y, -6.0])
		var tag: String = str(r.get("event_tag", "Step %d" % order_n))
		var target_lbl: String = str(r.get("target_label", "Cottage Mailbox"))

		# Story Postcard Pedestal
		var ped: StaticBody3D = StaticBody3D.new()
		ped.name = "MailPedestal_%d" % order_n
		ped.position = Vector3(float(p_at[0]), ground_y, float(p_at[2]))
		ped.set_meta("wishsmith_entity", true)
		add_child(ped)
		_add_box(ped, Vector3(0.9, 0.85, 0.9), Vector3(0.0, 0.425, 0.0), "#D4A373", "PedestalBase")
		var card_mi: MeshInstance3D = _add_box(ped, Vector3(0.55, 0.08, 0.38), Vector3(0.0, 0.92, 0.0), "#FFD166", "PostcardMesh")
		_add_col(ped, Vector3(0.9, 0.9, 0.9), Vector3(0.0, 0.45, 0.0))
		var ped_lbl: Label3D = _add_label(ped, "%d. %s Postcard" % [order_n, tag], Vector3(0.0, 1.75, 0.0))

		# Cottage Mailbox Target
		var mbox: StaticBody3D = StaticBody3D.new()
		mbox.name = "Mailbox_%d" % order_n
		mbox.position = Vector3(float(m_at[0]), ground_y, float(m_at[2]))
		mbox.set_meta("wishsmith_entity", true)
		add_child(mbox)
		_add_box(mbox, Vector3(0.24, 1.1, 0.24), Vector3(0.0, 0.55, 0.0), "#6D597A", "Post")
		_add_box(mbox, Vector3(0.65, 0.42, 0.45), Vector3(0.0, 1.25, 0.0), "#F28482", "Box")
		_add_col(mbox, Vector3(0.7, 1.4, 0.7), Vector3(0.0, 0.7, 0.0))
		var box_lbl: Label3D = _add_label(mbox, "Deliver #%d: %s" % [order_n, target_lbl], Vector3(0.0, 2.05, 0.0))

		_steps.append({
			"order": order_n,
			"pedestal": ped,
			"card_mesh": card_mi,
			"ped_label": ped_lbl,
			"mailbox": mbox,
			"box_label": box_lbl,
			"data": r
		})

func bind_player(p: Node3D) -> void:
	_player_ref = p

func try_interact(player_pos: Vector3) -> Dictionary:
	if _step_idx >= _steps.size():
		return {"handled": false}
	var cur: Dictionary = _steps[_step_idx] as Dictionary
	var data: Dictionary = cur["data"] as Dictionary
	var tag: String = str(data.get("event_tag", "Story"))
	var ped: Node3D = cur["pedestal"] as Node3D
	var mbox: Node3D = cur["mailbox"] as Node3D

	if not _carrying:
		var dp: float = Vector2(player_pos.x - ped.global_position.x, player_pos.z - ped.global_position.z).length()
		if dp <= 3.8:
			_carrying = true
			var cm: MeshInstance3D = cur["card_mesh"] as MeshInstance3D
			cm.visible = false
			(cur["ped_label"] as Label3D).text = "%s Picked Up!" % tag
			_attach_carried_postcard()
			var msg: String = "Picked up '%s': \"%s\" -> Deliver to %s!" % [tag, str(data.get("parcel_text", "")), str(data.get("target_label", "Mailbox"))]
			return {"handled": true, "message": msg}
		return {"handled": false}
	else:
		var dm: float = Vector2(player_pos.x - mbox.global_position.x, player_pos.z - mbox.global_position.z).length()
		if dm <= 4.0:
			_carrying = false
			_remove_carried_postcard()
			(cur["box_label"] as Label3D).text = "Delivered #%d!" % int(cur["order"])
			(cur["box_label"] as Label3D).modulate = Color(0.62, 1.0, 0.72, 1.0)
			var unlock_prop: Dictionary = data.get("unlock_prop", {})
			if not unlock_prop.is_empty():
				nook_prop_unlocked.emit(unlock_prop)
			_step_idx += 1
			var msg_ok: String = "Delivered '%s' postcard! Unlocked cozy furniture in Reading Nook!" % tag
			progress_changed.emit(_step_idx, _steps.size(), msg_ok)
			return {"handled": true, "message": msg_ok, "delivered": true}
		return {"handled": false}

func _attach_carried_postcard() -> void:
	_remove_carried_postcard()
	if _player_ref == null:
		return
	_carried_visual = MeshInstance3D.new()
	_carried_visual.name = "CarriedPostcard"
	var bm: BoxMesh = BoxMesh.new()
	bm.size = Vector3(0.55, 0.08, 0.38)
	_carried_visual.mesh = bm
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html("#FFD166")
	mat.emission_enabled = true
	mat.emission = Color.html("#FFD166")
	mat.emission_energy_multiplier = 0.8
	_carried_visual.material_override = mat
	_carried_visual.position = Vector3(0.0, 1.95, 0.0)
	_carried_visual.set_meta("submesh_part", true)
	_player_ref.add_child(_carried_visual)

func _remove_carried_postcard() -> void:
	if _carried_visual != null and is_instance_valid(_carried_visual):
		_carried_visual.queue_free()
	_carried_visual = null

func _add_box(parent: Node3D, sz: Vector3, pos: Vector3, hex_col: String, nm: String) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = nm
	var b: BoxMesh = BoxMesh.new()
	b.size = sz
	mi.mesh = b
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color.html(hex_col)
	mat.roughness = 0.78
	mi.material_override = mat
	mi.position = pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
	return mi

func _add_col(body: StaticBody3D, sz: Vector3, pos: Vector3) -> void:
	var c: CollisionShape3D = CollisionShape3D.new()
	var s: BoxShape3D = BoxShape3D.new()
	s.size = sz
	c.shape = s
	c.position = pos
	body.add_child(c)

func _add_label(parent: Node3D, txt: String, pos: Vector3) -> Label3D:
	var lbl: Label3D = Label3D.new()
	lbl.text = txt
	lbl.position = pos
	lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
	lbl.pixel_size = 0.0052
	lbl.font_size = 32
	lbl.outline_size = 7
	lbl.no_depth_test = false
	lbl.modulate = Color(1.0, 0.98, 0.88, 1.0)
	parent.add_child(lbl)
	return lbl

func get_status_prompt() -> String:
	if _step_idx >= _steps.size():
		return "All %d Story Postcards Delivered! Press R to visit your decorated Reading Nook!" % _steps.size()
	var cur: Dictionary = _steps[_step_idx] as Dictionary
	var d: Dictionary = cur["data"] as Dictionary
	if _carrying:
		return "Carrying '%s' Postcard -> Deliver to %s (E / A)" % [str(d.get("event_tag", "")), str(d.get("target_label", "Mailbox"))]
	return "Step %d/%d: Pick up '%s' Postcard at Pedestal #%d (E / A)" % [_step_idx + 1, _steps.size(), str(d.get("event_tag", "")), int(cur["order"])]

func get_bot_observation() -> Dictionary:
	if _step_idx >= _steps.size():
		return {"kind": "cozy_village", "done": true, "completed": _step_idx, "total": _steps.size()}
	var cur: Dictionary = _steps[_step_idx] as Dictionary
	var target_node: Node3D = (cur["mailbox"] as Node3D) if _carrying else (cur["pedestal"] as Node3D)
	return {
		"kind": "cozy_village",
		"done": false,
		"completed": _step_idx,
		"total": _steps.size(),
		"carrying": _carrying,
		"target_pos": target_node.global_position,
	}
