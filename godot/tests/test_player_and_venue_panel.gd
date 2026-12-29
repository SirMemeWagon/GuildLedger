extends SceneTree
## Headless GDScript test verifying Task #4:
## - player.tscn spawns cleanly at player-shop from DataLoader town.json
## - Camera2D smoothing & map bounds clamping work
## - keyboard movement & click-to-move work
## - proximity signals & [E]/click interaction dispatch properly
## - venue_panel.tscn displays legal actions and respects locked venues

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
	var loader_script: Script = load("res://autoload/data_loader.gd")
	var loader: Node = loader_script.new()
	var load_res: Dictionary = loader.load_all()
	_assert(bool(load_res.get("ok", false)), "DataLoader loads all 5 JSON files")

	var player_scene: PackedScene = load("res://scenes/actors/player.tscn")
	var panel_scene: PackedScene = load("res://scenes/ui/venue_panel.tscn")
	_assert(player_scene != null, "player.tscn loads")
	_assert(panel_scene != null, "venue_panel.tscn loads")

	var root_node := Node2D.new()
	root.add_child(root_node)

	var player = player_scene.instantiate()
	var panel = panel_scene.instantiate()
	root_node.add_child(player)
	root_node.add_child(panel)

	# Ensure _ready() has run on instantiated scenes inside SceneTree.
	if player.has_method("_ready"):
		player._ready()
	if panel.has_method("_ready"):
		panel._ready()

	player.load_venues_from_loader(loader)
	var spawned: bool = player.spawn_at_venue("player-shop")
	_assert(spawned, "Player spawns at player-shop")

	var expected_pos := Vector2(0.46 * 1536.0, 0.54 * 1024.0)
	_assert(player.position.distance_to(expected_pos) < 0.5, "Spawn position matches town.json player-shop coords")

	# Verify Camera2D smoothing and clamped bounds.
	var cam: Camera2D = player.get_node("Camera2D")
	_assert(cam != null and cam.position_smoothing_enabled, "Camera2D has smooth follow enabled")
	_assert(cam.limit_left == 0 and cam.limit_top == 0 and cam.limit_right == 1536 and cam.limit_bottom == 1024, "Camera2D limits match 1536x1024 map bounds")

	# Verify map bounds clamping rejects escaping off-map.
	var clamped_lo: Vector2 = player.clamp_to_bounds(Vector2(-500.0, -500.0))
	var clamped_hi: Vector2 = player.clamp_to_bounds(Vector2(9999.0, 9999.0))
	_assert(clamped_lo.x >= player.bounds_padding and clamped_lo.y >= player.bounds_padding, "Clamp prevents exiting top-left map edge")
	_assert(clamped_hi.x <= 1536.0 - player.bounds_padding and clamped_hi.y <= 1024.0 - player.bounds_padding, "Clamp prevents exiting bottom-right map edge")

	# Track signals across player -> venue panel.
	var events := {
		"entered": [],
		"exited": [],
		"interacted": [],
		"actions": [],
	}
	player.venue_entered.connect(func(vid: String, _v: Dictionary): events["entered"].append(vid))
	player.venue_exited.connect(func(vid: String): events["exited"].append(vid))
	player.venue_interacted.connect(func(vid: String, vdata: Dictionary):
		events["interacted"].append(vid)
		panel.show_venue(vdata, bool(vdata.get("unlocked", true)), str(vdata.get("lock_reason", "")))
	)
	panel.action_selected.connect(func(vid: String, aid: String): events["actions"].append([vid, aid]))

	# Test keyboard movement moves east away from player-shop.
	var start_x: float = player.position.x
	player.step_movement(0.5, Vector2.RIGHT)
	_assert(player.position.x > start_x + 100.0, "Keyboard input moves player right")

	# Return via click-to-move directly on player-shop and assert arrival dispatches interaction.
	player.handle_world_click(expected_pos)
	for _i in range(20):
		player.step_movement(0.1)
	_assert(events["interacted"].has("player-shop"), "Click-to-move arrives at player-shop and emits venue_interacted")
	_assert(panel.is_panel_visible(), "VenuePanel opens when venue_interacted fires")

	var shop_buttons: Dictionary = panel.get_action_buttons()
	_assert(shop_buttons.has("COUNTER") and shop_buttons.has("WHOLESALE"), "VenuePanel displays COUNTER and WHOLESALE for player-shop")
	_assert(shop_buttons.has("COUNTER") and not shop_buttons["COUNTER"].disabled, "Open venue action button is enabled")

	var dispatched: bool = panel.trigger_action("COUNTER")
	_assert(dispatched and events["actions"].size() == 1 and events["actions"][0][1] == "COUNTER", "VenuePanel dispatches action_selected('player-shop', 'COUNTER')")

	# Test locked venue (vault-landing locked before Day 4 / Orin R1).
	var interacted_vault: bool = player.interact_with_venue("vault-landing")
	_assert(interacted_vault, "Player can inspect locked vault-landing venue")
	var vault_buttons: Dictionary = panel.get_action_buttons()
	_assert(vault_buttons.has("DELVE") and vault_buttons["DELVE"].disabled, "Locked vault-landing disables DELVE button")
	_assert(not panel.trigger_action("DELVE"), "Locked vault-landing blocks action_selected dispatch")

	# Clean up
	loader.free()
	root_node.free()
	quit(1 if _failures > 0 else 0)
