extends Node3D

static var _glb_cache: Dictionary = {}

func load_prop(path: String) -> Node3D:
	if not _glb_cache.has(path):
		var doc := GLTFDocument.new()
		var st := GLTFState.new()
		_glb_cache[path] = doc.generate_scene(st)
	return _glb_cache[path]
