extends SceneTree
## Headless integration test verifying main.tscn mounts BramblewickMap, Player (with Camera2D),
## and VenuePanel, aligns all 12 venue hit targets with both art enabled and disabled,
## enforces live lock states in VenuePanel, and handles keyboard + click interaction.

var _failures: int = 0
var _started: bool = false


func _assert(cond: bool, label: String) -> void:
	if cond:
		print("PASS - " + label)
	else:
		printerr("FAIL - " + label)
		_failures += 1


func _process(_delta: float) -> bool:
	if _started:
		return false
	_started = true
	_run_tests()
	return true


func _run_tests() -> void:
	var main_scene: PackedScene = load("res://scenes/main.tscn")
	_assert(main_scene != null, "main.tscn loads")

	var main_node = main_scene.instantiate()
	root.add_child(main_node)

	var map_node = main_node.get_node_or_null("BramblewickMap")
	var player = main_node.get_node_or_null("Player")
	var panel = main_node.get_node_or_null("VenuePanel")
	_assert(map_node != null, "main.tscn mounts BramblewickMap")
	_assert(player != null, "main.tscn mounts Player")
	_assert(panel != null, "main.tscn mounts VenuePanel")

	# Ensure _ready has run in headless SceneTree mode.
	if map_node.has_method("_ready"):
		map_node._ready()
	if player.has_method("_ready"):
		player._ready()
	if panel.has_method("_ready"):
		panel._ready()
	if main_node.has_method("_ready"):
		main_node._ready()

	# Check both art enabled (manifest anchors) and art disabled (town.json fallback).
	for use_placeholder in [false, true]:
		main_node.rebuild_map_and_resync(use_placeholder)
		var mode := "placeholder" if use_placeholder else "art"
		var spawn_expected: Vector2 = map_node.get_venue_position("player-shop")
		_assert(
			player.position.distance_to(spawn_expected) < 0.5,
			"[%s] Player spawns at BramblewickMap player-shop position" % mode
		)

		var mismatched := 0
		for v_id in map_node.venues_by_id.keys():
			var marker_pos: Vector2 = map_node.get_venue_position(v_id)
			var hit: Dictionary = player.get_venue_at_point(marker_pos)
			if str(hit.get("id", "")) != v_id:
				mismatched += 1
				printerr("Mismatch [%s] for %s at %s -> got %s" % [mode, v_id, marker_pos, hit.get("id", "")])
		_assert(
			mismatched == 0 and map_node.venues_by_id.size() == 12,
			"[%s] All 12 venue marker centers match player click targets with 0 mismatches" % mode
		)

	# Switch back to art mode for interaction and live lock state tests.
	main_node.rebuild_map_and_resync(false)

	var cam: Camera2D = player.get_node_or_null("Camera2D")
	_assert(cam != null and cam.position_smoothing_enabled, "Camera2D smooth follow enabled in main.tscn")
	_assert(
		cam.limit_left == 0 and cam.limit_top == 0 and cam.limit_right == 1536 and cam.limit_bottom == 1024,
		"Camera2D limits clamped to 1536x1024"
	)

	var events := {"actions": []}
	panel.action_selected.connect(func(vid: String, aid: String): events["actions"].append([vid, aid]))

	# Keyboard movement away and [E] nearest interaction at player-shop.
	var shop_pos: Vector2 = map_node.get_venue_position("player-shop")
	player.step_movement(0.1, Vector2.RIGHT)
	_assert(player.position.x > shop_pos.x + 10.0, "Keyboard movement moves player right from spawn")
	player.spawn_at_venue("player-shop")
	_assert(player.interact_with_nearest(), "[E]/nearest interacts with player-shop")
	_assert(panel.is_panel_visible() and panel.current_venue_id == "player-shop", "VenuePanel opens for player-shop")
	_assert(panel.trigger_action("COUNTER") and events["actions"].size() == 1, "Enabled COUNTER dispatches action_selected")

	# Clicking locked vault-landing center opens VenuePanel with DELVE disabled.
	var vault_pos: Vector2 = map_node.get_venue_position("vault-landing")
	player.handle_world_click(vault_pos)
	for _i in range(40):
		player.step_movement(0.1)
	_assert(panel.is_panel_visible() and panel.current_venue_id == "vault-landing", "Click on vault-landing marker opens VenuePanel")
	var locked_buttons: Dictionary = panel.get_action_buttons()
	_assert(locked_buttons.has("DELVE") and locked_buttons["DELVE"].disabled, "Locked vault-landing disables DELVE")
	_assert(not panel.trigger_action("DELVE"), "Locked vault-landing blocks DELVE dispatch")

	# Live unlock on Day 4 updates both player state and the open VenuePanel.
	map_node.evaluate_unlock_states(4, 0, 0, 1)
	var unlocked_buttons: Dictionary = panel.get_action_buttons()
	_assert(unlocked_buttons.has("DELVE") and not unlocked_buttons["DELVE"].disabled, "Day 4 live unlock enables DELVE in open VenuePanel")
	_assert(panel.trigger_action("DELVE") and events["actions"].size() == 2, "Unlocked vault-landing dispatches DELVE")

	main_node.free()
	quit(1 if _failures > 0 else 0)
