extends Node3D

func _ready() -> void:
	var _bone_att := BoneAttachment3D.new()
	add_child(_bone_att)
	var y := _bone_att.global_position.y
	position.y -= y
