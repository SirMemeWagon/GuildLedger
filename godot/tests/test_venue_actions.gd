extends SceneTree
## Headless verification for playable VenuePanel vertical-slice actions:
## - DataLoader loads business-tracks.json & bodyguards.json
## - WHOLESALE applies business track + Bram R1 discount with exact reconciliation
## - COUNTER sells stock, updates gold, gross sales, HUD, and ledger
## - DELVE supports avoid, fight, and single-use bodyguard contracts
## - BOND raises trust and unlocks vault-landing (Orin R1) & ashcroft-house (Bram R2)
## - NOTICE_BOARD, RUMOR, CONSIGNMENT return valid payloads
## - AUDIT evaluates FAIL, PROBATION_PAWN, PROBATION_GRACE, PASS, and HONORARY
## - main.gd wires VenuePanel.action_selected -> GameState -> ActionFeedbackPanel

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

	var loader: Node = loader_script.new()
	var load_res: Dictionary = loader.load_all()
	_assert(bool(load_res.get("ok", false)), "DataLoader loads all 7 JSON files cleanly")
	_assert(not loader.get_business_track("tailoring").is_empty(), "DataLoader indexes tailoring business track")
	_assert(not loader.get_bodyguard("copper-escort").is_empty(), "DataLoader indexes copper-escort bodyguard")

	var gs: Node = gs_script.new()
	gs.initialize(loader, 4242)
	_assert(gs.is_ledger_reconciled(), "Starting ledger reconciled")
	_assert(gs.get_total_stock_units() >= 2, "Starter shelf stock available for COUNTER")

	# --- WHOLESALE with business track + Bram R1 discount ---
	var smith_res: Dictionary = gs.set_business_track("smithing", false)
	_assert(bool(smith_res.get("ok", false)), "Switched track to smithing")
	var base_price: int = gs.get_wholesale_price_cents("herb-tonic") # 5500 * 0.82 = 4510
	_assert(base_price == 4510, "Smithing track herb-tonic wholesale is 45.10g (got %d)" % base_price)

	gs.set_business_track("tailoring", false)
	var tailor_price: int = gs.get_wholesale_price_cents("herb-tonic") # 5500 * 0.80 = 4400
	_assert(tailor_price == 4400, "Tailoring track lowers herb-tonic wholesale to 44.00g (got %d)" % tailor_price)

	gs.add_trust("bram", 2) # Bram R1 -> 0.72 cap
	var bram_price: int = gs.get_wholesale_price_cents("herb-tonic") # 5500 * 0.72 = 3960
	_assert(bram_price == 3960, "Bram R1 caps herb-tonic wholesale at 39.60g (got %d)" % bram_price)

	var gold_before_buy: int = gs.gold_cents
	var buy_res: Dictionary = gs.perform_venue_action("market-awnings", "WHOLESALE", {"good_id": "herb-tonic", "qty": 1})
	_assert(bool(buy_res.get("ok", false)), "WHOLESALE action succeeds")
	_assert(gs.gold_cents == gold_before_buy - 3960, "WHOLESALE deducts discounted exact cents")
	_assert(gs.get_stock_qty("herb-tonic") == 2, "WHOLESALE increments stock quantity")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after WHOLESALE")

	# --- COUNTER ---
	var gold_before_sell: int = gs.gold_cents
	var sell_res: Dictionary = gs.perform_venue_action("player-shop", "COUNTER", {"good_id": "herb-tonic", "price_stance": "standard"})
	_assert(bool(sell_res.get("ok", false)), "COUNTER action succeeds")
	_assert(gs.gold_cents > gold_before_sell, "COUNTER increases gold")
	_assert(gs.gross_sales_cents == int(sell_res.get("sale_cents", 0)), "COUNTER tracks gross sales")
	_assert(int(gs.sold_categories.get("apothecary", 0)) == 1, "COUNTER records sold category for proof-of-trade")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after COUNTER")

	# --- DELVE (avoid, fight, bodyguard) ---
	var avoid_res: Dictionary = gs.perform_venue_action("cellar-gate", "DELVE", {"mode": "avoid"})
	_assert(bool(avoid_res.get("ok", false)), "DELVE (avoid) succeeds")
	var fight_res: Dictionary = gs.perform_venue_action("cellar-gate", "DELVE", {"mode": "fight"})
	_assert(bool(fight_res.get("ok", false)), "DELVE (fight) succeeds")
	var bg_res: Dictionary = gs.perform_venue_action("cellar-gate", "DELVE", {"mode": "bodyguard", "bodyguard_id": "copper-escort"})
	_assert(bool(bg_res.get("ok", false)), "DELVE (bodyguard) succeeds")
	_assert(str(bg_res.get("consumed_bodyguard_id", "")) == "copper-escort", "Bodyguard contract recorded as consumed")
	_assert(str(gs.hired_bodyguard_id) == "", "Single-use bodyguard contract cleared after delve")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after all DELVE modes")

	# --- BOND & unlock gates ---
	var bond_orin: Dictionary = gs.perform_venue_action("quartermaster-bench", "BOND", {"character_id": "orin"})
	_assert(bool(bond_orin.get("ok", false)) and gs.is_location_unlocked("vault-landing"), "BOND with Orin unlocks vault-landing")
	var bond_bram_1: Dictionary = gs.perform_venue_action("high-ward-parlor", "BOND", {"character_id": "bram"})
	var bond_bram_2: Dictionary = gs.perform_venue_action("high-ward-parlor", "BOND", {"character_id": "bram"})
	_assert(bool(bond_bram_1.get("ok", false)) and bool(bond_bram_2.get("ok", false)), "BOND visits with Bram succeed")
	_assert(gs.is_location_unlocked("ashcroft-house"), "Bram R2 unlocks ashcroft-house")

	# --- NOTICE_BOARD, RUMOR, CONSIGNMENT ---
	var nb_res: Dictionary = gs.perform_venue_action("guild-hall", "NOTICE_BOARD")
	_assert(bool(nb_res.get("ok", false)), "NOTICE_BOARD returns trend summary")
	var rumor_res: Dictionary = gs.perform_venue_action("coffee-stall", "RUMOR")
	_assert(bool(rumor_res.get("ok", false)), "RUMOR returns contextual hint")
	var gold_before_cons: int = gs.gold_cents
	var cons_res: Dictionary = gs.perform_venue_action("wagon-yard", "CONSIGNMENT")
	_assert(bool(cons_res.get("ok", false)) and gs.gold_cents == gold_before_cons + 2500, "CONSIGNMENT awards 25.00g commission")
	_assert(gs.is_ledger_reconciled(), "Ledger reconciled after CONSIGNMENT")

	# --- AUDIT outcomes ---
	gs.gross_sales_cents = 50000
	var audit_fail: Dictionary = gs.evaluate_audit()
	_assert(str(audit_fail.get("grade", "")) == "FAIL" and gs.game_over, "AUDIT evaluates FAIL below 50% target")

	var due_cents: int = gs.get_due_audit_cents()
	gs.gross_sales_cents = int(round(float(due_cents) * 0.65))
	var audit_pawn: Dictionary = gs.evaluate_audit()
	_assert(str(audit_pawn.get("grade", "")) == "PROBATION_PAWN" and gs.probation_active, "AUDIT evaluates PROBATION_PAWN")

	gs.gross_sales_cents = int(round(float(due_cents) * 0.90))
	var audit_grace: Dictionary = gs.evaluate_audit()
	_assert(str(audit_grace.get("grade", "")) == "PROBATION_GRACE" and gs.probation_active, "AUDIT evaluates PROBATION_GRACE with Bram R2")

	gs.gross_sales_cents = due_cents
	var audit_pass: Dictionary = gs.evaluate_audit()
	_assert(str(audit_pass.get("grade", "")) == "PASS" and not gs.probation_active and not gs.game_over, "AUDIT evaluates PASS")

	gs.gross_sales_cents = int(round(float(due_cents) * 1.30))
	var audit_hon: Dictionary = gs.evaluate_audit()
	_assert(str(audit_hon.get("grade", "")) == "HONORARY", "AUDIT evaluates HONORARY")

	# --- main.tscn integration check ---
	var main_scene: PackedScene = load("res://scenes/main.tscn")
	var main_node = main_scene.instantiate()
	root.add_child(main_node)
	var hud = main_node.get_node_or_null("Hud")
	var panel = main_node.get_node_or_null("VenuePanel")
	_assert(hud != null and panel != null, "main.tscn mounts Hud and VenuePanel")
	if hud != null and hud.has_method("_ready"):
		hud._ready()
	if main_node.has_method("_ready"):
		main_node._ready()
	main_node._on_venue_action_selected("guild-hall", "NOTICE_BOARD")
	_assert(main_node.is_feedback_visible(), "main.gd displays ActionFeedbackPanel when VenuePanel action fires")

	main_node.free()
	gs.free()
	loader.free()
	quit(1 if _failures > 0 else 0)
