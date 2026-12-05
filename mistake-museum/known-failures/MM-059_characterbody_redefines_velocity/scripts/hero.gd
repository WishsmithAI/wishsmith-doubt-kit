extends CharacterBody3D

var velocity = Vector3.ZERO

func _physics_process(delta: float) -> void:
	velocity.y -= 9.8 * delta
	move_and_slide()
