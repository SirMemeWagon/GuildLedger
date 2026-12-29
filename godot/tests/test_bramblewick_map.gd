extends SceneTree
## Headless GDScript test verifying BramblewickMap builds 5 districts, 6 road links,
## 12 venue markers, placeholder fallback mode, and live lock state toggles.

const EXPECTED_DISTRICTS := [
	"guild-square",
	"lower-market",
	"vault-steps",
	"south-toll",
	"high-ward",
]

const EXPECTED_VENUES := [
	"player-shop",
	"guild-hall",
	"coffee-stall",
	"lantern-alley",
	"market-awnings",
	"cellar-gate",
	"quartermaster-bench",
	"vault-landing",
	"wagon-yard",
	"customs-gate",
	"gilded-quill",
	"ashcroft-house",
]

var _failed: bool = false
var _last_lock_events: Array[String] = []


func _init() -> void:
	var map_scene: PackedScene = load("res://scenes/world/bramblewick_map.tscn")
	_assert_true(map_scene != null, "bramblewick_map.tscn loads cleanly")
	if map_scene == null:
		quit(1)
		return

	var map_node: Node2D = map_scene.instantiate()
	root.add_child(map_node)
	await process_frame

	var counts: Dictionary = map_node.get_counts()
	print("Map counts: %s" % str(counts))
	_assert_eq(int(counts.get("districts", -1)), 5, "5 districts spawned")
	_assert_eq(int(counts.get("roads", -1)), 6, "6 unique road links spawned")
	_assert_eq(int(counts.get("venues", -1)), 12, "12 venue markers spawned")
	_assert_true(bool(counts.get("using_art_backdrop", false)), "bramblewick_map.png backdrop loaded")

	for d_id in EXPECTED_DISTRICTS:
		_assert_true(map_node.get_district_node(d_id) != null, "district exists: %s" % d_id)

	var map_size: Vector2 = map_node.map_size
	for v_id in EXPECTED_VENUES:
		var marker: Area2D = map_node.get_venue_node(v_id)
		_assert_true(marker != null, "venue exists: %s" % v_id)
		if marker != null:
			var p: Vector2 = marker.position
			_assert_true(
				p.x >= 0.0 and p.x <= map_size.x and p.y >= 0.0 and p.y <= map_size.y,
				"venue inside bounds: %s @ %s" % [v_id, str(p)]
			)

	# Wire lock toggle signal verification.
	var vault: Area2D = map_node.get_venue_node("vault-landing")
	var ashcroft: Area2D = map_node.get_venue_node("ashcroft-house")
	var shop: Area2D = map_node.get_venue_node("player-shop")
	if vault == null or ashcroft == null or shop == null:
		map_node.queue_free()
		quit(1)
		return
	vault.lock_state_changed.connect(_on_lock_changed)
	ashcroft.lock_state_changed.connect(_on_lock_changed)

	# Day 1 / Rank 0: vault-landing & ashcroft-house MUST be locked; player-shop unlocked.
	_assert_true(vault.is_locked, "D1/O0/B0: vault-landing locked")
	_assert_true(vault.get_node("LockBadge").visible, "D1/O0/B0: vault-landing LockBadge visible")
	_assert_true(ashcroft.is_locked, "D1/O0/B0: ashcroft-house locked")
	_assert_true(ashcroft.get_node("LockBadge").visible, "D1/O0/B0: ashcroft-house LockBadge visible")
	_assert_true(not shop.is_locked, "D1/O0/B0: player-shop unlocked")

	# Orin R1 unlocks vault-landing early on Day 1; ashcroft-house remains locked.
	_last_lock_events.clear()
	map_node.evaluate_unlock_states(1, 1, 0, 1)
	_assert_true(not vault.is_locked, "D1/O1/B0: vault-landing unlocked early")
	_assert_true(not vault.get_node("LockBadge").visible, "D1/O1/B0: vault-landing LockBadge hidden")
	_assert_true(ashcroft.is_locked, "D1/O1/B0: ashcroft-house still locked")
	_assert_true(_last_lock_events.has("vault-landing:false"), "signal emitted for vault-landing unlock")

	# Day 4 unlocks vault-landing even at Orin R0.
	map_node.evaluate_unlock_states(4, 0, 0, 1)
	_assert_true(not vault.is_locked, "D4/O0/B0: vault-landing unlocked by Day 4")

	# Bram R2 unlocks ashcroft-house.
	_last_lock_events.clear()
	map_node.evaluate_unlock_states(4, 1, 2, 1)
	_assert_true(not ashcroft.is_locked, "D4/O1/B2: ashcroft-house unlocked")
	_assert_true(not ashcroft.get_node("LockBadge").visible, "D4/O1/B2: ashcroft-house LockBadge hidden")
	_assert_true(_last_lock_events.has("ashcroft-house:false"), "signal emitted for ashcroft-house unlock")

	# Manual override lock toggle works and shows LockBadge again.
	map_node.set_venue_locked("ashcroft-house", true, "Curfew")
	_assert_true(ashcroft.is_locked and ashcroft.get_node("LockBadge").visible, "manual lock override visible")

	# Placeholder fallback mode builds all 5 districts + 6 roads + 12 venues without art.
	var ph_map: Node2D = map_scene.instantiate()
	ph_map.force_placeholder = true
	root.add_child(ph_map)
	await process_frame
	var ph_counts: Dictionary = ph_map.get_counts()
	_assert_eq(int(ph_counts.get("districts", -1)), 5, "placeholder: 5 districts")
	_assert_eq(int(ph_counts.get("venues", -1)), 12, "placeholder: 12 venues")
	_assert_true(not bool(ph_counts.get("using_art_backdrop", true)), "placeholder: art backdrop off")
	_assert_true(ph_map.get_node("BackdropLayer/PlaceholderDistricts").visible, "placeholder: district rects visible")

	map_node.queue_free()
	ph_map.queue_free()
	print("=== RESULT: %s ===" % ("FAIL" if _failed else "ALL CHECKS PASSED"))
	quit(1 if _failed else 0)


func _on_lock_changed(venue_id: String, locked: bool, _reason: String) -> void:
	_last_lock_events.append("%s:%s" % [venue_id, str(locked)])


func _assert_true(cond: bool, label: String) -> void:
	if cond:
		print("PASS - %s" % label)
	else:
		printerr("FAIL - %s" % label)
		_failed = true


func _assert_eq(actual: int, expected: int, label: String) -> void:
	if actual == expected:
		print("PASS - %s (%d)" % [label, actual])
	else:
		printerr("FAIL - %s (expected %d, got %d)" % [label, expected, actual])
		_failed = true
