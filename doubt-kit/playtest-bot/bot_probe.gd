# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR Apache-2.0
extends RefCounted
# Real InputEventAction-driven 3D playtest bot (RFC-03).
# Drives CharacterBody3D exclusively via Input.parse_input_event() — zero direct callback shortcuts.

const REACH_DIST_M: float = 2.85
const STUCK_WINDOW_TICKS: int = 60
const STUCK_MIN_DISP_M: float = 0.20
const MAX_TICKS_PER_TARGET: int = 360

var active: bool = false
var finished: bool = false
var stats: Dictionary = {
	"executed": false,
	"reason": "",
	"net_displacement_m": 0.0,
	"stations_total": 0,
	"stations_completed": 0,
	"ticks": 0,
	"modal_checked": false,
}

var _root_scene: Node = null
var _player: CharacterBody3D = null
var _hud: Node = null
var _targets: Array[Node3D] = []
var _target_idx: int = 0
var _contract: Dictionary = {}

var _act_fwd: String = "move_forward"
var _act_back: String = "move_back"
var _act_left: String = "move_left"
var _act_right: String = "move_right"
var _act_interact: String = "interact"
var _act_choices: Array[String] = ["choice_1", "choice_2", "choice_3"]

var _state: String = "idle"
var _state_ticks: int = 0
var _target_ticks: int = 0
var _total_ticks: int = 0
var _spawn_pos: Vector3 = Vector3.ZERO
var _window_start_pos: Vector3 = Vector3.ZERO
var _window_ticks: int = 0
var _nudge_ticks: int = 0
var _nudge_dir: Vector2 = Vector2.ZERO
var _nudge_count: int = 0
var _choice_try_idx: int = 0
var _kit_choice_idx: int = 0
var _kit_actions: int = 0
var _tested_remove_block: bool = false
var _room_tested: bool = false
var _held_actions: Dictionary = {}
var _has_modal_hud_hook: bool = false
var _modal_hud_callback: Callable = Callable()

func start(root_scene: Node, modal_hud_cb: Callable = Callable()) -> void:
	_root_scene = root_scene
	_modal_hud_callback = modal_hud_cb
	_has_modal_hud_hook = modal_hud_cb.is_valid()
	_load_contract()

	_player = _find_player(root_scene)
	if _player == null:
		stats["executed"] = false
		stats["reason"] = "no_player_body"
		finished = true
		return

	if not _resolve_actions():
		stats["executed"] = false
		stats["reason"] = "no_movement_actions"
		finished = true
		return

	_hud = _find_hud(root_scene)
	stats["executed"] = true
	_spawn_pos = _player.global_position
	_window_start_pos = _player.global_position
	_window_ticks = 0
	_target_idx = 0
	_target_ticks = 0
	_total_ticks = 0
	_kit_actions = 0
	active = true
	finished = false

	# Real Technique Kit mode (wishsmith.recipe/2) — driven purely by InputEventAction
	if _root_scene.has_method("wishsmith_get_kit_state"):
		var obs = _root_scene.call("wishsmith_get_kit_state")
		if obs is Dictionary and (obs as Dictionary).has("kind"):
			var d: Dictionary = obs as Dictionary
			stats["kit_kind"] = str(d.get("kind", ""))
			stats["stations_total"] = int(d.get("total", 0))
			stats["stations_completed"] = int(d.get("completed", 0))
			_state = "kit_seek"
			_state_ticks = 0
			return

	_targets = _discover_targets(root_scene)
	stats["stations_total"] = _targets.size()

	if _targets.is_empty():
		# Pure movement probe (e.g., trapped player test or third-party scene without stations)
		_state = "probe_move"
	else:
		_state = "seek_target"
	_state_ticks = 0

func step_physics(findings: Array) -> bool:
	if finished or not active:
		return true
	if _player == null or not is_instance_valid(_player):
		_finish_all()
		return true

	_total_ticks += 1
	_state_ticks += 1
	stats["ticks"] = _total_ticks
	var disp_from_spawn: float = Vector2(_player.global_position.x - _spawn_pos.x, _player.global_position.z - _spawn_pos.z).length()
	if disp_from_spawn > float(stats["net_displacement_m"]):
		stats["net_displacement_m"] = snappedf(disp_from_spawn, 0.001)

	if _total_ticks > 2400:
		_release_all()
		findings.append({
			"severity": "error",
			"code": "FC-RT-LOOP",
			"node_path": str(_root_scene.get_path_to(_player)),
			"detail": "Playtest bot exceeded max tick budget (2400) before completing gameplay loop"
		})
		_finish_all()
		return true

	match _state:
		"kit_seek":
			var obs: Dictionary = _root_scene.call("wishsmith_get_kit_state") as Dictionary
			stats["stations_completed"] = int(obs.get("completed", 0))
			stats["stations_total"] = int(obs.get("total", stats["stations_total"]))
			if bool(obs.get("done", false)):
				return _maybe_test_room_or_finish()
			var tgt_pos: Vector3 = obs.get("target_pos", _player.global_position) as Vector3
			_target_ticks += 1
			var d_vec: Vector3 = tgt_pos - _player.global_position
			var dist_xz: float = Vector2(d_vec.x, d_vec.z).length()
			if dist_xz <= REACH_DIST_M:
				_release_move()
				if obs.has("desired_choice_idx") and int(obs["desired_choice_idx"]) != int(obs.get("active_choice_idx", -1)):
					_kit_choice_idx = clampi(int(obs["desired_choice_idx"]), 0, _act_choices.size() - 1)
					_state = "kit_select_choice"
				else:
					_state = "kit_interact"
				_state_ticks = 0
				return false

			_window_ticks += 1
			var win_disp: float = Vector2(_player.global_position.x - _window_start_pos.x, _player.global_position.z - _window_start_pos.z).length()
			if _nudge_ticks > 0:
				_nudge_ticks -= 1
				_steer_2d(_nudge_dir)
			else:
				if _window_ticks == 25 and win_disp < 0.14 and _nudge_count < 2:
					var base2: Vector2 = Vector2(d_vec.x, d_vec.z).normalized()
					_nudge_dir = Vector2(-base2.y, base2.x) if (_nudge_count % 2 == 0) else Vector2(base2.y, -base2.x)
					_nudge_ticks = 22
					_nudge_count += 1
					_steer_2d(_nudge_dir)
				else:
					_steer_2d(Vector2(d_vec.x, d_vec.z))

			if _window_ticks >= STUCK_WINDOW_TICKS:
				if win_disp < STUCK_MIN_DISP_M:
					_release_all()
					findings.append({
						"severity": "error",
						"code": "FC-RT-STUCK",
						"node_path": str(_root_scene.get_path_to(_player)),
						"detail": "Player '%s' stuck navigating to Technique Kit target (disp=%.2fm in %d ticks)" % [_player.name, win_disp, STUCK_WINDOW_TICKS]
					})
					_finish_all()
					return true
				_window_start_pos = _player.global_position
				_window_ticks = 0
				_nudge_count = 0

			if _target_ticks > MAX_TICKS_PER_TARGET:
				_release_all()
				findings.append({
					"severity": "error",
					"code": "FC-RT-STUCK",
					"node_path": str(_root_scene.get_path_to(_player)),
					"detail": "Player '%s' timed out reaching Technique Kit target (dist=%.2fm)" % [_player.name, dist_xz]
				})
				_finish_all()
				return true

		"kit_select_choice":
			var act_name: String = _act_choices[_kit_choice_idx]
			if _state_ticks == 1:
				_set_action(act_name, true)
			elif _state_ticks == 3:
				_set_action(act_name, false)
			elif _state_ticks >= 5:
				_state = "kit_seek"
				_state_ticks = 0

		"kit_interact":
			if _state_ticks == 1:
				_set_action(_act_interact, true)
			elif _state_ticks == 3:
				_set_action(_act_interact, false)
			elif _state_ticks >= 5:
				_kit_actions += 1
				_target_ticks = 0
				_window_start_pos = _player.global_position
				_window_ticks = 0
				_nudge_count = 0
				var obs_after: Dictionary = _root_scene.call("wishsmith_get_kit_state") as Dictionary
				stats["stations_completed"] = int(obs_after.get("completed", 0))
				stats["stations_total"] = int(obs_after.get("total", stats["stations_total"]))
				if bool(obs_after.get("done", false)):
					return _maybe_test_room_or_finish()
				if (
					not _tested_remove_block
					and _kit_actions == 2
					and str(stats.get("kit_kind", "")) == "voxel_builder"
					and InputMap.has_action("remove_block")
				):
					_tested_remove_block = true
					_state = "kit_test_remove"
					_state_ticks = 0
					return false
				if _kit_actions > 36:
					findings.append({
						"severity": "error",
						"code": "FC-RT-LOOP",
						"node_path": str(_root_scene.get_path_to(_player)),
						"detail": "Technique Kit '%s' did not complete after %d interactions" % [str(stats.get("kit_kind", "kit")), _kit_actions]
					})
					_finish_all()
					return true
				_state = "kit_seek"
				_state_ticks = 0

		"kit_test_remove":
			if _state_ticks == 1:
				_set_action("remove_block", true)
			elif _state_ticks == 3:
				_set_action("remove_block", false)
			elif _state_ticks >= 5:
				stats["remove_block_tested"] = true
				_state = "kit_seek"
				_state_ticks = 0

		"room_enter":
			if _state_ticks == 1:
				_set_action("toggle_room", true)
			elif _state_ticks == 3:
				_set_action("toggle_room", false)
			elif _state_ticks >= 12:
				var rr: Node = _root_scene.get_node_or_null("RoomRoot")
				if not (rr is Node3D) or not (rr as Node3D).visible:
					findings.append({
						"severity": "error",
						"code": "FC-RT-INTERACT",
						"node_path": "RoomRoot",
						"detail": "Pressing 'toggle_room' did not enter interior RoomRoot"
					})
					_finish_all()
					return true
				if _player.global_position.y < -1.0:
					findings.append({
						"severity": "error",
						"code": "FC-RT-FALL",
						"node_path": str(_root_scene.get_path_to(_player)),
						"detail": "Player fell through RoomRoot floor (y=%.2f)" % _player.global_position.y
					})
					_finish_all()
					return true
				_state = "room_exit"
				_state_ticks = 0

		"room_exit":
			if _state_ticks == 1:
				_set_action("toggle_room", true)
			elif _state_ticks == 3:
				_set_action("toggle_room", false)
			elif _state_ticks >= 8:
				var tr: Node = _root_scene.get_node_or_null("TownRoot")
				if tr is Node3D and (tr as Node3D).visible:
					stats["room_roundtrip_ok"] = true
				else:
					findings.append({
						"severity": "error",
						"code": "FC-RT-INTERACT",
						"node_path": "TownRoot",
						"detail": "Pressing 'toggle_room' second time did not return to TownRoot"
					})
				_finish_all()
				return true

		"probe_move":
			_set_action(_act_fwd, true)
			var moved: float = Vector2(_player.global_position.x - _window_start_pos.x, _player.global_position.z - _window_start_pos.z).length()
			if moved >= STUCK_MIN_DISP_M:
				_release_all()
				_finish_all()
				return true
			if _state_ticks >= STUCK_WINDOW_TICKS:
				_release_all()
				findings.append({
					"severity": "error",
					"code": "FC-RT-STUCK",
					"node_path": str(_root_scene.get_path_to(_player)),
					"detail": "Player '%s' displaced only %.2fm over %d ticks under '%s'" % [_player.name, moved, STUCK_WINDOW_TICKS, _act_fwd]
				})
				_finish_all()
				return true

		"seek_target":
			if _target_idx >= _targets.size():
				_release_all()
				_finish_all()
				return true
			var tgt: Node3D = _targets[_target_idx]
			if not is_instance_valid(tgt):
				_target_idx += 1
				return false
			_target_ticks += 1
			var d_vec: Vector3 = tgt.global_position - _player.global_position
			var dist_xz: float = Vector2(d_vec.x, d_vec.z).length()
			if dist_xz <= REACH_DIST_M:
				_release_move()
				_state = "press_interact"
				_state_ticks = 0
				return false

			_window_ticks += 1
			var win_disp: float = Vector2(_player.global_position.x - _window_start_pos.x, _player.global_position.z - _window_start_pos.z).length()

			# Gentle tangent sidestep if grazing an obstacle before declaring stuck
			if _nudge_ticks > 0:
				_nudge_ticks -= 1
				_steer_2d(_nudge_dir)
			else:
				if _window_ticks == 25 and win_disp < 0.14 and _nudge_count < 2:
					var base2: Vector2 = Vector2(d_vec.x, d_vec.z).normalized()
					_nudge_dir = Vector2(-base2.y, base2.x) if (_nudge_count % 2 == 0) else Vector2(base2.y, -base2.x)
					_nudge_ticks = 22
					_nudge_count += 1
					_steer_2d(_nudge_dir)
				else:
					_steer_2d(Vector2(d_vec.x, d_vec.z))

			if _window_ticks >= STUCK_WINDOW_TICKS:
				if win_disp < STUCK_MIN_DISP_M:
					_release_all()
					findings.append({
						"severity": "error",
						"code": "FC-RT-STUCK",
						"node_path": str(_root_scene.get_path_to(_player)),
						"detail": "Player '%s' stuck navigating to '%s' (disp=%.2fm in %d ticks)" % [_player.name, tgt.name, win_disp, STUCK_WINDOW_TICKS]
					})
					_finish_all()
					return true
				_window_start_pos = _player.global_position
				_window_ticks = 0
				_nudge_count = 0

			if _target_ticks > MAX_TICKS_PER_TARGET:
				_release_all()
				findings.append({
					"severity": "error",
					"code": "FC-RT-STUCK",
					"node_path": str(_root_scene.get_path_to(_player)),
					"detail": "Player '%s' timed out reaching '%s' (dist=%.2fm)" % [_player.name, tgt.name, dist_xz]
				})
				_finish_all()
				return true

		"press_interact":
			if _state_ticks == 1:
				_set_action(_act_interact, true)
			elif _state_ticks == 3:
				_set_action(_act_interact, false)
			elif _state_ticks >= 5:
				if _is_modal_open():
					if _has_modal_hud_hook and not bool(stats["modal_checked"]):
						_modal_hud_callback.call()
						stats["modal_checked"] = true
					_choice_try_idx = 0
					_state = "answer_choice"
					_state_ticks = 0
				else:
					var tgt_name: String = _targets[_target_idx].name if _target_idx < _targets.size() else "target"
					findings.append({
						"severity": "error",
						"code": "FC-RT-INTERACT",
						"node_path": tgt_name,
						"detail": "Pressing '%s' near '%s' did not open interaction modal" % [_act_interact, tgt_name]
					})
					_release_all()
					_finish_all()
					return true

		"answer_choice":
			if _choice_try_idx >= _act_choices.size():
				findings.append({
					"severity": "error",
					"code": "FC-RT-LOOP",
					"node_path": "HudLayer",
					"detail": "None of %s completed station modal" % [str(_act_choices)]
				})
				_release_all()
				_finish_all()
				return true
			var act_name: String = _act_choices[_choice_try_idx]
			if _state_ticks == 1:
				_set_action(act_name, true)
			elif _state_ticks == 3:
				_set_action(act_name, false)
			elif _state_ticks >= 5:
				if _is_modal_solved():
					stats["stations_completed"] = int(stats["stations_completed"]) + 1
					_state = "close_modal"
					_state_ticks = 0
				else:
					_choice_try_idx += 1
					_state_ticks = 0

		"close_modal":
			if _state_ticks == 1:
				_set_action(_act_interact, true)
			elif _state_ticks == 3:
				_set_action(_act_interact, false)
			elif _state_ticks >= 5:
				if _is_modal_open():
					findings.append({
						"severity": "error",
						"code": "FC-RT-INTERACT",
						"node_path": "HudLayer",
						"detail": "Pressing '%s' did not close solved station modal" % _act_interact
					})
					_release_all()
					_finish_all()
					return true
				_target_idx += 1
				_target_ticks = 0
				_window_start_pos = _player.global_position
				_window_ticks = 0
				_nudge_count = 0
				if _target_idx >= _targets.size():
					return _maybe_test_room_or_finish()
				_state = "seek_target"
				_state_ticks = 0

	return false

func _maybe_test_room_or_finish() -> bool:
	_release_all()
	if not _room_tested and InputMap.has_action("toggle_room") and _root_scene.get_node_or_null("RoomRoot") != null:
		_room_tested = true
		_state = "room_enter"
		_state_ticks = 0
		return false
	_finish_all()
	return true

func _finish_all() -> void:
	_release_all()
	active = false
	finished = true

func _load_contract() -> void:
	if FileAccess.file_exists("res://wishsmith_bot_contract.json"):
		var parsed = JSON.parse_string(FileAccess.get_file_as_string("res://wishsmith_bot_contract.json"))
		if parsed is Dictionary:
			_contract = parsed
			var ma: Dictionary = _contract.get("move_actions", {})
			_act_fwd = str(ma.get("forward", _act_fwd))
			_act_back = str(ma.get("back", _act_back))
			_act_left = str(ma.get("left", _act_left))
			_act_right = str(ma.get("right", _act_right))
			_act_interact = str(_contract.get("interact_action", _act_interact))

func _resolve_actions() -> bool:
	if InputMap.has_action(_act_fwd):
		return true
	# Auto-detect common Godot 4 movement action names on third-party projects
	var candidates: Array = [
		["move_forward", "move_back", "move_left", "move_right"],
		["forward", "back", "left", "right"],
		["move_up", "move_down", "move_left", "move_right"],
	]
	for group in candidates:
		if InputMap.has_action(str(group[0])):
			_act_fwd = str(group[0])
			_act_back = str(group[1])
			_act_left = str(group[2])
			_act_right = str(group[3])
			return true
	return false

func _is_likely_non_player(cb: CharacterBody3D) -> bool:
	var lname: String = cb.name.to_lower()
	for bad in ["elevator", "platform", "lift", "door", "enemy", "mob", "npc", "boss", "moving", "turret", "crate"]:
		if lname.contains(bad):
			return true
	var scr = cb.get_script()
	if scr is Script:
		var src: String = (scr as Script).source_code
		if src != "" and not src.contains("Input"):
			return true
	return false

func _find_player(node: Node) -> CharacterBody3D:
	if node is CharacterBody3D:
		var cb: CharacterBody3D = node as CharacterBody3D
		if not _is_likely_non_player(cb):
			return cb
	for c in node.get_children():
		var found: CharacterBody3D = _find_player(c)
		if found != null:
			return found
	return null

func _find_hud(node: Node) -> Node:
	if node.has_method("is_modal_open"):
		return node
	for c in node.get_children():
		var found: Node = _find_hud(c)
		if found != null:
			return found
	return null

func _discover_targets(node: Node) -> Array[Node3D]:
	var out: Array[Node3D] = []
	var queue: Array[Node] = [node]
	while not queue.is_empty():
		var cur: Node = queue.pop_front()
		if cur is Node3D and cur != _player and (cur as Node3D).is_visible_in_tree():
			if cur.name.begins_with("Station_") or cur.is_in_group("wishsmith_interactable"):
				out.append(cur as Node3D)
		for c in cur.get_children():
			queue.append(c)
	return out

func _is_modal_open() -> bool:
	if _hud != null and _hud.has_method("is_modal_open"):
		return bool(_hud.call("is_modal_open"))
	return false

func _is_modal_solved() -> bool:
	if _hud == null:
		return false
	if _hud.has_method("is_modal_solved"):
		return bool(_hud.call("is_modal_solved"))
	var close_btn = _hud.get("_close_btn")
	if close_btn is Control:
		return (close_btn as Control).visible
	return not _is_modal_open()

func _steer_2d(v: Vector2) -> void:
	_set_action(_act_left, v.x < -0.30)
	_set_action(_act_right, v.x > 0.30)
	_set_action(_act_fwd, v.y < -0.30)
	_set_action(_act_back, v.y > 0.30)

func _set_action(action_name: String, pressed: bool) -> void:
	if action_name == "" or not InputMap.has_action(action_name):
		return
	var prev: bool = bool(_held_actions.get(action_name, false))
	if prev == pressed:
		return
	_held_actions[action_name] = pressed
	var ev: InputEventAction = InputEventAction.new()
	ev.action = action_name
	ev.pressed = pressed
	ev.strength = 1.0 if pressed else 0.0
	Input.parse_input_event(ev)
	Input.flush_buffered_events()

func _release_move() -> void:
	_set_action(_act_fwd, false)
	_set_action(_act_back, false)
	_set_action(_act_left, false)
	_set_action(_act_right, false)

func _release_all() -> void:
	for k in _held_actions.keys():
		if bool(_held_actions[k]):
			_set_action(str(k), false)
