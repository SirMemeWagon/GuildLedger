extends SceneTree
## Exercise Button.pressed on the running scene. Calling trigger_action directly
## misses attempts to free the emitting button during a state_changed callback.

var failures := 0


func _initialize() -> void:
	_run.call_deferred()


func check(condition: bool, label: String) -> void:
	if condition:
		print("PASS - ", label)
	else:
		failures += 1
		printerr("FAIL - ", label)


func _run() -> void:
	var main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	await process_frame
	var gs = root.get_node("GameState")
	var panel = main.venue_panel
	var hud = main.hud
	main.player.interact_with_venue("player-shop")
	var buttons: Dictionary = panel.get_action_buttons()
	var picker: OptionButton = panel.goods_picker
	var index := -1
	for i in range(picker.item_count):
		if picker.get_item_metadata(i) == "copper-reliquary":
			index = i
	check(index >= 0, "Shop lists the Copper Reliquary")
	if index < 0:
		quit(1)
		return
	picker.select(index)
	picker.item_selected.emit(index)
	var gold: int = gs.gold_cents
	var stock: int = gs.get_stock_qty("copper-reliquary")
	var cost: int = gs.get_wholesale_price_cents("copper-reliquary")
	var sale: int = gs.get_counter_price_cents("copper-reliquary")
	check(buttons.WHOLESALE.text.contains(gs.format_gold_cents(cost)), "Buy button quotes selected cost")
	check(buttons.COUNTER.text.contains(gs.format_gold_cents(sale)), "Sell button quotes selected sale")
	buttons.WHOLESALE.pressed.emit()
	await process_frame
	check(gs.gold_cents == gold - cost and gs.get_stock_qty("copper-reliquary") == stock + 1, "One press buys one selected item")
	check(is_instance_valid(buttons.COUNTER) and panel.get_action_buttons().get("COUNTER") == buttons.COUNTER, "Sale button survives live shop refresh")
	if failures:
		quit(1)
		return
	check(not buttons.COUNTER.disabled and picker.selected == index, "Purchased stock is ready to sell")
	buttons.COUNTER.pressed.emit()
	check(gs.gold_cents == gold - cost + sale and gs.get_stock_qty("copper-reliquary") == stock, "Counter sells the selected item once")
	check(hud.gold_label.text == "Gold: " + gs.format_gold_cents(gs.gold_cents), "HUD shows settled gold")
	check(gs.is_ledger_reconciled(), "Shop ledger balances")

	for venue in ["market-awnings", "guild-hall"]:
		main.player.interact_with_venue(venue)
		var action := "RUMOR" if venue == "market-awnings" else "NOTICE_BOARD"
		panel.get_action_buttons()[action].pressed.emit()
		check(main.last_action_result.action == action and not main.get_feedback_text().is_empty(), action + " shows feedback")

	main.player.interact_with_venue("quartermaster-bench")
	panel.get_action_buttons().BOND.pressed.emit()
	check(gs.get_bond_rank("orin") == 1 and not main.bramblewick_map.get_venue_node("vault-landing").is_locked, "Orin visit unlocks the landing")
	main.player.interact_with_venue("cellar-gate")
	for mode in ["fight", "bodyguard", "avoid"]:
		panel.get_delve_mode_buttons()[mode].pressed.emit()
		panel.get_action_buttons().DELVE.pressed.emit()
		check(main.last_action_result.get("mode") == mode and gs.is_ledger_reconciled(), "Delve mode " + mode)
		if mode == "bodyguard":
			check(panel.selected_delve_mode == "avoid" and gs.hired_bodyguard_id.is_empty(), "No automatic repeat hire")
	for i in range(27):
		hud.advance_button.pressed.emit()
	check(gs.game_over and main.last_action_result.get("grade") == "FAIL", "Day 14 Dusk automatically resolves shortfall")
	check(panel.get_action_buttons().DELVE.disabled and not panel.contract.visible, "Foreclosure closes the open venue")
	check(gs.is_ledger_reconciled(), "Audit ledger balances")
	main.free()
	quit(1 if failures else 0)
