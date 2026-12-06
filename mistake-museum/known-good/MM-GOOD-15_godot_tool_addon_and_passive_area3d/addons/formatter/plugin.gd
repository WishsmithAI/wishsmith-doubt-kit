@tool
extends EditorPlugin

func format_script(path: String) -> void:
	OS.execute("gdformat", [path])
