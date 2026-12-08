# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends CharacterBody3D
# Grounded third-person player controller with keyboard & gamepad support.

signal interact_requested
signal toggle_room_requested
signal remove_block_requested

const CharRigScript = preload("res://scripts/char_rig.gd")

var move_speed: float = 6.0
var ground_y: float = 0.0
var gravity_mps2: float = 22.0
var _cam_pivot: Node3D = null
var _camera: Camera3D = null
var _rig: Node3D = null

func setup_player(ch: Dictionary, anim_cfg: Dictionary, p_ground_y: float) -> void:
	ground_y = p_ground_y
	move_speed = clampf(float(ch.get("speed_mps", 6.0)), 1.0, 12.0)
	var h: float = clampf(float(ch.get("height_m", 1.6)), 0.8, 3.0)

	var col: CollisionShape3D = CollisionShape3D.new()
	col.name = "CollisionShape3D"
	var cap: CapsuleShape3D = CapsuleShape3D.new()
	cap.radius = 0.35
	cap.height = h
	col.shape = cap
	col.position = Vector3(0.0, h * 0.5, 0.0)
	add_child(col)

	_rig = CharRigScript.new()
	_rig.name = "PlayerRig"
	add_child(_rig)
	_rig.setup_character(ch, anim_cfg)

	_cam_pivot = Node3D.new()
	_cam_pivot.name = "CameraPivot"
	_cam_pivot.position = Vector3(0.0, h * 0.95, 0.0)
	add_child(_cam_pivot)

	_camera = Camera3D.new()
	_camera.name = "Camera3D"
	_camera.position = Vector3(0.0, 2.2, 7.2)
	_camera.rotation_degrees = Vector3(-16.0, 0.0, 0.0)
	_camera.current = true
	_cam_pivot.add_child(_camera)

func _physics_process(delta: float) -> void:
	var input_vec: Vector2 = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	var dir: Vector3 = Vector3(input_vec.x, 0.0, input_vec.y)
	if dir.length() > 0.01:
		dir = dir.normalized()
		velocity.x = dir.x * move_speed
		velocity.z = dir.z * move_speed
		if _rig != null:
			_rig.rotation.y = atan2(dir.x, dir.z)
	else:
		velocity.x = move_toward(velocity.x, 0.0, move_speed * 6.0 * delta)
		velocity.z = move_toward(velocity.z, 0.0, move_speed * 6.0 * delta)

	if not is_on_floor():
		velocity.y -= gravity_mps2 * delta
	elif Input.is_action_just_pressed("jump"):
		velocity.y = 7.2
	else:
		velocity.y = 0.0

	move_and_slide()

	if global_position.y < ground_y:
		global_position.y = ground_y
		velocity.y = 0.0

func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("interact"):
		interact_requested.emit()
	elif event.is_action_pressed("toggle_room"):
		toggle_room_requested.emit()
	elif event.is_action_pressed("remove_block"):
		remove_block_requested.emit()
