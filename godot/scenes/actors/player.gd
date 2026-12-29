extends CharacterBody2D
class_name PlayerActor
## Bramblewick player controller supporting WASD/Arrow movement, click-to-move,
## clamped smooth Camera2D, and venue proximity/click interaction ([E] or click).
##
## Designed to plug straight into bramblewick_map.tscn via `set_venues()` and
## `venue_interacted` / `venue_entered` / `venue_exited` signals.

signal venue_entered(venue_id: String, venue_data: Dictionary)
signal venue_exited(venue_id: String)
signal venue_interacted(venue_id: String, venue_data: Dictionary)
signal move_target_changed(target: Vector2, active: bool)

@export var move_speed: float = 280.0
@export var arrival_distance: float = 8.0
@export var interact_radius: float = 88.0
@export var click_venue_radius: float = 44.0
@export var bounds_padding: float = 24.0
@export var map_bounds: Rect2 = Rect2(0.0, 0.0, 1536.0, 1024.0)
@export var camera_smoothing_speed: float = 7.0
@export var default_spawn_venue_id: String = "player-shop"

const SHOPKEEPER := "res://assets/shopkeeper.svg"
var _portrait: Texture2D

var _move_target: Vector2 = Vector2.ZERO
var _has_move_target: bool = false
var _pending_interact_venue_id: String = ""
var _venues: Array[Dictionary] = []
var _venues_by_id: Dictionary = {}
var _current_venue_id: String = ""
var _facing: Vector2 = Vector2.DOWN

@onready var camera: Camera2D = get_node_or_null("Camera2D")


func _ready() -> void:
	if ResourceLoader.exists(SHOPKEEPER):
		_portrait = load(SHOPKEEPER)
	else:
		# Headless runs may start before the editor imports the SVG.
		_portrait = ImageTexture.create_from_image(Image.load_from_file(SHOPKEEPER))
	configure_camera()
	if _venues.is_empty():
		var loader := get_node_or_null("/root/DataLoader")
		if loader != null and loader.has_method("get_location"):
			load_venues_from_loader(loader)
	queue_redraw()


static func town_coord_to_world(map_dict: Dictionary, bounds: Rect2 = Rect2(0.0, 0.0, 1536.0, 1024.0)) -> Vector2:
	var nx := float(map_dict.get("x", 50.0)) / 100.0
	var ny := float(map_dict.get("y", 50.0)) / 100.0
	return Vector2(bounds.position.x + nx * bounds.size.x, bounds.position.y + ny * bounds.size.y)


func set_map_bounds(bounds: Rect2) -> void:
	map_bounds = bounds
	configure_camera()
	position = clamp_to_bounds(position)
	if _has_move_target:
		_move_target = clamp_to_bounds(_move_target)


func configure_camera() -> void:
	if camera == null:
		return
	camera.position_smoothing_enabled = true
	camera.position_smoothing_speed = camera_smoothing_speed
	camera.limit_left = int(floor(map_bounds.position.x))
	camera.limit_top = int(floor(map_bounds.position.y))
	camera.limit_right = int(ceil(map_bounds.end.x))
	camera.limit_bottom = int(ceil(map_bounds.end.y))
	camera.limit_smoothed = true


func clamp_to_bounds(pos: Vector2) -> Vector2:
	var min_x := map_bounds.position.x + bounds_padding
	var max_x := maxf(min_x, map_bounds.end.x - bounds_padding)
	var min_y := map_bounds.position.y + bounds_padding
	var max_y := maxf(min_y, map_bounds.end.y - bounds_padding)
	return Vector2(clampf(pos.x, min_x, max_x), clampf(pos.y, min_y, max_y))


func set_venues(venue_list: Array) -> void:
	_venues.clear()
	_venues_by_id.clear()
	for entry in venue_list:
		if typeof(entry) == TYPE_DICTIONARY and entry.has("id"):
			var normalized: Dictionary = entry.duplicate(true)
			if not normalized.has("position") and normalized.has("map"):
				normalized["position"] = town_coord_to_world(normalized["map"], map_bounds)
			_venues.append(normalized)
			_venues_by_id[str(normalized["id"])] = normalized
	_update_proximity()


func sync_venues_from_map(map_node: Node, unlocked_overrides: Dictionary = {}) -> void:
	if map_node == null:
		return
	if "map_size" in map_node:
		var msize: Vector2 = map_node.map_size
		set_map_bounds(Rect2(Vector2.ZERO, msize))
	var town_dict: Dictionary = map_node.town_data if "town_data" in map_node else {}
	var raw_locations: Array = town_dict.get("locations", [])
	var prepared: Array[Dictionary] = []
	for loc in raw_locations:
		if typeof(loc) != TYPE_DICTIONARY:
			continue
		var id := str(loc.get("id", ""))
		if id.is_empty():
			continue
		var pos: Vector2 = map_node.get_venue_position(id) if map_node.has_method("get_venue_position") else town_coord_to_world(loc.get("map", {}), map_bounds)
		var unlock_rule = loc.get("unlock", null)
		var is_unlocked := unlock_rule == null
		var lock_reason := ""
		var marker: Node = map_node.get_venue_node(id) if map_node.has_method("get_venue_node") else null
		if marker != null and "is_locked" in marker:
			is_unlocked = not bool(marker.is_locked)
			lock_reason = str(marker.lock_reason) if "lock_reason" in marker else ""
		if unlocked_overrides.has(id):
			var ov = unlocked_overrides[id]
			if typeof(ov) == TYPE_DICTIONARY:
				is_unlocked = not bool(ov.get("locked", false))
				lock_reason = str(ov.get("reason", lock_reason))
			else:
				is_unlocked = bool(ov)
		if not is_unlocked and lock_reason.is_empty() and typeof(unlock_rule) == TYPE_DICTIONARY:
			lock_reason = _format_unlock_reason(unlock_rule)
		prepared.append({
			"id": id,
			"name": str(loc.get("name", id)),
			"districtId": str(loc.get("districtId", "")),
			"kind": str(loc.get("kind", "")),
			"description": str(loc.get("description", "")),
			"actions": loc.get("actions", []),
			"position": pos,
			"unlocked": is_unlocked,
			"lock_reason": lock_reason,
		})
	set_venues(prepared)


func update_venue_unlock_states(states: Dictionary) -> void:
	for i in range(_venues.size()):
		var v: Dictionary = _venues[i]
		var id := str(v.get("id", ""))
		if not states.has(id):
			continue
		var entry = states[id]
		if typeof(entry) == TYPE_DICTIONARY:
			v["unlocked"] = not bool(entry.get("locked", false))
			v["lock_reason"] = str(entry.get("reason", ""))
		else:
			v["unlocked"] = bool(entry)
			if v["unlocked"]:
				v["lock_reason"] = ""
		_venues[i] = v
		_venues_by_id[id] = v


func get_venue_data(venue_id: String) -> Dictionary:
	return _venues_by_id.get(venue_id, {}).duplicate(true)


func load_venues_from_loader(loader: Node, unlocked_overrides: Dictionary = {}) -> void:
	if loader == null:
		return
	var town_dict: Dictionary = loader.get("town") if "town" in loader else {}
	var raw_locations: Array = town_dict.get("locations", [])
	var prepared: Array[Dictionary] = []
	for loc in raw_locations:
		if typeof(loc) != TYPE_DICTIONARY:
			continue
		var id := str(loc.get("id", ""))
		var unlock_rule = loc.get("unlock", null)
		var is_unlocked := unlock_rule == null
		var lock_reason := ""
		if unlocked_overrides.has(id):
			is_unlocked = bool(unlocked_overrides[id])
		if not is_unlocked and typeof(unlock_rule) == TYPE_DICTIONARY:
			lock_reason = _format_unlock_reason(unlock_rule)
		prepared.append({
			"id": id,
			"name": str(loc.get("name", id)),
			"districtId": str(loc.get("districtId", "")),
			"kind": str(loc.get("kind", "")),
			"description": str(loc.get("description", "")),
			"actions": loc.get("actions", []),
			"position": town_coord_to_world(loc.get("map", {}), map_bounds),
			"unlocked": is_unlocked,
			"lock_reason": lock_reason,
		})
	set_venues(prepared)


func _format_unlock_reason(unlock_rule: Dictionary) -> String:
	var utype := str(unlock_rule.get("type", ""))
	if utype == "tier2":
		return "Unlocks Day 4 or Orin Rank 1"
	if utype == "bondRank":
		return "Requires %s Rank %d" % [str(unlock_rule.get("characterId", "")).capitalize(), int(unlock_rule.get("minRank", 1))]
	if utype == "day":
		return "Unlocks Day %d" % int(unlock_rule.get("minDay", 1))
	return "Locked"


func spawn_at_venue(venue_id: String = "") -> bool:
	var target_id := venue_id if not venue_id.is_empty() else default_spawn_venue_id
	if not _venues_by_id.has(target_id):
		return false
	var venue: Dictionary = _venues_by_id[target_id]
	position = clamp_to_bounds(venue.get("position", map_bounds.get_center()))
	_has_move_target = false
	_pending_interact_venue_id = ""
	if camera != null:
		camera.reset_smoothing()
	_update_proximity()
	return true


func set_move_target(world_pos: Vector2, interact_venue_id: String = "") -> void:
	_move_target = clamp_to_bounds(world_pos)
	_has_move_target = true
	_pending_interact_venue_id = interact_venue_id
	move_target_changed.emit(_move_target, true)


func clear_move_target() -> void:
	if _has_move_target:
		_has_move_target = false
		_pending_interact_venue_id = ""
		move_target_changed.emit(position, false)


func has_move_target() -> bool:
	return _has_move_target


func get_move_target() -> Vector2:
	return _move_target


func get_current_venue_id() -> String:
	return _current_venue_id


func get_nearest_venue(max_distance: float = -1.0) -> Dictionary:
	var limit := interact_radius if max_distance < 0.0 else max_distance
	var best: Dictionary = {}
	var best_dist := limit
	for venue in _venues:
		var vpos: Vector2 = venue.get("position", Vector2.ZERO)
		var dist := position.distance_to(vpos)
		if dist <= best_dist:
			best_dist = dist
			best = venue
	return best


func get_venue_at_point(world_pos: Vector2, radius: float = -1.0) -> Dictionary:
	var limit := click_venue_radius if radius < 0.0 else radius
	var best: Dictionary = {}
	var best_dist := limit
	for venue in _venues:
		var vpos: Vector2 = venue.get("position", Vector2.ZERO)
		var dist := world_pos.distance_to(vpos)
		if dist <= best_dist:
			best_dist = dist
			best = venue
	return best


func interact_with_nearest() -> bool:
	var venue := get_nearest_venue()
	if venue.is_empty():
		return false
	return interact_with_venue(str(venue.get("id", "")))


func interact_with_venue(venue_id: String) -> bool:
	if not _venues_by_id.has(venue_id):
		return false
	var venue: Dictionary = _venues_by_id[venue_id]
	venue_interacted.emit(venue_id, venue)
	return true


func handle_world_click(world_pos: Vector2) -> void:
	var clicked_venue := get_venue_at_point(world_pos)
	if not clicked_venue.is_empty():
		var vid := str(clicked_venue.get("id", ""))
		var vpos: Vector2 = clicked_venue.get("position", world_pos)
		if position.distance_to(vpos) <= interact_radius:
			clear_move_target()
			interact_with_venue(vid)
		else:
			set_move_target(vpos, vid)
		return
	set_move_target(world_pos)


func read_keyboard_direction() -> Vector2:
	var dir := Vector2.ZERO
	if Input.is_physical_key_pressed(KEY_A) or Input.is_physical_key_pressed(KEY_LEFT):
		dir.x -= 1.0
	if Input.is_physical_key_pressed(KEY_D) or Input.is_physical_key_pressed(KEY_RIGHT):
		dir.x += 1.0
	if Input.is_physical_key_pressed(KEY_W) or Input.is_physical_key_pressed(KEY_UP):
		dir.y -= 1.0
	if Input.is_physical_key_pressed(KEY_S) or Input.is_physical_key_pressed(KEY_DOWN):
		dir.y += 1.0
	return dir.normalized() if dir.length_squared() > 0.0 else Vector2.ZERO


func step_movement(delta: float, input_dir: Vector2 = Vector2.ZERO) -> void:
	if input_dir.length_squared() > 0.0:
		clear_move_target()
		var normalized := input_dir.normalized()
		_facing = normalized
		velocity = normalized * move_speed
		position = clamp_to_bounds(position + velocity * delta)
	elif _has_move_target:
		var to_target := _move_target - position
		var dist := to_target.length()
		if dist <= arrival_distance:
			var pending_id := _pending_interact_venue_id
			position = clamp_to_bounds(_move_target)
			velocity = Vector2.ZERO
			clear_move_target()
			if not pending_id.is_empty():
				interact_with_venue(pending_id)
		else:
			_facing = to_target / dist
			velocity = _facing * move_speed
			var step_len := minf(dist, move_speed * delta)
			position = clamp_to_bounds(position + _facing * step_len)
	else:
		velocity = Vector2.ZERO

	_update_proximity()


func _physics_process(delta: float) -> void:
	step_movement(delta, read_keyboard_direction())


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		if event.physical_keycode == KEY_E or event.keycode == KEY_E:
			if interact_with_nearest():
				get_viewport().set_input_as_handled()
	elif event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		handle_world_click(get_global_mouse_position())
		get_viewport().set_input_as_handled()


func _update_proximity() -> void:
	var nearest := get_nearest_venue()
	var next_id := str(nearest.get("id", "")) if not nearest.is_empty() else ""
	if next_id == _current_venue_id:
		return
	if not _current_venue_id.is_empty():
		venue_exited.emit(_current_venue_id)
	_current_venue_id = next_id
	if not _current_venue_id.is_empty():
		venue_entered.emit(_current_venue_id, nearest)


func _draw() -> void:
	draw_texture_rect(_portrait, Rect2(-24, -28, 48, 48), false)
