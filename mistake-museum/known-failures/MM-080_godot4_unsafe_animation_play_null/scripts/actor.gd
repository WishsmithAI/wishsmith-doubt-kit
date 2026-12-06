extends Node3D

func _ready() -> void:
	# Bug: unguarded $AnimationPlayer crashes when node is absent in scene!
	$AnimationPlayer.play("idle")
