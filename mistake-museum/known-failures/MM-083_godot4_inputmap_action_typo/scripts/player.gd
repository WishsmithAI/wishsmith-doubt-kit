extends Node3D

func _physics_process(_delta: float) -> void:
	if Input.is_action_pressed("move_backward"):
		position.z += 0.1
