extends Node2D
class_name GuildLedgerMain
## Launch scene controller mounting BramblewickMap, PlayerActor (with Camera2D),
## and VenuePanel. Single source of truth for venue positions is BramblewickMap.

@onready var bramblewick_map: Node2D = $BramblewickMap
@onready var player: CharacterBody2D = $Player
@onready var venue_panel: CanvasLayer = $VenuePanel

var _wired: bool = false


func _ready() -> void:
	wire_world()


func wire_world() -> void:
	if bramblewick_map == null or player == null or venue_panel == null:
		return

	if not _wired:
		player.venue_interacted.connect(_on_player_venue_interacted)
		bramblewick_map.venue_selected.connect(_on_map_venue_selected)
		bramblewick_map.unlock_states_updated.connect(_on_unlock_states_updated)

		var gs := get_node_or_null("/root/GameState")
		if gs != null and gs.has_signal("state_changed"):
			if not gs.state_changed.is_connected(_sync_unlocks_from_game_state):
				gs.state_changed.connect(_sync_unlocks_from_game_state)
		_wired = true

	_sync_unlocks_from_game_state()
	player.sync_venues_from_map(bramblewick_map)
	player.spawn_at_venue(player.default_spawn_venue_id)


func rebuild_map_and_resync(force_placeholder: bool = false) -> void:
	if bramblewick_map == null or player == null:
		return
	bramblewick_map.force_placeholder = force_placeholder
	bramblewick_map.build_map()
	_sync_unlocks_from_game_state()
	player.sync_venues_from_map(bramblewick_map)
	player.spawn_at_venue(player.default_spawn_venue_id)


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
			var vdata: Dictionary = player.get_venue_data(active_id) if player != null else venue_panel.current_venue
			venue_panel.show_venue(
				vdata,
				not bool(state_entry.get("locked", false)),
				str(state_entry.get("reason", ""))
			)
