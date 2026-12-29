extends SceneTree

var failures := 0


func _initialize() -> void:
	_run.call_deferred()


func check(ok: bool, message: String) -> void:
	if not ok:
		failures += 1
		printerr("FAIL - " + message)


func _run() -> void:
	var data = root.get_node("DataLoader")
	var gs = root.get_node("GameState")
	var main = load("res://scenes/main.tscn").instantiate()
	root.add_child(main)
	var panel = main.get_node("VenuePanel")
	var dispatch = main.get_node("Hud/Root/Dispatch")
	var lines: Dictionary = data.lore.districtAmbience
	check(dispatch.text.contains(lines["guild-square"].Dawn[0]), "morning dispatch")
	for venue in data.locations_by_id.values():
		panel.show_venue(venue)
		check(panel.district_label.tooltip_text == lines[venue.districtId].Dawn[0], venue.id + " dawn")
		check(panel.description_label.text.contains(lines[venue.districtId].Daylight[0]), venue.id)
	gs.advance_slot()
	check(not dispatch.text.contains("Dawn"), "dawn dispatch clears")
	check(panel.description_label.text.contains(lines[panel.current_venue.districtId].Dusk[0]), "live dusk")
	gs.advance_slot()
	var tonic: String = data.lore.noticeBoardRumors[0].text
	check(dispatch.text.contains(tonic) and gs.read_notice_board().message.contains(tonic), "tonic day")
	check(gs.gather_rumors().message.contains(gs._board_line(true)), "local talk")
	panel.show_venue(data.get_location("player-shop"))
	check(panel.choice.item_count == 5 and panel.confirm.disabled, "current trade")
	var gold: int = gs.gold_cents
	panel.choice.select(0)
	panel.choice.item_selected.emit(0)
	check(gs.gold_cents == gold and not panel.terms.text.is_empty(), "preview is free")
	panel.confirm.pressed.emit()
	check(gs.active_track_id == "smithing" and gs.gold_cents == gold - 12000, "paid switch")
	panel.show_venue(data.get_location("vault-landing"), false)
	check(not panel.contract.visible, "locked landing")
	panel.show_venue(data.get_location("cellar-gate"))
	check(panel.choice.item_count == 3, "escort roster")
	panel.confirm.pressed.emit()
	check(gs.hired_bodyguard_id == "copper-escort" and panel.confirm.disabled, "single contract")
	check(gs.gold_cents == gold - 20000 and gs.is_ledger_reconciled(), "paid once")
	panel.trigger_action("DELVE")
	check(gs.hired_bodyguard_id.is_empty() and not panel.confirm.disabled, "escort used")
	gs.initialize(data)
	var seen := {}
	for day in range(1, 15):
		for text in [gs._board_line(), gs._board_line(true)]:
			seen[text] = true
		gs.advance_slot()
		gs.advance_slot()
	for rumor in data.lore.noticeBoardRumors:
		check(seen.has(rumor.text), rumor.id)
	main.free()
	print("Lore UI failures: ", failures)
	quit(1 if failures else 0)
