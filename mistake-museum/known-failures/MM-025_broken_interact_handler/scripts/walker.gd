extends CharacterBody3D

func _physics_process(_delta: float) -> void:
	var dir: Vector2 = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	velocity.x = dir.x * 6.0
	velocity.z = dir.y * 6.0
	move_and_slide()
