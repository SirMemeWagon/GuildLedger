extends Area2D
## Interactive map marker for a single Bramblewick venue in Guild Ledger.
## Designed for proximity/click selection (Task #4) and live lock states.

signal venue_selected(venue_id: String)
signal lock_state_changed(venue_id: String, locked: bool, reason: String)

const KIND_COLORS := {
	"shop": Color(0.95, 0.76, 0.28, 1.0),
	"civic": Color(0.32, 0.56, 0.86, 1.0),
	"social": Color(0.88, 0.56, 0.38, 1.0),
	"market": Color(0.38, 0.74, 0.48, 1.0),
	"dungeon": Color(0.58, 0.42, 0.82, 1.0),
}

const LOCKED_COLOR := Color(0.76, 0.22, 0.26, 1.0)
const DEFAULT_COLOR := Color(0.82, 0.72, 0.50, 1.0)
const RING_RIM_COLOR := Color(0.14, 0.10, 0.08, 0.92)

@export var venue_id: String = ""
@export var venue_name: String = ""
@export var district_id: String = ""
@export var kind: String = "social"
@export var npc_capacity: int = 0
@export var dungeon_tier: int = 0
@export var is_locked: bool = false
@export var lock_reason: String = ""

var actions: PackedStringArray = PackedStringArray()
var unlock_rule: Dictionary = {}
var scene_aliases: PackedStringArray = PackedStringArray()
var map_norm: Vector2 = Vector2.ZERO
var is_highlighted: bool = false
var hover_summary: String = ""

@onready var _rim: Polygon2D = $BadgeRim
@onready var _fill: Polygon2D = $BadgeFill
@onready var _highlight: Polygon2D = $HighlightRing
@onready var _lock_badge: Node2D = $LockBadge
@onready var _lock_label: Label = $LockBadge/LockLabel
@onready var _name_panel: PanelContainer = $NameTag
@onready var _name_label: Label = $NameTag/NameLabel


func _ready() -> void:
	_build_circle_polygon(_rim, 18.0, 20)
	_build_circle_polygon(_fill, 14.0, 20)
	_build_circle_polygon(_highlight, 25.0, 24)
	_rim.color = RING_RIM_COLOR
	_highlight.visible = is_highlighted
	input_pickable = true
	input_event.connect(_on_input_event)
	mouse_entered.connect(_on_mouse_entered)
	mouse_exited.connect(_on_mouse_exited)
	_refresh_visuals()


func configure(venue_data: Dictionary, world_pos: Vector2, norm_coord: Vector2 = Vector2.ZERO) -> void:
	venue_id = str(venue_data.get("id", ""))
	venue_name = str(venue_data.get("name", venue_id))
	district_id = str(venue_data.get("districtId", ""))
	kind = str(venue_data.get("kind", "social"))
	npc_capacity = int(venue_data.get("npcCapacity", 0))
	dungeon_tier = int(venue_data.get("dungeonTier", 0))
	unlock_rule = venue_data.get("unlock", {}) if typeof(venue_data.get("unlock", null)) == TYPE_DICTIONARY else {}
	map_norm = norm_coord

	actions = PackedStringArray()
	for a in venue_data.get("actions", []):
		actions.append(str(a))

	scene_aliases = PackedStringArray()
	for alias in venue_data.get("sceneAliases", []):
		scene_aliases.append(str(alias))

	name = venue_id if not venue_id.is_empty() else "VenueMarker"
	position = world_pos
	set_meta("venue_id", venue_id)
	set_meta("district_id", district_id)
	set_meta("kind", kind)
	if is_node_ready():
		_refresh_visuals()


func set_locked(locked: bool, reason: String = "") -> void:
	var changed := (is_locked != locked) or (lock_reason != reason)
	is_locked = locked
	lock_reason = reason if locked else ""
	if is_node_ready():
		_refresh_visuals()
	if changed:
		lock_state_changed.emit(venue_id, is_locked, lock_reason)


func set_highlighted(active: bool) -> void:
	is_highlighted = active
	if _highlight != null:
		_highlight.visible = is_highlighted
	if _name_panel != null:
		_name_panel.modulate = Color(1.0, 1.0, 1.0, 1.0) if active else Color(0.94, 0.90, 0.82, 0.92)


func get_summary() -> Dictionary:
	return {
		"id": venue_id,
		"name": venue_name,
		"district_id": district_id,
		"kind": kind,
		"actions": Array(actions),
		"npc_capacity": npc_capacity,
		"dungeon_tier": dungeon_tier,
		"is_locked": is_locked,
		"lock_reason": lock_reason,
		"position": position,
	}


func _refresh_visuals() -> void:
	var base_col: Color = KIND_COLORS.get(kind, DEFAULT_COLOR)
	_fill.color = LOCKED_COLOR if is_locked else base_col
	_lock_badge.visible = is_locked
	if is_locked:
		_lock_label.text = "LOCKED"
		hover_summary = "%s — Locked (%s)" % [venue_name, lock_reason if not lock_reason.is_empty() else "Requirements unmet"]
		_fill.modulate = Color(0.95, 0.85, 0.85, 1.0)
	else:
		var action_text := ", ".join(actions)
		hover_summary = "%s [%s]" % [venue_name, action_text]
		_fill.modulate = Color(1.0, 1.0, 1.0, 1.0)

	_name_panel.tooltip_text = hover_summary
	_name_label.text = venue_name
	_name_panel.visible = not venue_name.is_empty()
	_highlight.visible = is_highlighted


func _build_circle_polygon(poly: Polygon2D, radius: float, segments: int) -> void:
	if poly == null:
		return
	var pts := PackedVector2Array()
	for i in range(segments):
		var angle := (TAU * float(i)) / float(segments)
		pts.append(Vector2(cos(angle) * radius, sin(angle) * radius))
	poly.polygon = pts


func _on_input_event(_viewport: Node, event: InputEvent, _shape_idx: int) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		venue_selected.emit(venue_id)


func _on_mouse_entered() -> void:
	set_highlighted(true)


func _on_mouse_exited() -> void:
	set_highlighted(false)
