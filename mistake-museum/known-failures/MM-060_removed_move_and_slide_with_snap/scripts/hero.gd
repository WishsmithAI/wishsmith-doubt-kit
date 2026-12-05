extends CharacterBody3D

func _physics_process(delta: float) -> void:
	velocity.y -= 9.8 * delta
	move_and_slide_with_snap(velocity, Vector3.DOWN, Vector3.UP)
