extends Node2D
class_name VisitorActor
## Passing merchant, mercenary, or relic collector attracted by town prosperity.

const ARCHETYPE_COLORS := {
	"caravan-merchant": Color(0.82, 0.56, 0.22),
	"guild-mercenary": Color(0.38, 0.48, 0.62),
	"relic-collector": Color(0.62, 0.36, 0.66),
}

var visitor_id: String = ""
var archetype_id: String = "traveler"
var visitor_name: String = "Traveler"
var budget_cents: int = 0
var town_influx_cents: int = 0

@onready var name_label: Label = get_node_or_null("NameLabel")


func setup(visitor: Dictionary, world_pos: Vector2 = Vector2.ZERO) -> void:
	visitor_id = str(visitor.get("id", ""))
	archetype_id = str(visitor.get("archetypeId", "traveler"))
	visitor_name = str(visitor.get("name", "Traveler"))
	budget_cents = int(visitor.get("budgetCents", 0))
	town_influx_cents = int(visitor.get("townInfluxCents", 0))
	position = world_pos
	if name_label != null:
		name_label.text = visitor_name.split(" ")[0]
	queue_redraw()


func get_visitor_id() -> String:
	return visitor_id


func _draw() -> void:
	var fill: Color = ARCHETYPE_COLORS.get(archetype_id, Color(0.7, 0.6, 0.35))
	var diamond := PackedVector2Array([
		Vector2(0, -11),
		Vector2(10, 0),
		Vector2(0, 11),
		Vector2(-10, 0),
	])
	var outer := PackedVector2Array([
		Vector2(0, -13),
		Vector2(12, 0),
		Vector2(0, 13),
		Vector2(-12, 0),
	])
	draw_colored_polygon(outer, Color(0.14, 0.11, 0.09))
	draw_colored_polygon(diamond, fill)
