# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Grounded procedural character/creature rig with deterministic animation loop.

var char_id: String = ""
var role: String = "villager"
var anim_kind: String = "idle_bob"
var anim_fps: int = 24
var anim_amp: float = 0.05
var dialog_lines: Array = []

var _visual_root: Node3D = null
var _head_node: Node3D = null
var _arm_l: Node3D = null
var _arm_r: Node3D = null
var _time_acc: float = 0.0
var _base_y: float = 0.0

func setup_character(ch: Dictionary, anim_cfg: Dictionary) -> void:
	char_id = str(ch.get("id", "char"))
	role = str(ch.get("role", "villager"))
	dialog_lines = ch.get("dialog_lines", [])
	anim_kind = str(anim_cfg.get("kind", "idle_bob"))
	anim_fps = int(anim_cfg.get("fps", 24))
	anim_amp = float(anim_cfg.get("amplitude_m", 0.05))

	var h: float = clampf(float(ch.get("height_m", 1.5)), 0.4, 3.0)
	var pal: Dictionary = ch.get("palette", {})
	var c_prim: Color = Color.html(str(pal.get("primary", "#3A86FF")))
	var c_sec: Color = Color.html(str(pal.get("secondary", "#FFD166")))
	var c_acc: Color = Color.html(str(pal.get("accent", "#264653")))

	_visual_root = Node3D.new()
	_visual_root.name = "VisualRoot"
	add_child(_visual_root)

	var m_prim: StandardMaterial3D = _mat(c_prim)
	var m_sec: StandardMaterial3D = _mat(c_sec)
	var m_acc: StandardMaterial3D = _mat(c_acc)
	var m_eye: StandardMaterial3D = _mat(Color(0.08, 0.09, 0.12, 1.0))

	if role == "creature":
		var leg_h: float = h * 0.25
		var body_h: float = h * 0.45
		var head_h: float = h * 0.30
		_box(_visual_root, Vector3(0.16, leg_h, 0.16), Vector3(-0.18, leg_h * 0.5, 0.14), m_acc, "LegFL")
		_box(_visual_root, Vector3(0.16, leg_h, 0.16), Vector3(0.18, leg_h * 0.5, 0.14), m_acc, "LegFR")
		_box(_visual_root, Vector3(0.16, leg_h, 0.16), Vector3(-0.18, leg_h * 0.5, -0.14), m_acc, "LegBL")
		_box(_visual_root, Vector3(0.16, leg_h, 0.16), Vector3(0.18, leg_h * 0.5, -0.14), m_acc, "LegBR")
		_box(_visual_root, Vector3(0.55, body_h, 0.65), Vector3(0.0, leg_h + body_h * 0.5, 0.0), m_prim, "Body")
		_head_node = Node3D.new()
		_head_node.name = "HeadPivot"
		_head_node.position = Vector3(0.0, leg_h + body_h, 0.25)
		_visual_root.add_child(_head_node)
		_box(_head_node, Vector3(0.42, head_h, 0.40), Vector3(0.0, head_h * 0.5, 0.0), m_sec, "Head")
		_box(_head_node, Vector3(0.08, 0.08, 0.06), Vector3(-0.1, head_h * 0.6, 0.2), m_eye, "EyeL")
		_box(_head_node, Vector3(0.08, 0.08, 0.06), Vector3(0.1, head_h * 0.6, 0.2), m_eye, "EyeR")
	else:
		var leg_h: float = h * 0.34
		var torso_h: float = h * 0.38
		var head_h: float = h * 0.28
		_box(_visual_root, Vector3(0.18, leg_h, 0.22), Vector3(-0.14, leg_h * 0.5, 0.0), m_acc, "LegL")
		_box(_visual_root, Vector3(0.18, leg_h, 0.22), Vector3(0.14, leg_h * 0.5, 0.0), m_acc, "LegR")
		_box(_visual_root, Vector3(0.52, torso_h, 0.32), Vector3(0.0, leg_h + torso_h * 0.5, 0.0), m_prim, "Torso")

		_arm_l = Node3D.new()
		_arm_l.name = "ArmL"
		_arm_l.position = Vector3(-0.34, leg_h + torso_h * 0.85, 0.0)
		_visual_root.add_child(_arm_l)
		_box(_arm_l, Vector3(0.14, torso_h * 0.8, 0.16), Vector3(0.0, -torso_h * 0.35, 0.0), m_sec, "ArmMeshL")

		_arm_r = Node3D.new()
		_arm_r.name = "ArmR"
		_arm_r.position = Vector3(0.34, leg_h + torso_h * 0.85, 0.0)
		_visual_root.add_child(_arm_r)
		_box(_arm_r, Vector3(0.14, torso_h * 0.8, 0.16), Vector3(0.0, -torso_h * 0.35, 0.0), m_sec, "ArmMeshR")

		_head_node = Node3D.new()
		_head_node.name = "HeadPivot"
		_head_node.position = Vector3(0.0, leg_h + torso_h, 0.0)
		_visual_root.add_child(_head_node)
		_box(_head_node, Vector3(0.38, head_h, 0.38), Vector3(0.0, head_h * 0.5, 0.0), m_sec, "Head")
		_box(_head_node, Vector3(0.06, 0.06, 0.05), Vector3(-0.09, head_h * 0.55, 0.19), m_eye, "EyeL")
		_box(_head_node, Vector3(0.06, 0.06, 0.05), Vector3(0.09, head_h * 0.55, 0.19), m_eye, "EyeR")

	if role != "player":
		var name_lbl: Label3D = Label3D.new()
		name_lbl.name = "CharName"
		name_lbl.text = str(ch.get("name", char_id))
		name_lbl.position = Vector3(0.0, h + 0.35, 0.0)
		name_lbl.billboard = BaseMaterial3D.BILLBOARD_ENABLED
		name_lbl.font_size = 28
		name_lbl.outline_size = 6
		_visual_root.add_child(name_lbl)

func _process(delta: float) -> void:
	if _visual_root == null:
		return
	_time_acc += delta
	var freq: float = maxf(1.5, float(anim_fps) * 0.18)
	var phase: float = _time_acc * freq
	var squash: float = sin(phase) * clampf(anim_amp * 0.6, 0.02, 0.06)
	_visual_root.position.y = _base_y
	if anim_kind == "hop":
		_visual_root.scale = Vector3(1.0 + squash, 1.0 - squash, 1.0 + squash)
	elif anim_kind == "celebrate":
		_visual_root.scale = Vector3(1.0 + squash * 1.15, 1.0 - squash * 1.15, 1.0 + squash * 1.15)
		_visual_root.rotation.y = sin(phase * 0.5) * 0.25
	else:
		_visual_root.scale = Vector3(1.0 + squash * 0.6, 1.0 - squash * 0.6, 1.0 + squash * 0.6)
	if _head_node != null:
		_head_node.rotation.x = sin(phase) * 0.07
	if anim_kind == "wave" and _arm_r != null:
		_arm_r.rotation.z = -1.2 + sin(phase * 1.4) * 0.45

func _mat(col: Color) -> StandardMaterial3D:
	var m: StandardMaterial3D = StandardMaterial3D.new()
	m.albedo_color = col
	m.roughness = 0.7
	return m

func _box(parent: Node3D, sz: Vector3, pos: Vector3, mat: StandardMaterial3D, nm: String) -> void:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = nm
	var b: BoxMesh = BoxMesh.new()
	b.size = sz
	mi.mesh = b
	mi.material_override = mat
	mi.position = pos
	mi.set_meta("submesh_part", true)
	parent.add_child(mi)
