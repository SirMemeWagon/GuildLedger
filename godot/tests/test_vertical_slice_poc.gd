extends SceneTree
## End-to-end headless POC test for Guild Ledger vertical slice (Task: 915ad0cb).
## Loads res://scenes/main.tscn directly and verifies bound HUD labels & live signals:
## - No manual hud.apply_snapshot() calls and no fallbacks to GameState on label checks
## - Bounded advance loops so stalled progression fails instead of hanging
## - Player spawns cleanly at player-shop synced to BramblewickMap
## - 25 NPC placements active in GameState across Daylight -> Dusk schedule moves
## - Day 1 Daylight -> Dusk -> Day 2 Daylight fires day_advanced and updates bound HUD labels
## - WHOLESALE buy and COUNTER sale update bound HUD gold label & keep ledger reconciled
## - vault-landing locked on Day 2 and unlocked on Day 4
## - Orin BOND gain advances trust/rank
## - Day 14 Dusk triggers Audit due/FAIL for this low-sales run, sets game_over, clears audit_pending

const MAX_ADVANCES := 36

var _failures: int = 0
var _started: bool = false


func _assert(cond: bool, label: String) -> void:
	if cond:
		print("PASS - " + label)
	else:
		printerr("FAIL - " + label)
		_failures += 1


func _format_gold(cents: int) -> String:
	return "%.2fg" % (float(cents) / 100.0)


func _process(_delta: float) -> bool:
	if _started:
		return false
	_started = true
	_run_tests()
	return true


func _run_tests() -> void:
	var loader_script: Script = load("res://autoload/data_loader.gd")
	var gs_script: Script = load("res://autoload/game_state.gd")
	var main_scene: PackedScene = load("res://scenes/main.tscn")

	_assert(main_scene != null, "main.tscn loads cleanly")

	var loader: Node = get_root().get_node_or_null("DataLoader")
	var owns_loader := false
	if loader == null:
		loader = loader_script.new()
		loader.name = "DataLoader"
		loader.load_all()
		get_root().add_child(loader)
		owns_loader = true

	var gs: Node = get_root().get_node_or_null("GameState")
	var owns_gs := false
	if gs == null:
		gs = gs_script.new()
		gs.name = "GameState"
		gs.initialize(loader, 2026)
		get_root().add_child(gs)
		owns_gs = true
	elif not bool(gs.get("initialized")):
		gs.initialize(loader, 2026)

	var events := {"days": [], "slots": [], "audits": []}
	gs.day_advanced.connect(func(c: int, d: int): events["days"].append([c, d]))
	gs.slot_advanced.connect(func(c: int, d: int, s: String): events["slots"].append([c, d, s]))
	gs.audit_due.connect(func(c: int, due: int): events["audits"].append([c, due]))

	var main_inst: Node = main_scene.instantiate()
	get_root().add_child(main_inst)
	if main_inst.has_method("wire_world"):
		main_inst.wire_world()

	var map_node: Node = main_inst.get_node_or_null("BramblewickMap")
	var player: Node = main_inst.get_node_or_null("Player")
	var panel: Node = main_inst.get_node_or_null("VenuePanel")
	var hud: Node = main_inst.get_node_or_null("Hud")

	_assert(map_node != null and player != null and panel != null and hud != null, "main.tscn mounts BramblewickMap, Player, VenuePanel, and Hud")

	# 1. Spawn at player-shop synced to BramblewickMap
	var shop_pos: Vector2 = map_node.get_venue_position("player-shop")
	_assert(player.position.distance_to(shop_pos) < 1.0, "Player spawns at exact BramblewickMap player-shop position")

	# 2. All 25 NPCs scheduled
	var placements_daylight: Array = gs.get_all_npc_placements()
	_assert(placements_daylight.size() == 25, "GameState schedules all 25 residents (got %d)" % placements_daylight.size())
	_assert(not gs.get_npc_placement("orin").is_empty(), "Orin placement present at Daylight")

	# 3. Bound HUD initial Day 1 / Daylight check (no manual apply_snapshot)
	var hud_d1: Dictionary = hud.get_display_values()
	_assert(str(hud_d1.get("day", "")) == "Day 1 / 14", "Bound HUD shows Day 1 / 14 initially (got '%s')" % str(hud_d1.get("day", "")))
	_assert(str(hud_d1.get("slot", "")) == "Daylight", "Bound HUD shows Daylight initially (got '%s')" % str(hud_d1.get("slot", "")))

	# Day 1 Daylight -> Dusk
	gs.advance_slot()
	var hud_dusk: Dictionary = hud.get_display_values()
	_assert(str(hud_dusk.get("day", "")) == "Day 1 / 14", "Bound HUD stays on Day 1 / 14 at Dusk (got '%s')" % str(hud_dusk.get("day", "")))
	_assert(str(hud_dusk.get("slot", "")) == "Dusk", "Bound HUD updates to Dusk via signal (got '%s')" % str(hud_dusk.get("slot", "")))
	_assert(str(gs.get_npc_placement("orin").get("locationId", "")) != "", "Orin has a valid Dusk location")

	# Day 1 Dusk -> Day 2 Daylight (fires day_advanced)
	gs.advance_slot()
	var hud_d2: Dictionary = hud.get_display_values()
	_assert(events["days"].size() == 1 and events["days"][0][1] == 2, "day_advanced fired for Day 2")
	_assert(str(hud_d2.get("day", "")) == "Day 2 / 14", "Bound HUD updates to Day 2 / 14 via signal (got '%s')" % str(hud_d2.get("day", "")))
	_assert(str(hud_d2.get("slot", "")) == "Daylight", "Bound HUD resets to Daylight on Day 2 (got '%s')" % str(hud_d2.get("slot", "")))

	# 4. WHOLESALE buy updates bound HUD gold label & keeps ledger reconciled
	var gold_before_buy: int = int(gs.gold_cents)
	var stock_before_buy: int = int(gs.get_stock_qty("herb-tonic"))
	var buy_res: Dictionary = gs.perform_venue_action("market-awnings", "WHOLESALE", {"good_id": "herb-tonic", "qty": 1})
	_assert(bool(buy_res.get("ok", false)), "WHOLESALE buy succeeds")
	_assert(int(gs.gold_cents) < gold_before_buy, "WHOLESALE buy deducts gold")
	_assert(int(gs.get_stock_qty("herb-tonic")) == stock_before_buy + 1, "WHOLESALE buy increments herb-tonic stock")
	var expected_buy_gold := "Gold: %s" % _format_gold(int(gs.gold_cents))
	_assert(str(hud.get_display_values().get("gold", "")) == expected_buy_gold, "Bound HUD gold matches after WHOLESALE (got '%s', want '%s')" % [str(hud.get_display_values().get("gold", "")), expected_buy_gold])
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after WHOLESALE buy")

	# 5. COUNTER sale updates bound HUD gold label & keeps ledger reconciled
	var gold_before_sell: int = int(gs.gold_cents)
	var sell_res: Dictionary = gs.perform_venue_action("player-shop", "COUNTER", {"good_id": "herb-tonic", "price_stance": "standard"})
	_assert(bool(sell_res.get("ok", false)), "COUNTER sale succeeds")
	_assert(int(gs.gold_cents) > gold_before_sell, "COUNTER sale adds gold")
	_assert(int(gs.gross_sales_cents) > 0, "COUNTER sale records gross sales")
	var expected_sell_gold := "Gold: %s" % _format_gold(int(gs.gold_cents))
	_assert(str(hud.get_display_values().get("gold", "")) == expected_sell_gold, "Bound HUD gold matches after COUNTER sale (got '%s', want '%s')" % [str(hud.get_display_values().get("gold", "")), expected_sell_gold])
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after COUNTER sale")

	# 6. vault-landing locked on Day 2 (Orin R0), unlocked on Day 4 (bounded loop)
	var vault_marker_d2: Node = map_node.get_venue_node("vault-landing")
	_assert(vault_marker_d2 != null and bool(vault_marker_d2.is_locked), "vault-landing is locked on Day 2 with Orin R0")

	var steps_to_d4 := 0
	while int(gs.day) < 4 and steps_to_d4 < MAX_ADVANCES:
		gs.advance_slot()
		steps_to_d4 += 1
	_assert(int(gs.day) == 4 and steps_to_d4 < MAX_ADVANCES, "Bounded advance loop reached Day 4 (%d steps)" % steps_to_d4)
	var vault_marker_d4: Node = map_node.get_venue_node("vault-landing")
	_assert(vault_marker_d4 != null and not bool(vault_marker_d4.is_locked), "vault-landing unlocks automatically on Day 4")

	# 7. Confidant BOND gain raises Orin trust/rank
	var trust_before: int = int(gs.trust.get("orin", 0))
	var bond_res: Dictionary = gs.perform_venue_action("quartermaster-bench", "BOND", {"character_id": "orin"})
	_assert(bool(bond_res.get("ok", false)), "BOND visit with Orin succeeds")
	_assert(int(gs.trust.get("orin", 0)) > trust_before, "BOND visit advances Orin trust")

	# 8. Advance to Day 14 Dusk (bounded loop) and verify Audit due + FAIL resolution
	var steps_to_audit := 0
	while not (int(gs.day) == 14 and str(gs.slot) == "Dusk") and steps_to_audit < MAX_ADVANCES:
		gs.advance_slot()
		steps_to_audit += 1
	_assert(int(gs.day) == 14 and str(gs.slot) == "Dusk" and steps_to_audit < MAX_ADVANCES, "Bounded advance loop reached Day 14 Dusk (%d steps)" % steps_to_audit)
	_assert(events["audits"].size() == 1, "audit_due signal fired once on Day 14 Dusk (got %d)" % events["audits"].size())

	# main.gd auto-resolves on audit_due; if still pending, resolve explicitly.
	var audit_res: Dictionary = main_inst.get_last_action_result() if bool(gs.audit_resolved_this_cycle) else gs.evaluate_audit()
	_assert(bool(gs.audit_resolved_this_cycle), "Day 14 Audit marked resolved")
	_assert(not bool(gs.audit_pending), "audit_pending cleared after Audit resolution")
	_assert(str(audit_res.get("grade", "")) == "FAIL", "Low-sales run receives FAIL grade (got '%s')" % str(audit_res.get("grade", "")))
	_assert(bool(gs.game_over), "game_over set after FAIL Audit")
	_assert(gs.is_ledger_reconciled(), "Ledger remains reconciled at Day 14 Audit")

	main_inst.free()
	if owns_gs:
		gs.free()
	if owns_loader:
		loader.free()

	if _failures > 0:
		printerr("POC TEST FAILED with %d failure(s)." % _failures)
		quit(1)
	else:
		print("POC TEST ALL CHECKS PASSED.")
		quit(0)
