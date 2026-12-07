extends Node3D

static var _glb_cache: Dictionary = {}

func _physics_process(_delta: float) -> void:
	if Input.is_action_pressed("move_back"):
		position.z += 0.1

func load_prop(path: String) -> Node3D:
	if not _glb_cache.has(path):
		var doc := GLTFDocument.new()
		var st := GLTFState.new()
		_glb_cache[path] = doc.generate_scene(st)
	return _glb_cache[path]

func _exit_tree() -> void:
	for v in _glb_cache.values():
		if v is Node and is_instance_valid(v):
			v.free()
	_glb_cache.clear()
