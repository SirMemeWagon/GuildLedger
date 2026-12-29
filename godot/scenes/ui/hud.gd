extends CanvasLayer
class_name EconomyHud
## Top-bar parchment HUD displaying Day 1-14, Daylight/Dusk slot, gold,
## 4,000g Audit target, Market Trend, town prosperity/mood, and passing visitors.

signal advance_slot_requested()

var _last_snapshot: Dictionary = {}

@onready var day_label: Label = $Root/TopBar/Margin/HBox/DayLabel
@onready var slot_label: Label = $Root/TopBar/Margin/HBox/SlotLabel
@onready var gold_label: Label = $Root/TopBar/Margin/HBox/GoldLabel
@onready var audit_label: Label = $Root/TopBar/Margin/HBox/AuditLabel
@onready var economy_label: Label = $Root/TopBar/Margin/HBox/EconomyLabel
@onready var visitors_label: Label = $Root/TopBar/Margin/HBox/VisitorsLabel
@onready var trend_label: Label = $Root/TrendBar/TrendLabel
@onready var warning_label: Label = $Root/WarningLabel
@onready var advance_button: Button = $Root/TopBar/Margin/HBox/AdvanceButton


func _ready() -> void:
	if advance_button != null and not advance_button.pressed.is_connected(_on_advance_pressed):
		advance_button.pressed.connect(_on_advance_pressed)
	var gs := get_node_or_null("/root/GameState")
	if gs != null and gs.has_method("get_hud_snapshot"):
		bind_game_state(gs)


func bind_game_state(gs: Node) -> void:
	if gs == null:
		return
	if not gs.state_changed.is_connected(_on_state_changed.bind(gs)):
		gs.state_changed.connect(_on_state_changed.bind(gs))
	if not advance_slot_requested.is_connected(gs.advance_slot):
		advance_slot_requested.connect(gs.advance_slot)
	apply_snapshot(gs.get_hud_snapshot())


func apply_snapshot(snap: Dictionary) -> void:
	_last_snapshot = snap.duplicate(true)
	if advance_button != null:
		var final_day := int(snap.get("day", 1)) >= int(snap.get("cycle_days", 14))
		var dusk := str(snap.get("slot", "Daylight")) == "Dusk"
		advance_button.disabled = (final_day and dusk) or bool(snap.get("game_over", false))
		if final_day:
			advance_button.text = "Guild Audit" if dusk else "Dusk · Audit"
		else:
			advance_button.text = "Next Dawn" if dusk else "To Dusk"
	if day_label != null:
		day_label.text = "Day %d / %d" % [int(snap.get("day", 1)), int(snap.get("cycle_days", 14))]
	if slot_label != null:
		var slot_text := str(snap.get("slot", "Daylight"))
		slot_label.text = slot_text
		slot_label.modulate = Color(0.92, 0.72, 0.24) if slot_text == "Daylight" else Color(0.72, 0.62, 0.94)
	if gold_label != null:
		gold_label.text = "Gold: %s" % str(snap.get("gold_text", "300.00g"))
	if audit_label != null:
		audit_label.text = "Audit: %s" % str(snap.get("audit_target_text", "4,000g"))
	if economy_label != null:
		economy_label.text = "%s (%d) · Mood: %s" % [
			str(snap.get("condition_label", "Honest Trade")),
			int(snap.get("prosperity", 50)),
			str(snap.get("avg_mood_label", "Calm")),
		]
	if visitors_label != null:
		visitors_label.text = "Visitors: %d" % int(snap.get("visitor_count", 0))
	if trend_label != null:
		var trend: Dictionary = snap.get("trend", {})
		trend_label.text = "Trend: %s" % str(trend.get("label", "Calm Opening"))
	var dispatch := PackedStringArray()
	if not str(snap.get("dawn_line", "")).is_empty():
		dispatch.append("Dawn · %s" % snap.dawn_line)
	if not str(snap.get("board_line", "")).is_empty():
		dispatch.append("Notice Board · %s" % snap.board_line)
	$Root/Dispatch.text = "\n".join(dispatch)
	if warning_label != null:
		var warn: Dictionary = snap.get("warning", {})
		warning_label.visible = not warn.is_empty()
		warning_label.text = str(warn.get("message", ""))


func get_display_values() -> Dictionary:
	return {
		"day": day_label.text if day_label != null else "",
		"slot": slot_label.text if slot_label != null else "",
		"gold": gold_label.text if gold_label != null else "",
		"audit": audit_label.text if audit_label != null else "",
		"economy": economy_label.text if economy_label != null else "",
		"visitors": visitors_label.text if visitors_label != null else "",
		"trend": trend_label.text if trend_label != null else "",
	}


func _on_advance_pressed() -> void:
	advance_slot_requested.emit()


func _on_state_changed(gs: Node) -> void:
	apply_snapshot(gs.get_hud_snapshot())
