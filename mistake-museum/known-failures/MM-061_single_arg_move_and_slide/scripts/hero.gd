extends CharacterBody3D

func _physics_process(delta: float) -> void:
	var vel := Vector3(0, -9.8 * delta, 0)
	move_and_slide(vel)
