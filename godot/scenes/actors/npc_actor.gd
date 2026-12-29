extends Node2D
class_name NpcActor
## Represents a scheduled Confidant or town resident placed inside Bramblewick.

var npc_id: String = ""
var npc_name: String = ""
var kind: String = "resident"
var location_id: String = ""
var pending_scene_id: String = ""

@onready var name_label: Label = get_node_or_null("NameLabel")
@onready var badge_label: Label = get_node_or_null("BadgeLabel")


func setup(placement: Dictionary, world_pos: Vector2 = Vector2.ZERO) -> void:
	npc_id = str(placement.get("npcId", ""))
	npc_name = str(placement.get("name", npc_id))
	kind = str(placement.get("kind", "resident"))
	location_id = str(placement.get("locationId", ""))
	pending_scene_id = str(placement.get("pendingSceneId", ""))
	position = world_pos
	_refresh_labels()
	queue_redraw()


func move_to_location(new_location_id: String, world_pos: Vector2) -> void:
	location_id = new_location_id
	position = world_pos


func set_pending_scene(scene_id: String) -> void:
	pending_scene_id = scene_id
	_refresh_labels()
	queue_redraw()


func get_npc_id() -> String:
	return npc_id


func _refresh_labels() -> void:
	if name_label != null:
		name_label.text = npc_name.split(" ")[0]
	if badge_label != null:
		badge_label.visible = not pending_scene_id.is_empty()
		badge_label.text = "!"


func _draw() -> void:
	var is_confidant := kind == "confidant"
	var body_color := Color(0.24, 0.54, 0.58) if is_confidant else Color(0.55, 0.50, 0.44)
	# Shadow
	draw_circle(Vector2(0, 9), 9.0, Color(0.1, 0.08, 0.06, 0.30))
	# Confidant brass ring
	if is_confidant:
		draw_arc(Vector2(0, 0), 12.0, 0.0, TAU, 24, Color(0.86, 0.68, 0.26), 2.5)
	# Ink-outlined JRPG token
	draw_circle(Vector2(0, 0), 10.0, Color(0.14, 0.11, 0.09))
	draw_circle(Vector2(0, 0), 7.8, body_color)
	draw_circle(Vector2(0, -8), 5.6, Color(0.14, 0.11, 0.09))
	draw_circle(Vector2(0, -8), 4.0, Color(0.96, 0.85, 0.72))
	# Pending scene golden alert marker
	if not pending_scene_id.is_empty():
		draw_circle(Vector2(9, -15), 6.0, Color(0.92, 0.70, 0.14))
