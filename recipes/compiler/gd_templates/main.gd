# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends Node3D
# Main scene controller compiled by Wishsmith AI recipe compiler.

const WorldBuilder = preload("res://scripts/world_builder.gd")
const CharRigScript = preload("res://scripts/char_rig.gd")
const PlayerScript = preload("res://scripts/player_controller.gd")
const HudScript = preload("res://scripts/hud.gd")
const VoxelKitScript = preload("res://scripts/kits/voxel_kit.gd")
const CreatureKitScript = preload("res://scripts/kits/creature_kit.gd")
const CozyKitScript = preload("res://scripts/kits/cozy_kit.gd")
const BridgeKitScript = preload("res://scripts/kits/bridge_kit.gd")
const GardenKitScript = preload("res://scripts/kits/garden_kit.gd")

var recipe: Dictionary = {}
var _pantry_map: Dictionary = {}
var ground_y: float = 0.0
var in_room: bool = false

var _town_root: Node3D = null
var _room_root: Node3D = null
var _player: CharacterBody3D = null
var _hud: CanvasLayer = null
var _stations: Array = []
var _completed_ids: Dictionary = {}
var _npcs: Array = []
var _active_kit: Node3D = null
var _kit_kind: String = ""
var _kit_done: int = 0
var _kit_total: int = 0

var _screenshot_path: String = ""
var _frames_drawn: int = 0

func _ready() -> void:
	_parse_args()
	_load_recipe()
	_setup_environment()
	_build_world()
	_setup_hud()

func _parse_args() -> void:
	var has_probe: bool = false
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--wishsmith-probe-out="):
			has_probe = true
			break
	if has_probe:
		return
	for a in OS.get_cmdline_user_args():
		if a.begins_with("--wishsmith-screenshot="):
			_screenshot_path = a.substr("--wishsmith-screenshot=".length())

func _load_recipe() -> void:
	var txt: String = FileAccess.get_file_as_string("res://data/recipe_baked.json")
	var parsed = JSON.parse_string(txt)
	if parsed is Dictionary:
		recipe = parsed
	if FileAccess.file_exists("res://data/pantry_map.json"):
		var ptxt: String = FileAccess.get_file_as_string("res://data/pantry_map.json")
		var pparsed = JSON.parse_string(ptxt)
		if pparsed is Dictionary:
			_pantry_map = pparsed

func _setup_environment() -> void:
	var towns: Array = recipe.get("towns", [])
	var town: Dictionary = towns[0] if towns.size() > 0 else {}
	ground_y = float(town.get("ground_y", 0.0))

	var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color.html(str(town.get("sky_top", "#4EA8DE")))
	sky_mat.sky_horizon_color = Color.html(str(town.get("sky_horizon", "#CAF0F8")))
	sky_mat.ground_bottom_color = Color.html(str(town.get("ground_color", "#74C69D")))
	sky_mat.ground_horizon_color = Color.html(str(town.get("sky_horizon", "#CAF0F8")))

	var sky: Sky = Sky.new()
	sky.sky_material = sky_mat

	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color(0.86, 0.88, 0.92, 1.0)
	env.ambient_light_energy = 0.34
	env.tonemap_mode = Environment.TONE_MAPPER_ACES
	env.tonemap_exposure = 0.95

	var we: WorldEnvironment = WorldEnvironment.new()
	we.name = "WorldEnvironment"
	we.environment = env
	add_child(we)

	var sun: DirectionalLight3D = DirectionalLight3D.new()
	sun.name = "SunLight"
	sun.rotation_degrees = Vector3(-48.0, 32.0, 0.0)
	sun.light_energy = 0.95
	sun.light_color = Color(1.0, 0.97, 0.90, 1.0)
	sun.shadow_enabled = true
	add_child(sun)

func _build_world() -> void:
	var game_cfg: Dictionary = recipe.get("game", {})
	var genre_style: String = str(game_cfg.get("genre_style", "cozy_village"))
	var towns: Array = recipe.get("towns", [])
	var town: Dictionary = towns[0] if towns.size() > 0 else {}
	var rooms: Array = recipe.get("rooms", [])
	var room: Dictionary = rooms[0] if rooms.size() > 0 else {}

	_town_root = Node3D.new()
	_town_root.name = "TownRoot"
	add_child(_town_root)
	WorldBuilder.build_town(_town_root, town, genre_style, _pantry_map)

	var kit_cfg: Dictionary = recipe.get("technique_kit", {}) as Dictionary if recipe.get("technique_kit", null) is Dictionary else {}
	if not kit_cfg.is_empty():
		_kit_kind = str(kit_cfg.get("kind", ""))
		match _kit_kind:
			"voxel_builder":
				_active_kit = VoxelKitScript.new()
			"creature_collector":
				_active_kit = CreatureKitScript.new()
			"cozy_village":
				_active_kit = CozyKitScript.new()
			"bridge_engineer":
				_active_kit = BridgeKitScript.new()
			"garden_alchemy":
				_active_kit = GardenKitScript.new()
		if _active_kit != null:
			_town_root.add_child(_active_kit)
			_active_kit.call("setup", kit_cfg, ground_y, _pantry_map)
			_active_kit.connect("progress_changed", _on_kit_progress)
			if _active_kit.has_signal("nook_prop_unlocked"):
				_active_kit.connect("nook_prop_unlocked", _on_nook_prop_unlocked)
			var init_obs: Dictionary = _active_kit.call("get_bot_observation") as Dictionary
			_kit_done = int(init_obs.get("completed", 0))
			_kit_total = int(init_obs.get("total", 0))
	else:
		var curr: Dictionary = game_cfg.get("curriculum", {})
		_stations = WorldBuilder.build_stations(_town_root, curr.get("stations", []), ground_y)

	_room_root = Node3D.new()
	_room_root.name = "RoomRoot"
	_room_root.visible = false
	add_child(_room_root)
	if not room.is_empty():
		WorldBuilder.build_room(_room_root, room)
	_set_realm_colliders_enabled(_room_root, false)

	# Index anims by char_id
	var anim_map: Dictionary = {}
	for an_val in recipe.get("anims", []):
		if an_val is Dictionary:
			var an: Dictionary = an_val
			anim_map[str(an.get("target_char_id", ""))] = an

	for ch_val in recipe.get("chars", []):
		if not (ch_val is Dictionary):
			continue
		var ch: Dictionary = ch_val
		var cid: String = str(ch.get("id", ""))
		var role: String = str(ch.get("role", "villager"))
		var sp: Array = ch.get("spawn", [0.0, ground_y, 0.0])
		var anim_cfg: Dictionary = anim_map.get(cid, {})
		if role == "player":
			_player = PlayerScript.new()
			_player.name = "Player"
			_player.position = Vector3(float(sp[0]), ground_y, float(sp[2]))
			_player.set_meta("wishsmith_entity", true)
			add_child(_player)
			_player.setup_player(ch, anim_cfg, ground_y)
			_player.interact_requested.connect(_on_interact)
			_player.toggle_room_requested.connect(_on_toggle_room)
			if _player.has_signal("remove_block_requested"):
				_player.connect("remove_block_requested", _on_remove_block)
			if _active_kit != null and _active_kit.has_method("bind_player"):
				_active_kit.call("bind_player", _player)
		else:
			var npc: Node3D = CharRigScript.new()
			npc.name = "NPC_" + cid
			npc.position = Vector3(float(sp[0]), ground_y, float(sp[2]))
			npc.set_meta("wishsmith_entity", true)
			_town_root.add_child(npc)
			npc.setup_character(ch, anim_cfg)
			_npcs.append(npc)

func _setup_hud() -> void:
	_hud = HudScript.new()
	_hud.name = "HudLayer"
	add_child(_hud)
	_hud.answer_submitted.connect(_on_station_answered)
	if _active_kit != null:
		match _kit_kind:
			"voxel_builder":
				_hud.set_hint("WASD: Move  |  1-3: Pigment  |  E / A: Place Block  |  Q / B: Break  |  R: Study Room")
			"creature_collector":
				_hud.set_hint("WASD: Move  |  1-3: Habitat Token  |  E / A: Toss Token  |  R: Field Lab")
			"cozy_village":
				_hud.set_hint("WASD: Move  |  E / A: Pick Up & Deliver Story Postcards  |  R: Reading Nook")
			"bridge_engineer":
				_hud.set_hint("WASD: Move  |  1-3: Bridge Structure  |  E / A: Build & Load-Test  |  R: Workshop")
			"garden_alchemy":
				_hud.set_hint("WASD: Move  |  1-3: Garden Tool  |  E / A: Tend Planter Bed  |  R: Conservatory")
	_refresh_header()

func _refresh_header() -> void:
	if _hud == null:
		return
	var game_cfg: Dictionary = recipe.get("game", {})
	var arc_cfg: Dictionary = recipe.get("arc", {})
	var title: String = str(game_cfg.get("title", "Wishsmith World"))
	var towns: Array = recipe.get("towns", [])
	var rooms: Array = recipe.get("rooms", [])
	var place_name: String = str(rooms[0].get("name", "Study Room")) if (in_room and rooms.size() > 0) else (str(towns[0].get("name", "Town Plaza")) if towns.size() > 0 else "Plaza")

	if _active_kit != null:
		var done: int = _kit_done
		var total: int = _kit_total
		var subtitle: String = str(arc_cfg.get("ending_celebration", "Complete!")) if (done >= total and total > 0) else str(_active_kit.call("get_status_prompt"))
		var unit_lbl: String = "Goals"
		match _kit_kind:
			"voxel_builder": unit_lbl = "Builds"
			"creature_collector": unit_lbl = "Album"
			"cozy_village": unit_lbl = "Deliveries"
			"bridge_engineer": unit_lbl = "Bridges"
			"garden_alchemy": unit_lbl = "Blooms"
		_hud.set_header(title, subtitle, done, total, place_name, unit_lbl)
		return

	var total_st: int = _stations.size()
	var done_st: int = _completed_ids.size()
	var subtitle_st: String = str(arc_cfg.get("ending_celebration", "Complete!")) if done_st >= total_st and total_st > 0 else str(arc_cfg.get("opening_prompt", ""))
	_hud.set_header(title, subtitle_st, done_st, total_st, place_name, "Stations")

func _unhandled_input(event: InputEvent) -> void:
	if _hud != null and _hud.is_modal_open():
		return
	if _active_kit == null or in_room:
		return
	var pick_idx: int = -1
	if event.is_action_pressed("choice_1"):
		pick_idx = 0
	elif event.is_action_pressed("choice_2"):
		pick_idx = 1
	elif event.is_action_pressed("choice_3"):
		pick_idx = 2
	if pick_idx >= 0:
		var msg: String = ""
		if _active_kit.has_method("select_palette"):
			msg = str(_active_kit.call("select_palette", pick_idx))
		elif _active_kit.has_method("select_token"):
			msg = str(_active_kit.call("select_token", pick_idx))
		if msg != "" and _hud != null:
			_hud.set_hint(msg)
			_refresh_header()
			get_viewport().set_input_as_handled()

func _on_remove_block() -> void:
	if _hud != null and _hud.is_modal_open():
		return
	if _active_kit == null or _player == null or in_room:
		return
	if _active_kit.has_method("try_remove"):
		var res: Dictionary = _active_kit.call("try_remove", _player.global_position) as Dictionary
		if bool(res.get("handled", false)) and _hud != null:
			_hud.set_hint(str(res.get("message", "")))
			_refresh_header()

func _on_kit_progress(done_count: int, total_count: int, banner_text: String) -> void:
	_kit_done = done_count
	_kit_total = total_count
	if _hud != null and banner_text != "":
		_hud.set_hint(banner_text)
	_refresh_header()

func _on_nook_prop_unlocked(prop_cfg: Dictionary) -> void:
	if _room_root == null:
		return
	var rooms: Array = recipe.get("rooms", [])
	var floor_y: float = float(rooms[0].get("floor_y", 0.0)) if rooms.size() > 0 else 0.0
	WorldBuilder.spawn_room_prop(_room_root, prop_cfg, floor_y)
	_set_realm_colliders_enabled(_room_root, in_room)

func wishsmith_get_kit_state() -> Dictionary:
	if _active_kit != null and _active_kit.has_method("get_bot_observation"):
		return _active_kit.call("get_bot_observation") as Dictionary
	return {}

func _on_interact() -> void:
	if _hud != null and _hud.is_modal_open():
		return
	if _player == null or in_room:
		return
	if _active_kit != null and _active_kit.has_method("try_interact"):
		var kres: Dictionary = _active_kit.call("try_interact", _player.global_position) as Dictionary
		if bool(kres.get("handled", false)):
			var kmsg: String = str(kres.get("message", ""))
			if kmsg != "" and _hud != null:
				_hud.set_hint(kmsg)
			_refresh_header()
			return
	var best: Dictionary = {}
	var best_d: float = 4.5
	for st in _stations:
		var node: Node3D = st["node"] as Node3D
		var d: float = _player.global_position.distance_to(node.global_position)
		if d < best_d:
			best_d = d
			best = st
	if not best.is_empty():
		_hud.open_station(best["data"] as Dictionary)
		return
	for npc_val in _npcs:
		var npc: Node3D = npc_val as Node3D
		if _player.global_position.distance_to(npc.global_position) < 4.0:
			var lines: Array = npc.get("dialog_lines")
			if lines.size() > 0:
				_hud.set_hint(str(lines[0]))
			return
	if _active_kit != null:
		_hud.set_hint(str(_active_kit.call("get_status_prompt")))
	else:
		_hud.set_hint("Walk near a glowing station pillar and press E or A!")

func _on_station_answered(station_id: String, _choice_idx: int) -> void:
	_completed_ids[station_id] = true
	_refresh_header()

func _set_realm_colliders_enabled(root: Node, enabled: bool) -> void:
	if root == null:
		return
	if root is CollisionObject3D:
		(root as CollisionObject3D).collision_layer = 1 if enabled else 0
	elif root is CollisionShape3D:
		(root as CollisionShape3D).disabled = not enabled
	for child in root.get_children():
		_set_realm_colliders_enabled(child, enabled)

func _on_toggle_room() -> void:
	in_room = not in_room
	_town_root.visible = not in_room
	_room_root.visible = in_room
	_set_realm_colliders_enabled(_town_root, not in_room)
	_set_realm_colliders_enabled(_room_root, in_room)
	if _player != null:
		var rooms: Array = recipe.get("rooms", [])
		if in_room and rooms.size() > 0:
			var sp: Array = rooms[0].get("entry_spawn", [0.0, 0.0, 3.0])
			_player.global_position = Vector3(float(sp[0]), float(rooms[0].get("floor_y", 0.0)), float(sp[2]))
		else:
			for ch_val in recipe.get("chars", []):
				if ch_val is Dictionary and str((ch_val as Dictionary).get("role", "")) == "player":
					var sp2: Array = (ch_val as Dictionary).get("spawn", [0.0, ground_y, 4.0])
					_player.global_position = Vector3(float(sp2[0]), ground_y, float(sp2[2]))
					break
	_refresh_header()

func _process(_delta: float) -> void:
	if _screenshot_path == "":
		return
	_frames_drawn += 1
	if _frames_drawn == 6:
		var tex: ViewportTexture = get_viewport().get_texture()
		if tex != null:
			var img: Image = tex.get_image()
			if img != null:
				img.save_png(_screenshot_path)
		get_tree().quit(0)
