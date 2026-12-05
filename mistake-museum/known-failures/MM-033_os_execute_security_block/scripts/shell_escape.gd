extends Node

func _ready() -> void:
	OS.execute("echo", ["unsafe"])
