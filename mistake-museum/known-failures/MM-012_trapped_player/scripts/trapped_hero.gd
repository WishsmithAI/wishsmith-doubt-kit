extends CharacterBody3D

func _physics_process(delta: float) -> void:
	var v: Vector2 = Input.get_vector("move_left", "move_right", "move_forward", "move_back")
	velocity.x = v.x * 5.0
	velocity.z = v.y * 5.0
	if not is_on_floor():
		velocity.y -= 20.0 * delta
	else:
		velocity.y = 0.0
	move_and_slide()
