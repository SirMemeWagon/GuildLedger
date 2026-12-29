extends SceneTree
## Headless verification for playable VenuePanel vertical-slice actions:
## - DataLoader loads business-tracks.json & bodyguards.json
## - WHOLESALE matches src/shop/counter.mjs (Bram R1 min before track delta -> 3850c for tailoring herb-tonic)
## - COUNTER sells stock, updates gold, gross sales, HUD, and ledger
## - VenuePanel exposes avoid/fight/bodyguard modes + contract selector and sends them through main.gd
## - Early AUDIT on Day 1 is guarded and does not fail or mutate state
## - Day 14 Dusk AUDIT matches src/sim/audit.mjs (liquid gold, pawn before Bram grace, ledger settlement, Final Notice, resolve once)
## - Post-fail blocks COUNTER and advance_slot()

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


func _new_gs(loader: Node, seed_val: int = 4242) -> Node:
	var gs_script: Script = load("res://autoload/game_state.gd")
	var gs: Node = gs_script.new()
	gs.initialize(loader, seed_val)
	return gs


func _run_tests() -> void:
	var loader_script: Script = load("res://autoload/data_loader.gd")
	var loader: Node = loader_script.new()
	var load_res: Dictionary = loader.load_all()
	_assert(bool(load_res.get("ok", false)), "DataLoader loads all 7 JSON files cleanly")
	_assert(not loader.get_business_track("tailoring").is_empty(), "DataLoader indexes tailoring business track")
	_assert(not loader.get_bodyguard("copper-escort").is_empty(), "DataLoader indexes copper-escort bodyguard")

	var gs := _new_gs(loader, 4242)
	_assert(gs.is_ledger_reconciled(), "Starting ledger reconciled")
	_assert(gs.get_total_stock_units() >= 2, "Starter shelf stock available for COUNTER")

	# --- WHOLESALE ordering (match src/shop/counter.mjs) ---
	gs.set_business_track("smithing", false)
	_assert(gs.get_wholesale_price_cents("herb-tonic") == 4510, "Smithing herb-tonic wholesale is 4510c")

	gs.set_business_track("tailoring", false)
	_assert(gs.get_wholesale_price_cents("herb-tonic") == 4400, "Tailoring herb-tonic wholesale is 4400c")

	gs.add_trust("bram", 2) # Bram R1 -> min(0.82, 0.72) = 0.72, then tailoring -0.02 = 0.70 -> 3850c
	var bram_tailor_price: int = gs.get_wholesale_price_cents("herb-tonic")
	_assert(bram_tailor_price == 3850, "Bram R1 min before tailoring delta gives 3850c (got %d)" % bram_tailor_price)

	var gold_before_buy: int = gs.gold_cents
	var buy_res: Dictionary = gs.perform_venue_action("player-shop", "WHOLESALE", {"good_id": "herb-tonic", "qty": 1})
	_assert(bool(buy_res.get("ok", false)), "WHOLESALE action succeeds")
	_assert(gs.gold_cents == gold_before_buy - 3850, "WHOLESALE deducts exact 3850c")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after WHOLESALE")

	# --- COUNTER ---
	var gold_before_sell: int = gs.gold_cents
	var sell_res: Dictionary = gs.perform_venue_action("player-shop", "COUNTER", {"good_id": "herb-tonic", "price_stance": "standard"})
	_assert(bool(sell_res.get("ok", false)), "COUNTER action succeeds")
	_assert(gs.gold_cents > gold_before_sell, "COUNTER increases gold")
	_assert(int(gs.sold_categories.get("apothecary", 0)) == 1, "COUNTER records sold category")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after COUNTER")

	# --- Early AUDIT guard (Day 1) ---
	var early_audit: Dictionary = gs.perform_venue_action("guild-hall", "AUDIT")
	_assert(not bool(early_audit.get("ok", false)), "Early Day 1 AUDIT is blocked")
	_assert(str(early_audit.get("title", "")) == "Audit Not Due", "Early AUDIT returns Audit Not Due")
	_assert(not gs.game_over and not gs.audit_resolved_this_cycle, "Early AUDIT does not end game or resolve cycle")
	gs.free()

	# --- Real VenuePanel DELVE modes & contract through main.tscn ---
	var main_scene: PackedScene = load("res://scenes/main.tscn")
	var main_node = main_scene.instantiate()
	root.add_child(main_node)
	var hud = main_node.get_node_or_null("Hud")
	var panel = main_node.get_node_or_null("VenuePanel")
	var map_node = main_node.get_node_or_null("BramblewickMap")
	if map_node != null and map_node.has_method("_ready"):
		map_node._ready()
	if hud != null and hud.has_method("_ready"):
		hud._ready()
	if panel != null and panel.has_method("_ready"):
		panel._ready()
	if main_node.has_method("_ready"):
		main_node._ready()

	var root_gs := root.get_node_or_null("/root/GameState")
	var cellar_data: Dictionary = main_node.player.get_venue_data("cellar-gate")
	panel.show_venue(cellar_data, true, "")
	var mode_btns: Dictionary = panel.get_delve_mode_buttons()
	_assert(mode_btns.has("avoid") and mode_btns.has("fight") and mode_btns.has("bodyguard"), "VenuePanel exposes avoid/fight/bodyguard buttons")

	panel.set_delve_mode("avoid")
	_assert(panel.trigger_action("DELVE"), "VenuePanel triggers DELVE avoid")
	_assert(str(main_node.get_last_action_result().get("mode", "")) == "avoid", "main.gd forwards mode=avoid")

	panel.set_delve_mode("fight")
	_assert(panel.trigger_action("DELVE"), "VenuePanel triggers DELVE fight")
	_assert(str(main_node.get_last_action_result().get("mode", "")) == "fight", "main.gd forwards mode=fight")

	panel.set_delve_mode("bodyguard")
	panel.set_bodyguard_id("copper-escort")
	_assert(panel.trigger_action("DELVE"), "VenuePanel triggers DELVE bodyguard")
	var bg_result: Dictionary = main_node.get_last_action_result()
	_assert(str(bg_result.get("mode", "")) == "bodyguard", "main.gd forwards mode=bodyguard")
	_assert(str(bg_result.get("consumed_bodyguard_id", "")) == "copper-escort", "main.gd forwards copper-escort contract and consumes it")
	if root_gs != null:
		_assert(str(root_gs.hired_bodyguard_id) == "", "Single-use bodyguard contract cleared after delve")
		_assert(root_gs.is_ledger_reconciled(), "Root GameState ledger reconciled after panel delves")

	# Early AUDIT through real VenuePanel on main.tscn
	var hall_data: Dictionary = main_node.player.get_venue_data("guild-hall")
	panel.show_venue(hall_data, true, "")
	_assert(panel.trigger_action("AUDIT"), "VenuePanel triggers guild-hall AUDIT button")
	_assert(not bool(main_node.get_last_action_result().get("ok", false)), "main.tscn Day 1 guild-hall AUDIT is blocked")
	_assert(main_node.is_feedback_visible(), "ActionFeedbackPanel shows Audit Not Due message")

	# A paid contract locks the escort and the approach until consumed.
	if root_gs != null:
		root_gs.initialize(root.get_node_or_null("/root/DataLoader"), 7777)
		var hire_res: Dictionary = root_gs.hire_bodyguard("copper-escort")
		_assert(bool(hire_res.get("ok", false)), "Paid copper-escort contract active")
		panel.show_venue(cellar_data, true, "")
		_assert(panel.choice.disabled and str(panel.choice.get_item_metadata(panel.choice.selected)) == "copper-escort", "VenuePanel contract choice locked to copper-escort")
		var modes: Dictionary = panel.get_delve_mode_buttons()
		_assert(modes.bodyguard.button_pressed and modes.fight.disabled and modes.avoid.disabled, "Paid escort visibly locks the delve mode")
		_assert(panel.trigger_action("DELVE"), "DELVE executes with locked copper-escort")
		_assert(str(main_node.get_last_action_result().get("consumed_bodyguard_id", "")) == "copper-escort", "DELVE consumed paid copper-escort")

		# Signal-driven regression: select vault-veteran via item_selected, verify quoted price == debit, then press Action_DELVE
		root_gs.initialize(root.get_node_or_null("/root/DataLoader"), 7778)
		panel.show_venue(cellar_data, true, "")
		var vet_idx := -1
		for idx in range(panel.choice.item_count):
			if str(panel.choice.get_item_metadata(idx)) == "vault-veteran":
				vet_idx = idx
				break
		_assert(vet_idx >= 0, "vault-veteran present in unified contract choice")
		panel.choice.select(vet_idx)
		panel.choice.item_selected.emit(vet_idx)
		_assert(panel.confirm.text == "Hire for 240.00g", "Confirm quotes exact 240.00g for vault-veteran (got '%s')" % panel.confirm.text)
		_assert(panel.terms.text == str(panel.TERMS["vault-veteran"]), "Terms update to vault-veteran on item_selected")
		var gold_before_vet: int = root_gs.gold_cents
		panel.confirm.pressed.emit()
		_assert(root_gs.gold_cents == gold_before_vet - 24000, "Quoted 240.00g matches exact 24000c ledger debit")
		_assert(str(root_gs.hired_bodyguard_id) == "vault-veteran", "vault-veteran contract active after confirm.pressed")
		var delve_btn: Button = panel.get_action_buttons()["DELVE"]
		delve_btn.pressed.emit()
		_assert(str(main_node.get_last_action_result().get("consumed_bodyguard_id", "")) == "vault-veteran", "Action_DELVE.pressed consumes vault-veteran once")
		_assert(str(root_gs.hired_bodyguard_id) == "", "vault-veteran cleared after Action_DELVE.pressed")
		_assert(root_gs.is_ledger_reconciled(), "Ledger reconciled after signal-driven confirm + Action_DELVE.pressed")

		# Main-scene regression: 27 advances with sufficient gold -> PASS -> block contracts -> NextCycleButton -> Cycle 2 Day 1
		root_gs.initialize(root.get_node_or_null("/root/DataLoader"), 8888)
		root_gs.gold_cents = 450000
		root_gs.starting_gold_cents = 450000
		for _i in range(27):
			root_gs.advance_slot()
		_assert(bool(root_gs.audit_resolved_this_cycle) and not bool(root_gs.game_over), "27 HUD advances resolved Audit cleanly")
		_assert(str(root_gs.last_audit_result.get("grade", "")) == "CLEAN PASS", "Sufficient gold resolves CLEAN PASS")
		var gold_after_pass: int = root_gs.gold_cents
		var blocked_track: Dictionary = root_gs.set_business_track("smithing", true)
		_assert(not bool(blocked_track.get("ok", false)) and root_gs.gold_cents == gold_after_pass, "set_business_track blocked after pass without charging 12000c")
		var blocked_bg: Dictionary = root_gs.hire_bodyguard("copper-escort")
		_assert(not bool(blocked_bg.get("ok", false)) and root_gs.gold_cents == gold_after_pass, "hire_bodyguard blocked after pass")
		panel.show_venue(main_node.player.get_venue_data("player-shop"), true, "")
		_assert(not panel.contract.visible, "VenuePanel contract hidden after Audit resolution")
		var next_btn: Button = main_node.get_next_cycle_button()
		_assert(next_btn != null and next_btn.visible, "NextCycleButton visible after CLEAN PASS")
		next_btn.pressed.emit()
		_assert(root_gs.cycle == 2 and root_gs.day == 1 and root_gs.slot == "Daylight", "NextCycleButton transitions to Cycle 2 Day 1 Daylight")
		_assert(not next_btn.visible, "NextCycleButton hides after entering Cycle 2")
		_assert(str(hud.get_display_values().get("day", "")) == "Day 1 / 14", "HUD resets to Day 1 / 14 for Cycle 2")
		_assert(root_gs.is_ledger_reconciled(), "Root GameState ledger reconciled through Cycle 2 transition")
	main_node.free()

	# --- AUDIT settlement parity (src/sim/audit.mjs) ---
	# 1) Gross sales at 50% do NOT fund pawn
	var a1 := _new_gs(loader, 100)
	a1.day = 14
	a1.slot_index = 1
	a1.slot = "Dusk"
	a1.audit_pending = true
	a1.gross_sales_cents = 200000 # 50% gross sales, but liquid gold is only 300g
	a1.inventory = {"herb-tonic": 1}
	var r1: Dictionary = a1.evaluate_audit()
	_assert(str(r1.get("grade", "")) == "FAIL" and a1.game_over, "Gross sales at 50% do NOT fund pawn without liquid+stock")
	_assert(a1.is_ledger_reconciled(), "Ledger reconciled after FAIL")
	var gold_after_fail: int = a1.gold_cents
	var post_fail_counter: Dictionary = a1.perform_venue_action("player-shop", "COUNTER")
	_assert(not bool(post_fail_counter.get("ok", false)) and a1.gold_cents == gold_after_fail, "COUNTER blocked after game_over")
	a1.advance_slot()
	_assert(a1.day == 14 and a1.slot == "Dusk", "advance_slot blocked on Day 14 Dusk after game_over")
	var second_audit: Dictionary = a1.evaluate_audit()
	_assert(not bool(second_audit.get("ok", false)), "AUDIT cannot be resolved twice")
	a1.free()

	# 2) PROBATION (PAWN) checked BEFORE Bram R2 grace & settles via ledger
	var a2 := _new_gs(loader, 101)
	a2.day = 14
	a2.slot_index = 1
	a2.slot = "Dusk"
	a2.audit_pending = true
	a2.add_trust("bram", 5) # R2 -> due = 400000 - 16000 = 384000
	var due2: int = a2.get_due_audit_cents()
	a2.gold_cents = due2 - 5000 # short 50g
	a2.starting_gold_cents = a2.gold_cents
	a2.inventory = {"copper-reliquary": 1} # base 120g -> pawn 60g >= 50g shortfall
	var r2: Dictionary = a2.evaluate_audit()
	_assert(str(r2.get("grade", "")) == "PROBATION (PAWN)", "PROBATION (PAWN) takes precedence over Bram R2 grace")
	_assert(int(r2.get("pawned_total_cents", 0)) == 6000, "Pawned 1x copper-reliquary for 6000c")
	_assert(a2.gold_cents == 12000, "Remaining gold = (due-5000)+6000-due+11000 = 12000c (got %d)" % a2.gold_cents)
	_assert(a2.final_notice and absf(a2.surcharge_mult - 1.05) < 0.001, "PROBATION (PAWN) sets Final Notice and 1.05x surcharge")
	_assert(a2.is_ledger_reconciled(), "Ledger reconciled after PROBATION (PAWN)")
	# Verify Final Notice blocks probation on next cycle shortfall
	var start_c2: Dictionary = a2.start_next_cycle()
	_assert(bool(start_c2.get("ok", false)) and a2.cycle == 2 and a2.day == 1, "start_next_cycle transitions cleanly to Cycle 2 Day 1")
	a2.day = 14
	a2.slot_index = 1
	a2.slot = "Dusk"
	a2.audit_pending = true
	a2.inventory = {"copper-reliquary": 20} # plenty of pawn stock, but Final Notice forbids probation
	var r2_c2: Dictionary = a2.evaluate_audit()
	_assert(str(r2_c2.get("grade", "")) == "FAIL" and a2.game_over, "Final Notice forbids probation and forces FAIL")
	a2.free()

	# 3) PROBATION (GRACE) when pawn stock insufficient and liquid >= 85%
	var a3 := _new_gs(loader, 102)
	a3.day = 14
	a3.slot_index = 1
	a3.slot = "Dusk"
	a3.audit_pending = true
	a3.add_trust("bram", 5) # R2 -> due = 384000
	var due3: int = a3.get_due_audit_cents()
	a3.gold_cents = int(ceil(float(due3) * 0.90))
	a3.starting_gold_cents = a3.gold_cents
	a3.inventory = {}
	var r3: Dictionary = a3.evaluate_audit()
	_assert(str(r3.get("grade", "")) == "PROBATION (GRACE)", "PROBATION (GRACE) triggers with Bram R2 and >=85% liquid")
	_assert(a3.gold_cents == 0 and a3.bram_grace_used and a3.final_notice, "PROBATION (GRACE) drains liquid gold, consumes Bram token, sets Final Notice")
	_assert(a3.carried_debt_cents == int(ceil(float(due3 - a3.starting_gold_cents) * 1.20)), "Carried debt is 1.20x shortfall")
	_assert(a3.is_ledger_reconciled(), "Ledger reconciled after PROBATION (GRACE)")
	a3.free()

	# 4) CLEAN PASS & HONORARY PASS
	var a4 := _new_gs(loader, 103)
	a4.day = 14
	a4.slot_index = 1
	a4.slot = "Dusk"
	a4.audit_pending = true
	a4.gold_cents = 400000
	a4.starting_gold_cents = 400000
	var r4: Dictionary = a4.evaluate_audit()
	_assert(str(r4.get("grade", "")) == "CLEAN PASS" and a4.gold_cents == 0 and a4.is_ledger_reconciled(), "CLEAN PASS pays exact due and reconciles")
	a4.free()

	var a5 := _new_gs(loader, 104)
	a5.day = 14
	a5.slot_index = 1
	a5.slot = "Dusk"
	a5.audit_pending = true
	a5.gold_cents = 500000
	a5.starting_gold_cents = 500000
	var r5: Dictionary = a5.evaluate_audit()
	_assert(str(r5.get("grade", "")) == "HONORARY PASS" and a5.prestige == 1 and a5.gold_cents == 100000 and a5.is_ledger_reconciled(), "HONORARY PASS grants prestige, pays due, and reconciles")
	a5.free()

	loader.free()
	quit(1 if _failures > 0 else 0)
