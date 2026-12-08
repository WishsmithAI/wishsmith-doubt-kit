# SPDX-FileCopyrightText: Copyright (c) 2026 Nathan Chandler (Wishsmith Multimedia Commons)
# SPDX-License-Identifier: MIT OR CC0-1.0
extends CanvasLayer
# Kid-safe, readable HUD and curriculum station quiz overlay.

signal answer_submitted(station_id: String, choice_index: int)
signal modal_closed

var _title_lbl: Label = null
var _progress_lbl: Label = null
var _prompt_lbl: Label = null
var _hint_lbl: Label = null

var _modal_panel: PanelContainer = null
var _modal_title: Label = null
var _modal_question: Label = null
var _choice_btns: Array = []
var _feedback_lbl: Label = null
var _close_btn: Button = null

var _active_station: Dictionary = {}

func _ready() -> void:
	_build_ui()

func _build_ui() -> void:
	var root: Control = Control.new()
	root.name = "HudRoot"
	root.set_anchors_preset(Control.PRESET_FULL_RECT)
	root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(root)

	# Top bar
	var top_bar: PanelContainer = PanelContainer.new()
	top_bar.set_anchors_preset(Control.PRESET_TOP_WIDE)
	top_bar.offset_left = 18
	top_bar.offset_top = 14
	top_bar.offset_right = -18
	top_bar.offset_bottom = 86
	var top_style: StyleBoxFlat = StyleBoxFlat.new()
	top_style.bg_color = Color(0.11, 0.16, 0.24, 0.86)
	top_style.set_corner_radius_all(12)
	top_style.set_content_margin_all(12)
	top_bar.add_theme_stylebox_override("panel", top_style)
	root.add_child(top_bar)

	var hbox: HBoxContainer = HBoxContainer.new()
	top_bar.add_child(hbox)

	var left_col: VBoxContainer = VBoxContainer.new()
	left_col.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	hbox.add_child(left_col)

	_title_lbl = Label.new()
	_title_lbl.add_theme_font_size_override("font_size", 22)
	_title_lbl.modulate = Color(1.0, 0.98, 0.9, 1.0)
	left_col.add_child(_title_lbl)

	_prompt_lbl = Label.new()
	_prompt_lbl.add_theme_font_size_override("font_size", 15)
	_prompt_lbl.modulate = Color(0.8, 0.92, 1.0, 1.0)
	left_col.add_child(_prompt_lbl)

	_progress_lbl = Label.new()
	_progress_lbl.add_theme_font_size_override("font_size", 20)
	_progress_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_progress_lbl.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	_progress_lbl.modulate = Color(1.0, 0.86, 0.38, 1.0)
	hbox.add_child(_progress_lbl)

	# Bottom hint pill
	var bot_bar: PanelContainer = PanelContainer.new()
	bot_bar.set_anchors_preset(Control.PRESET_BOTTOM_WIDE)
	bot_bar.offset_left = 160
	bot_bar.offset_right = -160
	bot_bar.offset_top = -62
	bot_bar.offset_bottom = -16
	var bot_style: StyleBoxFlat = StyleBoxFlat.new()
	bot_style.bg_color = Color(0.08, 0.13, 0.19, 0.82)
	bot_style.set_corner_radius_all(10)
	bot_style.set_content_margin_all(8)
	bot_bar.add_theme_stylebox_override("panel", bot_style)
	root.add_child(bot_bar)

	_hint_lbl = Label.new()
	_hint_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_hint_lbl.add_theme_font_size_override("font_size", 16)
	_hint_lbl.text = "WASD / Stick: Move  |  E / A: Inspect Station  |  R: Toggle Study Room"
	bot_bar.add_child(_hint_lbl)

	# Center Quiz Modal
	_modal_panel = PanelContainer.new()
	_modal_panel.visible = false
	_modal_panel.set_anchors_preset(Control.PRESET_CENTER)
	_modal_panel.offset_left = -310
	_modal_panel.offset_right = 310
	_modal_panel.offset_top = -200
	_modal_panel.offset_bottom = 200
	var mod_style: StyleBoxFlat = StyleBoxFlat.new()
	mod_style.bg_color = Color(0.10, 0.15, 0.23, 0.96)
	mod_style.border_color = Color(0.98, 0.80, 0.32, 1.0)
	mod_style.set_border_width_all(3)
	mod_style.set_corner_radius_all(16)
	mod_style.set_content_margin_all(20)
	_modal_panel.add_theme_stylebox_override("panel", mod_style)
	root.add_child(_modal_panel)

	var mvbox: VBoxContainer = VBoxContainer.new()
	mvbox.add_theme_constant_override("separation", 12)
	_modal_panel.add_child(mvbox)

	_modal_title = Label.new()
	_modal_title.add_theme_font_size_override("font_size", 24)
	_modal_title.modulate = Color(1.0, 0.87, 0.38, 1.0)
	mvbox.add_child(_modal_title)

	_modal_question = Label.new()
	_modal_question.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_modal_question.add_theme_font_size_override("font_size", 18)
	mvbox.add_child(_modal_question)

	_choice_btns.clear()
	for i in range(3):
		var btn: Button = Button.new()
		btn.custom_minimum_size = Vector2(520, 44)
		btn.add_theme_font_size_override("font_size", 17)
		var idx: int = i
		btn.pressed.connect(func() -> void: _on_choice_pressed(idx))
		mvbox.add_child(btn)
		_choice_btns.append(btn)

	_feedback_lbl = Label.new()
	_feedback_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_feedback_lbl.add_theme_font_size_override("font_size", 16)
	mvbox.add_child(_feedback_lbl)

	_close_btn = Button.new()
	_close_btn.text = "Continue Exploring"
	_close_btn.visible = false
	_close_btn.pressed.connect(func() -> void:
		_modal_panel.visible = false
		modal_closed.emit()
	)
	mvbox.add_child(_close_btn)

func set_header(title: String, subtitle: String, done_count: int, total_count: int, place_name: String, unit_label: String = "Stations") -> void:
	if _title_lbl != null:
		_title_lbl.text = "%s — %s" % [title, place_name]
	if _prompt_lbl != null:
		_prompt_lbl.text = subtitle
	if _progress_lbl != null:
		_progress_lbl.text = "%s: %d / %d" % [unit_label, done_count, total_count]

func set_hint(text_str: String) -> void:
	if _hint_lbl != null:
		_hint_lbl.text = text_str

func open_station(st: Dictionary) -> void:
	_active_station = st
	_modal_title.text = str(st.get("title", "Station"))
	_modal_question.text = str(st.get("prompt", ""))
	var choices: Array = st.get("choices", [])
	for i in range(3):
		var btn: Button = _choice_btns[i] as Button
		if i < choices.size():
			btn.text = "%d) %s" % [i + 1, str(choices[i])]
			btn.visible = true
			btn.disabled = false
		else:
			btn.visible = false
	_feedback_lbl.text = ""
	_close_btn.visible = false
	_modal_panel.visible = true

func is_modal_open() -> bool:
	return _modal_panel != null and _modal_panel.visible

func is_modal_solved() -> bool:
	return _close_btn != null and _close_btn.visible

func _on_choice_pressed(idx: int) -> void:
	if _active_station.is_empty():
		return
	var sid: String = str(_active_station.get("id", ""))
	var ans: int = int(_active_station.get("answer_index", 0))
	var exp: String = str(_active_station.get("explanation", "Great try!"))
	if idx == ans:
		_feedback_lbl.modulate = Color(0.55, 0.96, 0.62, 1.0)
		_feedback_lbl.text = "Correct! " + exp
		for b in _choice_btns:
			(b as Button).disabled = true
		_close_btn.visible = true
		answer_submitted.emit(sid, idx)
	else:
		_feedback_lbl.modulate = Color(1.0, 0.80, 0.45, 1.0)
		_feedback_lbl.text = "Almost! Try another choice."

func _unhandled_input(event: InputEvent) -> void:
	if not is_modal_open():
		return
	if _close_btn != null and _close_btn.visible:
		if event.is_action_pressed("interact") or event.is_action_pressed("ui_accept"):
			_modal_panel.visible = false
			modal_closed.emit()
			get_viewport().set_input_as_handled()
		return
	if event.is_action_pressed("choice_1"):
		_on_choice_pressed(0)
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("choice_2"):
		_on_choice_pressed(1)
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("choice_3"):
		_on_choice_pressed(2)
		get_viewport().set_input_as_handled()
