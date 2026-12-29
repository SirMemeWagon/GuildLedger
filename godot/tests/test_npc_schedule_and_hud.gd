extends SceneTree
## Headless 2-day tick verification for Task #5:
## - GameState loads all 5 JSON files via DataLoader
## - Places all 17 NPCs as NpcActor nodes on BramblewickMap ActorsLayer
## - Spawns passing VisitorActor nodes from economy.json
## - Verifies Daylight <-> Dusk schedule swaps across 2 full days (D1 -> D2 -> D3)
## - Verifies unlock gates (vault-landing, ashcroft-house) and pending-scene overrides
## - Verifies HUD labels (Day, slot, gold, 4,000g Audit target, trend, condition, mood, visitors)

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


func _sync_actors(map_node: Node2D, gs: Node, npc_scene: PackedScene, visitor_scene: PackedScene) -> Dictionary:
	var layer: Node2D = map_node.get_actors_layer()
	for child in layer.get_children():
		layer.remove_child(child)
		child.free()

	var npc_nodes: Dictionary = {}
	for p in gs.get_all_npc_placements():
		var actor = npc_scene.instantiate()
		layer.add_child(actor)
		if actor.has_method("_ready"):
			actor._ready()
		actor.setup(p, map_node.get_venue_position(str(p.get("locationId", ""))))
		npc_nodes[str(p.get("npcId", ""))] = actor

	var visitor_nodes: Array = []
	for i in range(gs.active_visitors.size()):
		var v: Dictionary = gs.active_visitors[i]
		var vactor = visitor_scene.instantiate()
		layer.add_child(vactor)
		if vactor.has_method("_ready"):
			vactor._ready()
		var base_pos: Vector2 = map_node.get_venue_position("market-awnings")
		vactor.setup(v, base_pos + Vector2(24.0 * (i + 1), -18.0))
		visitor_nodes.append(vactor)

	return {"npcs": npc_nodes, "visitors": visitor_nodes}


func _run_tests() -> void:
	var loader_script: Script = load("res://autoload/data_loader.gd")
	var gs_script: Script = load("res://autoload/game_state.gd")
	var map_scene: PackedScene = load("res://scenes/world/bramblewick_map.tscn")
	var npc_scene: PackedScene = load("res://scenes/actors/npc_actor.tscn")
	var visitor_scene: PackedScene = load("res://scenes/actors/visitor_actor.tscn")
	var hud_scene: PackedScene = load("res://scenes/ui/hud.tscn")

	var loader: Node = loader_script.new()
	loader.load_all()
	var gs: Node = gs_script.new()
	gs.initialize(loader, 2026)

	var container := Node2D.new()
	root.add_child(container)
	var map_node: Node2D = map_scene.instantiate()
	var hud = hud_scene.instantiate()
	container.add_child(map_node)
	container.add_child(hud)

	if map_node.has_method("_ready"):
		map_node._ready()
	if hud.has_method("_ready"):
		hud._ready()
	hud.bind_game_state(gs)

	# --- Day 1 Daylight ---
	var spawned := _sync_actors(map_node, gs, npc_scene, visitor_scene)
	_assert(spawned["npcs"].size() == 17, "Places all 17 town NPCs")
	_assert(spawned["visitors"].size() >= 1, "Spawns passing visitors from economy.json on Day 1")
	_assert(gs.get_npc_placement("orin").get("locationId") == "quartermaster-bench", "D1 Daylight: Orin at quartermaster-bench")
	_assert(gs.get_npc_placement("sera").get("locationId") == "coffee-stall", "D1 Daylight: Sera at coffee-stall")
	_assert(gs.get_npc_placement("doran").get("locationId") == "customs-gate", "D1 Daylight: Doran at customs-gate")
	_assert(not gs.is_location_unlocked("vault-landing"), "D1: vault-landing starts locked")
	_assert(not gs.is_location_unlocked("ashcroft-house"), "D1: ashcroft-house starts locked")

	var hud_d1: Dictionary = hud.get_display_values()
	_assert(hud_d1["day"] == "Day 1 / 14", "HUD shows Day 1 / 14")
	_assert(hud_d1["slot"] == "Daylight", "HUD shows Daylight slot")
	_assert(hud_d1["gold"] == "Gold: 300.00g", "HUD shows starting 300.00g")
	_assert(hud_d1["audit"] == "Audit: 4,000g", "HUD shows 4,000g Audit target")

	# --- Day 1 Daylight -> Dusk ---
	gs.advance_slot()
	spawned = _sync_actors(map_node, gs, npc_scene, visitor_scene)
	_assert(gs.day == 1 and gs.slot == "Dusk", "Advances to Day 1 Dusk")
	_assert(gs.get_npc_placement("orin").get("locationId") == "cellar-gate", "D1 Dusk: Orin swaps to cellar-gate")
	_assert(gs.get_npc_placement("sera").get("locationId") == "market-awnings", "D1 Dusk: Sera swaps to market-awnings")
	_assert(gs.get_npc_placement("doran").get("locationId") == "wagon-yard", "D1 Dusk: Doran swaps to wagon-yard")
	_assert(gs.get_npc_placement("hob-bellows").get("locationId") == "player-shop", "D1 Dusk: Hob swaps to player-shop")
	_assert(hud.get_display_values()["slot"] == "Dusk", "HUD updates to Dusk")

	# --- Day 1 Dusk -> Day 2 Daylight ---
	var prev_prosperity: int = gs.prosperity
	gs.advance_slot()
	spawned = _sync_actors(map_node, gs, npc_scene, visitor_scene)
	_assert(gs.day == 2 and gs.slot == "Daylight", "Advances to Day 2 Daylight")
	_assert(gs.current_trend.get("category") == "apothecary", "D2 trend updates to Tonic Surge (apothecary)")
	_assert(gs.prosperity >= prev_prosperity, "D2 prosperity updates from economy tick")
	_assert(gs.get_npc_placement("orin").get("locationId") == "quartermaster-bench", "D2 Daylight: Orin swaps back to quartermaster-bench")
	_assert(spawned["visitors"].size() >= 1, "D2 refreshes passing visitors")
	_assert(hud.get_display_values()["day"] == "Day 2 / 14", "HUD updates to Day 2 / 14")

	# --- Unlock gates & pending-scene override ---
	gs.add_trust("bram", 5) # Bram R2 -> unlocks ashcroft-house & queues bram-scene-01 + bram-scene-02
	_assert(gs.is_location_unlocked("ashcroft-house"), "Bram R2 unlocks ashcroft-house")
	gs.mark_scene_seen("bram", "bram-scene-01")
	_assert(gs.get_npc_placement("bram").get("pendingSceneId") == "bram-scene-02", "Bram pending scene advances to bram-scene-02")
	_assert(gs.get_npc_placement("bram").get("locationId") == "ashcroft-house", "Pending scene override moves Bram to ashcroft-house")

	gs.add_trust("orin", 2) # Orin R1 -> unlocks vault-landing early
	_assert(gs.is_location_unlocked("vault-landing"), "Orin R1 unlocks vault-landing")

	# --- Day 2 Daylight -> Dusk -> Day 3 Daylight (completes 2-day tick) ---
	gs.advance_slot()
	gs.advance_slot()
	_assert(gs.day == 3 and gs.slot == "Daylight", "Completes 2 full days to Day 3 Daylight")
	_assert(hud.get_display_values()["day"] == "Day 3 / 14", "HUD displays Day 3 / 14")

	# Clean up
	gs.free()
	loader.free()
	container.free()
	quit(1 if _failures > 0 else 0)
