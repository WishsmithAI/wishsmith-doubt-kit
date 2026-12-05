extends Node3D

func _ready() -> void:
	var missing = get_node_or_null("DoesNotExist")
	missing.visible = false
