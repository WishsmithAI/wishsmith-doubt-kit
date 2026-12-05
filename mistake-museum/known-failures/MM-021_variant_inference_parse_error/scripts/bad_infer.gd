extends Node3D

func _ready() -> void:
	var parsed := JSON.parse_string("{}")
	print(parsed)
