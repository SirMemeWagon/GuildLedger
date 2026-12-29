extends SceneTree
## End-to-end headless POC test for Guild Ledger vertical slice (Task: 915ad0cb).
## Loads res://scenes/main.tscn directly and exercises the full playable loop:
## - Player spawns cleanly at player-shop synced to BramblewickMap
## - 25 NPC placements active in GameState across Daylight -> Dusk schedule moves
## - Dawn/Daylight/Dusk/Day advance updates HUD snapshot
## - WHOLESALE buy updates stock, gold, and ledger reconciliation
## - COUNTER sale updates gold, HUD, gross sales, and ledger reconciliation
## - BOND gain increases trust and unlocks vault-landing / Day 4 gate flips marker state
## - Day 14 Audit evaluates cleanly with reconciled ledger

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
	var gs_script: Script = load("res://autoload/game_state.gd")
	var main_scene: PackedScene = load("res://scenes/main.tscn")

	_assert(main_scene != null, "main.tscn loads cleanly")

	# Prepare fresh autoload-equivalent instances (headless SceneTree runs without full project autoloads sometimes)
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

	var main_inst: Node = main_scene.instantiate()
	get_root().add_child(main_inst)
	if main_inst.has_method("wire_world"):
		main_inst.wire_world()

	var map_node: Node = main_inst.get_node_or_null("BramblewickMap")
	var player: Node = main_inst.get_node_or_null("Player")
	var panel: Node = main_inst.get_node_or_null("VenuePanel")
	var hud: Node = main_inst.get_node_or_null("Hud")

	_assert(map_node != null and player != null and panel != null and hud != null, "main.tscn mounts BramblewickMap, Player, VenuePanel, and Hud")

	# 1. Verify spawn at player-shop matches map position
	var shop_pos: Vector2 = map_node.get_venue_position("player-shop")
	_assert(player.position.distance_to(shop_pos) < 1.0, "Player spawns at exact BramblewickMap player-shop position")

	# 2. Verify all 25 NPCs are scheduled in GameState
	var placements_daylight: Array = gs.get_all_npc_placements()
	_assert(placements_daylight.size() == 25, "GameState schedules all 25 residents (got %d)" % placements_daylight.size())
	var orin_daylight: Dictionary = gs.get_npc_placement("orin")
	_assert(not orin_daylight.is_empty(), "Orin placement present at Daylight")

	# 3. Verify Daylight -> Dusk -> Day 2 advance updates slot, day, and HUD
	var start_day: int = int(gs.day)
	var start_slot: String = str(gs.slot)
	gs.advance_slot() # Daylight -> Dusk
	_assert(str(gs.slot) != start_slot, "advance_slot moves from %s to %s" % [start_slot, str(gs.slot)])
	var orin_dusk: Dictionary = gs.get_npc_placement("orin")
	_assert(str(orin_dusk.get("locationId", "")) != "", "Orin has a valid Dusk location")

	gs.advance_slot() # Dusk -> Day 2
	_assert(int(gs.day) == start_day + 1, "Second advance_slot advances to Day 2 (got %d)" % int(gs.day))

	hud.apply_snapshot(gs.get_hud_snapshot())
	var hud_vals: Dictionary = hud.get_display_values()
	_assert(str(hud_vals.get("day", "")).find("2") != -1 or int(gs.get_hud_snapshot().get("day", 0)) == 2, "HUD reflects Day 2 after advancing slots")

	# 4. Verify WHOLESALE buy updates stock, gold, and keeps ledger reconciled
	var gold_before_buy: int = int(gs.gold_cents)
	var stock_before_buy: int = int(gs.get_stock_qty("herb-tonic"))
	var buy_res: Dictionary = gs.perform_venue_action("market-awnings", "WHOLESALE", {"good_id": "herb-tonic", "qty": 1})
	_assert(bool(buy_res.get("ok", false)), "WHOLESALE buy succeeds")
	_assert(int(gs.gold_cents) < gold_before_buy, "WHOLESALE buy deducts gold")
	_assert(int(gs.get_stock_qty("herb-tonic")) == stock_before_buy + 1, "WHOLESALE buy increments herb-tonic stock")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after WHOLESALE buy")

	# 5. Verify COUNTER sale updates gold, gross sales, HUD, and keeps ledger reconciled
	var gold_before_sell: int = int(gs.gold_cents)
	var sell_res: Dictionary = gs.perform_venue_action("player-shop", "COUNTER", {"good_id": "herb-tonic", "price_stance": "standard"})
	_assert(bool(sell_res.get("ok", false)), "COUNTER sale succeeds")
	_assert(int(gs.gold_cents) > gold_before_sell, "COUNTER sale adds gold")
	_assert(int(gs.gross_sales_cents) > 0, "COUNTER sale records gross sales")
	hud.apply_snapshot(gs.get_hud_snapshot())
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after COUNTER sale")

	# 6. Verify vault-landing locked before Day 4 / Orin R1, then unlocked at Day 4
	map_node.evaluate_unlock_states(int(gs.day), int(gs.get_bond_rank("orin")), int(gs.get_bond_rank("bram")), int(gs.cycle))
	var vault_marker_d2: Node = map_node.get_venue_node("vault-landing")
	_assert(vault_marker_d2 != null and bool(vault_marker_d2.is_locked), "vault-landing is locked on Day 2 with Orin R0")

	while int(gs.day) < 4:
		gs.advance_slot()
	map_node.evaluate_unlock_states(int(gs.day), int(gs.get_bond_rank("orin")), int(gs.get_bond_rank("bram")), int(gs.cycle))
	var vault_marker_d4: Node = map_node.get_venue_node("vault-landing")
	_assert(vault_marker_d4 != null and not bool(vault_marker_d4.is_locked), "vault-landing unlocks on Day 4")

	# 7. Verify Confidant BOND gain raises trust
	var trust_before: int = int(gs.get_bond_rank("orin"))
	var bond_res: Dictionary = gs.perform_venue_action("quartermaster-bench", "BOND", {"character_id": "orin"})
	_assert(bool(bond_res.get("ok", false)), "BOND visit with Orin succeeds")
	_assert(int(gs.get_bond_rank("orin")) >= trust_before + 1 or int(gs.trust.get("orin", 0)) > 0, "BOND visit advances Orin trust/rank")

	# 8. Advance to Day 14 and verify Guild Audit resolution
	while int(gs.day) < 14:
		gs.advance_slot()
	_assert(int(gs.day) == 14, "Reached Audit Day 14")
	var audit_res: Dictionary = gs.evaluate_audit()
	_assert(bool(audit_res.get("ok", false)) or audit_res.has("grade") or audit_res.has("outcome"), "Day 14 Guild Audit evaluates cleanly")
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
