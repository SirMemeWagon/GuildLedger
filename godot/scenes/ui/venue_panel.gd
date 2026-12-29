extends CanvasLayer
class_name VenuePanel
## Warm parchment & brass HUD panel displaying the active venue's legal actions
## (COUNTER, DELVE, BOND, AUDIT, RUMOR, etc.) and lock status.

signal action_selected(venue_id: String, action_id: String)
signal panel_closed(venue_id: String)

const ACTION_LABELS := {
	"COUNTER": "Open Shop Counter",
	"WHOLESALE": "Wholesale Catalog",
	"DELVE": "Enter Dungeon",
	"BOND": "Visit Confidant",
	"AUDIT": "Guild Audit Hall",
	"NOTICE_BOARD": "Market Trend Board",
	"RUMOR": "Gather Rumors",
	"CONSIGNMENT": "Caravan Consignment",
}

var current_venue_id: String = ""
var current_venue: Dictionary = {}
var current_unlocked: bool = true
var current_lock_reason: String = ""
var _action_buttons: Dictionary = {}

@onready var panel: PanelContainer = $Root/Panel
@onready var title_label: Label = $Root/Panel/Margin/VBox/Header/TitleLabel
@onready var status_label: Label = $Root/Panel/Margin/VBox/Header/StatusLabel
@onready var district_label: Label = $Root/Panel/Margin/VBox/DistrictLabel
@onready var description_label: Label = $Root/Panel/Margin/VBox/DescriptionLabel
@onready var lock_label: Label = $Root/Panel/Margin/VBox/LockLabel
@onready var actions_box: VBoxContainer = $Root/Panel/Margin/VBox/ActionsBox
@onready var close_button: Button = $Root/Panel/Margin/VBox/CloseButton


func _ready() -> void:
	if close_button != null and not close_button.pressed.is_connected(hide_panel):
		close_button.pressed.connect(hide_panel)
	if panel != null:
		panel.visible = false


func _unhandled_input(event: InputEvent) -> void:
	if panel != null and panel.visible and event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_ESCAPE or event.keycode == KEY_ESCAPE:
			hide_panel()
			get_viewport().set_input_as_handled()


func show_venue(venue_data: Dictionary, is_unlocked: bool = true, lock_reason: String = "") -> void:
	current_venue = venue_data.duplicate(true)
	current_venue_id = str(venue_data.get("id", ""))
	current_unlocked = bool(venue_data.get("unlocked", is_unlocked)) if venue_data.has("unlocked") and is_unlocked else is_unlocked
	current_lock_reason = lock_reason if not lock_reason.is_empty() else str(venue_data.get("lock_reason", ""))

	if title_label != null:
		title_label.text = str(venue_data.get("name", current_venue_id))
	if district_label != null:
		var raw_dist := str(venue_data.get("districtId", "")).replace("-", " ").capitalize()
		district_label.text = raw_dist if not raw_dist.is_empty() else "Bramblewick"
	if description_label != null:
		description_label.text = str(venue_data.get("description", ""))
	if status_label != null:
		status_label.text = "OPEN" if current_unlocked else "LOCKED"
		status_label.modulate = Color(0.22, 0.56, 0.28) if current_unlocked else Color(0.76, 0.22, 0.18)
	if lock_label != null:
		lock_label.visible = not current_unlocked
		lock_label.text = current_lock_reason if not current_lock_reason.is_empty() else "This venue is currently sealed."

	_rebuild_action_buttons(venue_data.get("actions", []))

	if panel != null:
		panel.visible = true


func hide_panel() -> void:
	var closed_id := current_venue_id
	if panel != null:
		panel.visible = false
	if not closed_id.is_empty():
		panel_closed.emit(closed_id)


func is_panel_visible() -> bool:
	return panel != null and panel.visible


func get_action_buttons() -> Dictionary:
	return _action_buttons.duplicate()


func trigger_action(action_id: String) -> bool:
	if current_venue_id.is_empty() or not current_unlocked:
		return false
	if not _action_buttons.has(action_id):
		return false
	var btn: Button = _action_buttons[action_id]
	if btn.disabled:
		return false
	action_selected.emit(current_venue_id, action_id)
	return true


func _rebuild_action_buttons(actions: Array) -> void:
	_action_buttons.clear()
	if actions_box == null:
		return
	for child in actions_box.get_children():
		actions_box.remove_child(child)
		child.free()

	for raw_action in actions:
		var action_id := str(raw_action)
		var btn := Button.new()
		btn.name = "Action_%s" % action_id
		btn.text = "%s (%s)" % [str(ACTION_LABELS.get(action_id, action_id.capitalize())), action_id]
		btn.disabled = not current_unlocked
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		btn.pressed.connect(_on_action_button_pressed.bind(action_id))
		actions_box.add_child(btn)
		_action_buttons[action_id] = btn


func _on_action_button_pressed(action_id: String) -> void:
	trigger_action(action_id)
