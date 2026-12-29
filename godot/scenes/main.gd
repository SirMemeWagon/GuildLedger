extends Node2D
class_name GuildLedgerMain
## Launch scene controller mounting BramblewickMap, PlayerActor (with Camera2D),
## and VenuePanel. Single source of truth for venue positions is BramblewickMap.

const NPC_SCENE := preload("res://scenes/actors/npc_actor.tscn")
const VISITOR_SCENE := preload("res://scenes/actors/visitor_actor.tscn")

var _residents: Dictionary = {}
var _visitors: Dictionary = {}

@onready var bramblewick_map: Node2D = $BramblewickMap
@onready var player: CharacterBody2D = $Player
@onready var venue_panel: CanvasLayer = $VenuePanel
@onready var hud: CanvasLayer = get_node_or_null("Hud")

var last_action_result: Dictionary = {}
var _wired: bool = false
var _feedback_layer: CanvasLayer = null
var _feedback_panel: PanelContainer = null
var _feedback_title: Label = null
var _feedback_body: Label = null
var _next_cycle_button: Button = null


func _ready() -> void:
	wire_world()


func wire_world() -> void:
	if bramblewick_map == null or player == null or venue_panel == null:
		return

	if not _wired:
		player.venue_interacted.connect(_on_player_venue_interacted)
		bramblewick_map.venue_selected.connect(_on_map_venue_selected)
		bramblewick_map.unlock_states_updated.connect(_on_unlock_states_updated)
		if venue_panel.has_signal("action_requested") and not venue_panel.action_requested.is_connected(_on_venue_action_requested):
			venue_panel.action_requested.connect(_on_venue_action_requested)
		elif not venue_panel.action_selected.is_connected(_on_venue_action_selected):
			venue_panel.action_selected.connect(_on_venue_action_selected)

		var gs := get_node_or_null("/root/GameState")
		if gs != null:
			gs.npc_schedule_updated.connect(_sync_residents)
			gs.visitors_updated.connect(_sync_visitors)
			if gs.has_signal("state_changed") and not gs.state_changed.is_connected(_sync_unlocks_from_game_state):
				gs.state_changed.connect(_sync_unlocks_from_game_state)
			if gs.has_signal("audit_due") and not gs.audit_due.is_connected(_on_audit_due):
				gs.audit_due.connect(_on_audit_due)
			if hud != null and hud.has_method("bind_game_state"):
				hud.bind_game_state(gs)
		_ensure_feedback_ui()
		_wired = true

	_sync_world()


func rebuild_map_and_resync(force_placeholder: bool = false) -> void:
	if bramblewick_map == null or player == null:
		return
	bramblewick_map.force_placeholder = force_placeholder
	bramblewick_map.build_map()
	_sync_world()


func _sync_world() -> void:
	var gs := get_node_or_null("/root/GameState")
	if gs != null and gs.initialized:
		_sync_residents(gs.get_all_npc_placements())
		_sync_visitors(gs.active_visitors)
	_sync_unlocks_from_game_state()
	player.sync_venues_from_map(bramblewick_map)
	player.spawn_at_venue(player.default_spawn_venue_id)


func _sync_residents(placements: Array) -> void:
	var groups := {}
	for placement in placements:
		var venue: String = placement.locationId
		if not groups.has(venue):
			groups[venue] = []
		groups[venue].append(placement)
	_sync_actors(groups, _residents, NPC_SCENE, "npcId", -60.0)


func _sync_visitors(visitors: Array) -> void:
	_sync_actors({"market-awnings": visitors}, _visitors, VISITOR_SCENE, "id", 64.0)


# Center each group clear of the marker and its nameplate. Keep the same
# nodes when a resident moves or gains a pending scene during a shift.
func _sync_actors(groups: Dictionary, actors: Dictionary, scene: PackedScene, id_key: String, row_y: float) -> void:
	var layer: Node2D = bramblewick_map.get_actors_layer()
	var stale := actors.duplicate()
	for venue in groups:
		var anchor: Vector2 = bramblewick_map.get_venue_position(venue)
		var group: Array = groups[venue]
		for i in range(group.size()):
			var entry: Dictionary = group[i]
			var id: String = entry[id_key]
			stale.erase(id)
			if not actors.has(id):
				var actor := scene.instantiate()
				actor.name = id
				layer.add_child(actor)
				actors[id] = actor
			var x := (i - (group.size() - 1) * 0.5) * 58.0
			actors[id].setup(entry, anchor + Vector2(x, row_y))
	for id in stale:
		layer.remove_child(stale[id])
		stale[id].queue_free()
		actors.erase(id)


func _sync_unlocks_from_game_state() -> void:
	if bramblewick_map == null:
		return
	var gs := get_node_or_null("/root/GameState")
	if gs != null and bool(gs.get("initialized")):
		bramblewick_map.evaluate_unlock_states(
			int(gs.get("day")),
			int(gs.call("get_bond_rank", "orin")),
			int(gs.call("get_bond_rank", "bram")),
			int(gs.get("cycle"))
		)


func _resolve_live_lock(venue_id: String, fallback_data: Dictionary) -> Dictionary:
	var marker: Node = bramblewick_map.get_venue_node(venue_id) if bramblewick_map != null and bramblewick_map.has_method("get_venue_node") else null
	if marker != null and "is_locked" in marker:
		return {
			"unlocked": not bool(marker.is_locked),
			"reason": str(marker.lock_reason) if "lock_reason" in marker else "",
		}
	return {
		"unlocked": bool(fallback_data.get("unlocked", true)),
		"reason": str(fallback_data.get("lock_reason", "")),
	}


func _on_player_venue_interacted(venue_id: String, venue_data: Dictionary) -> void:
	if venue_panel == null:
		return
	var lock_info := _resolve_live_lock(venue_id, venue_data)
	venue_panel.show_venue(venue_data, bool(lock_info["unlocked"]), str(lock_info["reason"]))


func _on_map_venue_selected(venue_id: String) -> void:
	if player == null:
		return
	player.interact_with_venue(venue_id)


func _on_unlock_states_updated(states: Dictionary) -> void:
	if player != null:
		player.update_venue_unlock_states(states)
	if venue_panel != null and venue_panel.is_panel_visible():
		var active_id: String = venue_panel.current_venue_id
		if states.has(active_id):
			var state_entry: Dictionary = states[active_id]
			# A transaction can emit state_changed from inside Button.pressed.
			# Leave the controls and keyboard focus intact unless the lock changed.
			var unlocked := not bool(state_entry.get("locked", false))
			var reason := str(state_entry.get("reason", ""))
			if venue_panel.current_unlocked == unlocked and (unlocked or venue_panel.current_lock_reason == reason):
				return
			var vdata: Dictionary = player.get_venue_data(active_id) if player != null else venue_panel.current_venue
			venue_panel.show_venue(vdata, unlocked, reason)


func _on_venue_action_selected(venue_id: String, action_id: String) -> void:
	_on_venue_action_requested(venue_id, action_id, {})


func _on_venue_action_requested(venue_id: String, action_id: String, params: Dictionary = {}) -> void:
	var gs := get_node_or_null("/root/GameState")
	if gs == null or not gs.has_method("perform_venue_action"):
		return
	var result: Dictionary = gs.call("perform_venue_action", venue_id, action_id, params)
	last_action_result = result.duplicate(true)
	_sync_unlocks_from_game_state()
	if hud != null and hud.has_method("apply_snapshot") and gs.has_method("get_hud_snapshot"):
		hud.call("apply_snapshot", gs.call("get_hud_snapshot"))
	_show_feedback(str(result.get("title", action_id)), str(result.get("message", "")))


func _on_audit_due(_cycle: int, _due_cents: int) -> void:
	var gs := get_node_or_null("/root/GameState")
	if gs != null and gs.has_method("evaluate_audit"):
		var res: Dictionary = gs.call("evaluate_audit")
		last_action_result = res.duplicate(true)
		_show_feedback(str(res.get("title", "Guild Audit")), str(res.get("message", "")))


func _on_next_cycle_pressed() -> void:
	trigger_next_cycle()


func trigger_next_cycle() -> Dictionary:
	var gs := get_node_or_null("/root/GameState")
	if gs == null or not gs.has_method("start_next_cycle"):
		return {"ok": false}
	var res: Dictionary = gs.call("start_next_cycle")
	last_action_result = res.duplicate(true)
	_sync_unlocks_from_game_state()
	if hud != null and hud.has_method("apply_snapshot") and gs.has_method("get_hud_snapshot"):
		hud.call("apply_snapshot", gs.call("get_hud_snapshot"))
	_show_feedback(str(res.get("title", "Cycle")), str(res.get("message", "")))
	return res


func get_next_cycle_button() -> Button:
	_ensure_feedback_ui()
	return _next_cycle_button


func get_last_action_result() -> Dictionary:
	return last_action_result.duplicate(true)


func is_feedback_visible() -> bool:
	return _feedback_panel != null and _feedback_panel.visible


func get_feedback_text() -> String:
	return _feedback_body.text if _feedback_body != null else ""


func _ensure_feedback_ui() -> void:
	if _feedback_layer != null:
		return
	_feedback_layer = CanvasLayer.new()
	_feedback_layer.name = "ActionFeedbackLayer"
	_feedback_layer.layer = 12
	add_child(_feedback_layer)

	_feedback_panel = PanelContainer.new()
	_feedback_panel.name = "ActionFeedbackPanel"
	_feedback_panel.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_feedback_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_feedback_panel.offset_left = 24
	_feedback_panel.offset_right = 644
	_feedback_panel.offset_top = -124
	_feedback_panel.offset_bottom = -28
	_feedback_panel.custom_minimum_size = Vector2(620, 96)
	_feedback_panel.visible = false
	_feedback_layer.add_child(_feedback_panel)

	var margin := MarginContainer.new()
	margin.add_theme_constant_override("margin_left", 14)
	margin.add_theme_constant_override("margin_right", 14)
	margin.add_theme_constant_override("margin_top", 10)
	margin.add_theme_constant_override("margin_bottom", 10)
	_feedback_panel.add_child(margin)

	var vbox := VBoxContainer.new()
	margin.add_child(vbox)

	_feedback_title = Label.new()
	_feedback_title.name = "FeedbackTitle"
	_feedback_title.modulate = Color(0.95, 0.80, 0.36)
	vbox.add_child(_feedback_title)

	_feedback_body = Label.new()
	_feedback_body.name = "FeedbackBody"
	_feedback_body.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	vbox.add_child(_feedback_body)

	_next_cycle_button = Button.new()
	_next_cycle_button.name = "NextCycleButton"
	_next_cycle_button.text = "Start Next Cycle"
	_next_cycle_button.visible = false
	_next_cycle_button.pressed.connect(_on_next_cycle_pressed)
	vbox.add_child(_next_cycle_button)


func _show_feedback(title: String, body: String) -> void:
	_ensure_feedback_ui()
	if _feedback_title != null:
		_feedback_title.text = title
	if _feedback_body != null:
		_feedback_body.text = body
	if _next_cycle_button != null:
		var gs := get_node_or_null("/root/GameState")
		var can_advance: bool = gs != null and bool(gs.get("audit_resolved_this_cycle")) and not bool(gs.get("game_over"))
		_next_cycle_button.visible = can_advance
	if _feedback_panel != null:
		_feedback_panel.visible = true
