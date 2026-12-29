extends CanvasLayer
class_name VenuePanel
## Warm parchment & brass HUD panel displaying the active venue's legal actions
## (COUNTER, DELVE, BOND, AUDIT, RUMOR, etc.) and lock status.

signal action_selected(venue_id: String, action_id: String)
signal action_requested(venue_id: String, action_id: String, params: Dictionary)
signal panel_closed(venue_id: String)

const DELVE_MODES := [
	{"id": "avoid", "label": "Avoid Hazards"},
	{"id": "fight", "label": "Fight Guardians"},
	{"id": "bodyguard", "label": "Hire Bodyguard"},
]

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

const TERMS := {
	"smithing": "Fine blades fetch more. Curios fetch less.",
	"tailoring": "Stock costs less, but buyers bid low.",
	"enchanting": "Curios fetch more. The Vault grows wilder.",
	"mining": "Buy stock for less. Mind the loose stone below.",
	"jeweller": "Curios command a premium. So do supplies.",
	"copper-escort": "A steady spear for one delve. Fewer mishaps.",
	"shieldbearer": "One delve under iron guard. A reliquary assured.",
	"vault-veteran": "Our safest guide. One delve, one reliquary.",
}

@onready var contract: VBoxContainer = $Root/Panel/Margin/VBox/Contract
@onready var choice: OptionButton = contract.get_node("Choice")
@onready var terms: Label = contract.get_node("Terms")
@onready var confirm: Button = contract.get_node("Confirm")

var current_venue_id: String = ""
var current_venue: Dictionary = {}
var current_unlocked: bool = true
var current_lock_reason: String = ""
var selected_delve_mode: String = "avoid"
var selected_bodyguard_id: String = "copper-escort"
var _action_buttons: Dictionary = {}
var _delve_mode_buttons: Dictionary = {}
var goods_picker: OptionButton
var selected_good_id := "herb-tonic"

@onready var panel: PanelContainer = $Root/Panel
@onready var title_label: Label = $Root/Panel/Margin/VBox/Header/TitleLabel
@onready var status_label: Label = $Root/Panel/Margin/VBox/Header/StatusLabel
@onready var district_label: Label = $Root/Panel/Margin/VBox/DistrictLabel
@onready var description_label: Label = $Root/Panel/Margin/VBox/DescriptionLabel
@onready var lock_label: Label = $Root/Panel/Margin/VBox/LockLabel
@onready var actions_box: VBoxContainer = $Root/Panel/Margin/VBox/ActionsBox
@onready var close_button: Button = $Root/Panel/Margin/VBox/CloseButton


func _ready() -> void:
	if not choice.item_selected.is_connected(_preview_choice):
		choice.item_selected.connect(_preview_choice)
	if not confirm.pressed.is_connected(_sign_contract):
		confirm.pressed.connect(_sign_contract)
	var gs := get_node_or_null("/root/GameState")
	if gs != null and not gs.state_changed.is_connected(_refresh_copy):
		gs.state_changed.connect(_refresh_copy)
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
	current_unlocked = is_unlocked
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
	_refresh_copy()


func _refresh_copy() -> void:
	var loader := get_node_or_null("/root/DataLoader")
	var gs := get_node_or_null("/root/GameState")
	if not is_panel_visible() or loader == null or gs == null:
		return
	var district := str(current_venue.get("districtId", ""))
	var line: String = loader.district_line(district, gs.slot, gs.day)
	# Keep the local dawn report available after the shops open.
	district_label.tooltip_text = loader.district_line(district, "Dawn", gs.day)
	district_label.mouse_filter = Control.MOUSE_FILTER_PASS
	description_label.text = (str(current_venue.get("description", "")) + "\n" + line).strip_edges()
	var shop := current_venue_id == "player-shop"
	var audit_locked: bool = bool(gs.game_over) or bool(gs.audit_pending) or bool(gs.audit_resolved_this_cycle)
	contract.visible = current_unlocked and not audit_locked and (shop or "DELVE" in current_venue.get("actions", []))
	for action in _action_buttons:
		var read_only: bool = action in ["NOTICE_BOARD", "RUMOR"]
		_action_buttons[action].disabled = not current_unlocked or gs.game_over or (audit_locked and not read_only)
	if goods_picker != null:
		goods_picker.disabled = not current_unlocked or audit_locked
		_refresh_goods()
	var hired := not str(gs.hired_bodyguard_id).is_empty()
	for mode in _delve_mode_buttons:
		_delve_mode_buttons[mode].disabled = not current_unlocked or audit_locked or hired
		_delve_mode_buttons[mode].button_pressed = mode == ("bodyguard" if hired else selected_delve_mode)
	if not contract.visible:
		return
	var entries: Dictionary = loader.tracks_by_id if shop else loader.bodyguards_by_id
	var active: String = gs.active_track_id if shop else gs.hired_bodyguard_id
	choice.clear()
	for id in entries:
		var label: String = entries[id].name
		if not shop:
			label += " (%s)" % gs.format_gold_cents(entries[id].feeCents)
		choice.add_item(label)
		choice.set_item_metadata(choice.item_count - 1, id)
		if id == active:
			choice.select(choice.item_count - 1)
	if not shop:
		set_bodyguard_id(selected_bodyguard_id if active.is_empty() else active)
	choice.disabled = not shop and not active.is_empty()
	if choice.item_count > 0:
		_preview_choice(choice.selected)
	else:
		contract.hide()


func _preview_choice(index: int) -> void:
	var gs := get_node("/root/GameState")
	var loader := get_node("/root/DataLoader")
	var id: String = choice.get_item_metadata(index)
	terms.text = TERMS.get(id, "")
	if current_venue_id == "player-shop":
		var fee: int = loader.get_business_track(id).switchCostCents
		confirm.disabled = id == gs.active_track_id or gs.game_over or gs.audit_pending or gs.audit_resolved_this_cycle
		confirm.text = "Your trade" if id == gs.active_track_id else "Change trade for %s" % gs.format_gold_cents(fee)
	else:
		var fee: int = loader.get_bodyguard(id).feeCents
		var has_active := not str(gs.hired_bodyguard_id).is_empty()
		if not has_active:
			set_bodyguard_id(id)
		confirm.disabled = has_active or gs.game_over or gs.audit_pending or gs.audit_resolved_this_cycle
		confirm.text = "Hired for next delve" if has_active else "Hire for %s" % gs.format_gold_cents(fee)


func _sign_contract() -> void:
	if not current_unlocked or not contract.is_visible_in_tree() or confirm.disabled:
		return
	var gs := get_node("/root/GameState")
	if gs.game_over or gs.audit_pending or gs.audit_resolved_this_cycle:
		terms.text = "Contracts are closed until the next cycle."
		return
	var id: String = choice.get_item_metadata(choice.selected)
	var result: Dictionary
	if current_venue_id == "player-shop":
		result = gs.set_business_track(id, true)
	else:
		result = gs.hire_bodyguard(id)
	if not result.ok:
		terms.text = result.message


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


func get_delve_mode_buttons() -> Dictionary:
	return _delve_mode_buttons.duplicate()


func set_delve_mode(mode: String) -> void:
	for m in DELVE_MODES:
		if str(m["id"]) == mode:
			selected_delve_mode = mode
			_update_delve_mode_styles()
			return


func set_bodyguard_id(bodyguard_id: String) -> void:
	if current_venue_id == "player-shop":
		return
	for i in range(choice.item_count):
		if str(choice.get_item_metadata(i)) == bodyguard_id:
			var changed := selected_bodyguard_id != bodyguard_id or choice.selected != i
			selected_bodyguard_id = bodyguard_id
			choice.select(i)
			if changed:
				_preview_choice(i)
			return


func _refresh_goods() -> void:
	var gs := get_node("/root/GameState")
	var loader := get_node("/root/DataLoader")
	goods_picker.clear()
	for id in loader.goods_by_id:
		var index := goods_picker.item_count
		goods_picker.add_item("%s · %d in stock" % [loader.goods_by_id[id].name, gs.get_stock_qty(id)])
		goods_picker.set_item_metadata(index, id)
		if id == selected_good_id:
			goods_picker.select(index)
	if goods_picker.selected >= 0:
		_select_good(goods_picker.selected)


func _select_good(index: int) -> void:
	var gs := get_node("/root/GameState")
	selected_good_id = goods_picker.get_item_metadata(index)
	if _action_buttons.has("WHOLESALE"):
		var buy: Button = _action_buttons.WHOLESALE
		var cost: int = gs.get_wholesale_price_cents(selected_good_id)
		buy.text = "Buy one wholesale · %s" % gs.format_gold_cents(cost)
		buy.disabled = goods_picker.disabled or cost > gs.gold_cents
	if _action_buttons.has("COUNTER"):
		var sell: Button = _action_buttons.COUNTER
		sell.text = "Sell one at counter · %s" % gs.format_gold_cents(gs.get_counter_price_cents(selected_good_id))
		sell.disabled = goods_picker.disabled or gs.get_stock_qty(selected_good_id) < 1


func _build_action_params(action_id: String, overrides: Dictionary = {}) -> Dictionary:
	var params := overrides.duplicate(true)
	if goods_picker != null and action_id in ["COUNTER", "WHOLESALE"] and not params.has("good_id"):
		params["good_id"] = selected_good_id
	if action_id == "DELVE":
		var gs := get_node_or_null("/root/GameState")
		var active_bg := str(gs.get("hired_bodyguard_id")) if gs != null else ""
		if not active_bg.is_empty():
			params["mode"] = "bodyguard"
			params["bodyguard_id"] = active_bg
		else:
			if not params.has("mode") or str(params["mode"]).is_empty():
				params["mode"] = selected_delve_mode
			if str(params["mode"]) == "bodyguard" and (not params.has("bodyguard_id") or str(params["bodyguard_id"]).is_empty()):
				params["bodyguard_id"] = selected_bodyguard_id
	return params


func _update_delve_mode_styles() -> void:
	for mode_id in _delve_mode_buttons.keys():
		var btn: Button = _delve_mode_buttons[mode_id]
		if btn != null:
			btn.button_pressed = (str(mode_id) == selected_delve_mode)


func trigger_action(action_id: String, params: Dictionary = {}) -> bool:
	if current_venue_id.is_empty() or not current_unlocked:
		return false
	if not _action_buttons.has(action_id):
		return false
	var btn: Button = _action_buttons[action_id]
	if btn.disabled:
		return false
	var resolved_params := _build_action_params(action_id, params)
	action_requested.emit(current_venue_id, action_id, resolved_params)
	if action_id == "DELVE" and resolved_params.get("mode") == "bodyguard":
		set_delve_mode("avoid")
	action_selected.emit(current_venue_id, action_id)
	return true


func _rebuild_action_buttons(actions: Array) -> void:
	_action_buttons.clear()
	_delve_mode_buttons.clear()
	goods_picker = null
	if actions_box == null:
		return
	for child in actions_box.get_children():
		actions_box.remove_child(child)
		child.queue_free()

	if current_venue_id == "player-shop":
		goods_picker = OptionButton.new()
		goods_picker.name = "StockChoice"
		goods_picker.item_selected.connect(_select_good)
		actions_box.add_child(goods_picker)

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

		if action_id == "DELVE":
			var mode_row := HBoxContainer.new()
			mode_row.name = "DelveModeRow"
			actions_box.add_child(mode_row)
			for mode_entry in DELVE_MODES:
				var mode_id := str(mode_entry["id"])
				var mbtn := Button.new()
				mbtn.name = "DelveMode_%s" % mode_id
				mbtn.text = str(mode_entry["label"])
				mbtn.toggle_mode = true
				mbtn.button_pressed = (mode_id == selected_delve_mode)
				mbtn.disabled = not current_unlocked
				mbtn.pressed.connect(func():
					set_delve_mode(mode_id)
				)
				mode_row.add_child(mbtn)
				_delve_mode_buttons[mode_id] = mbtn


func _on_action_button_pressed(action_id: String) -> void:
	trigger_action(action_id)
