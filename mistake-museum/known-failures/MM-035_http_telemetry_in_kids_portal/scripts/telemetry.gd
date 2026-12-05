extends Node

func send_ping() -> void:
	var req := HTTPRequest.new()
	add_child(req)
