extends SceneTree
## Run with --headless --path godot --script res://tests/test_main_actors.gd
## Only main.tscn creates actors, binds the HUD and refreshes venue locks.

var failures := 0
var dawns := []


func _initialize() -> void:
	call_deferred("_run")
	# A runtime error can abort _run before it reaches quit().
	create_timer(5.0).timeout.connect(func(): quit(1))


func check(ok: bool, label: String) -> void:
	if not ok:
		failures += 1
		printerr("FAIL - ", label)


func check_world(main: Node, gs: Node) -> void:
	var layer := main.get_node("BramblewickMap/ActorsLayer")
	var placements: Array = gs.get_all_npc_placements()
	check(placements.size() == 25, "25 scheduled residents")
	check(not gs.active_visitors.is_empty(), "daily visitors")
	check(layer.get_child_count() == 25 + gs.active_visitors.size(), "no missing or stale actors")
	for p in placements:
		var npc := layer.get_node_or_null(p.npcId)
		check(npc != null and npc.npc_id == p.npcId and npc.location_id == p.locationId
			and npc.pending_scene_id == p.pendingSceneId and npc.is_visible_in_tree()
			and npc.position.distance_to(main.bramblewick_map.get_venue_position(p.locationId)) < 160,
			"scheduled actor " + p.npcId)
	for v in gs.active_visitors:
		var visitor := layer.get_node_or_null(v.id)
		check(visitor != null and visitor.visitor_id == v.id and visitor.budget_cents == v.budgetCents
			and visitor.is_visible_in_tree(), "visitor " + v.id)
	var display: Dictionary = main.hud.get_display_values()
	check(display.day == "Day %d / 14" % gs.day and display.slot == gs.slot, "live clock")
	check(display.gold == "Gold: " + gs.format_gold_cents(gs.gold_cents), "live gold")
	check(display.visitors == "Visitors: %d" % gs.active_visitors.size(), "live visitors")
	check(display.audit == "Audit: " + gs.format_whole_gold(gs.audit_gross_target_cents), "audit target")


func _run() -> void:
	var main: Node = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	var gs := root.get_node("GameState")
	gs.day_advanced.connect(func(_cycle, day): dawns.append(day))
	var button: Button = main.hud.advance_button
	var vault: Node = main.bramblewick_map.get_venue_node("vault-landing")
	var house: Node = main.bramblewick_map.get_venue_node("ashcroft-house")
	check(gs.day == 1 and gs.slot == "Daylight" and vault.is_locked and house.is_locked, "opening")
	check(main.hud.get_display_values().audit == "Audit: 4,000g", "starting target")
	check_world(main, gs)
	gs.add_trust("orin", 2)
	check(not vault.is_locked and house.is_locked, "Orin R1 opens vault early")
	gs.initialize(root.get_node("DataLoader"), 2026)
	check(vault.is_locked, "new game restores the vault gate")
	check_world(main, gs)
	var orin := main.get_node("BramblewickMap/ActorsLayer/orin")
	var start: Vector2 = orin.position
	button.pressed.emit()
	check(gs.day == 1 and gs.slot == "Dusk" and orin.position != start, "Orin moves at dusk")
	check_world(main, gs)
	button.pressed.emit()
	check(dawns == [2] and gs.slot == "Daylight" and orin.position == start, "dawn refresh")
	check_world(main, gs)
	var gold: int = gs.gold_cents
	gs.perform_venue_action("market-awnings", "WHOLESALE", {"good_id": "herb-tonic", "qty": 1})
	check(gs.gold_cents < gold, "purchase")
	check_world(main, gs)
	gold = gs.gold_cents
	gs.perform_venue_action("player-shop", "COUNTER", {"good_id": "herb-tonic", "price_stance": "standard"})
	check(gs.gold_cents > gold, "sale")
	check_world(main, gs)
	gs.add_trust("bram", 5)
	check(not house.is_locked and vault.is_locked, "Bram R2 opens Ashcroft only")
	check_world(main, gs)
	for i in range(25):
		check(not button.disabled, "clock available before audit")
		button.pressed.emit()
		check(vault.is_locked == (gs.day < 4), "vault day gate")
		check_world(main, gs)
	check(gs.day == 14 and gs.slot == "Dusk" and dawns.size() == 13, "14-day cycle")
	check(main.last_action_result.get("action") == "AUDIT" and button.disabled, "audit ends cycle")
	main.free()
	print("Main scene actor and HUD failures: ", failures)
	quit(1 if failures else 0)
