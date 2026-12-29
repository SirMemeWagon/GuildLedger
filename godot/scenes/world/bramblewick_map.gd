extends Node2D
## Bramblewick 2D world map plotting all 5 connected districts, 6 road links,
## and 12 interactive venue markers driven by godot/data/town.json.

signal venue_selected(venue_id: String)
signal unlock_states_updated(states: Dictionary)

const VENUE_MARKER_SCENE: PackedScene = preload("res://scenes/world/venue_marker.tscn")
const TOWN_DATA_PATH := "res://data/town.json"
const MAP_ART_PATH := "res://assets/bramblewick_map.png"
const ASSET_MANIFEST_PATH := "res://assets/manifest.json"

const DISTRICT_COLORS := {
	"guild-square": Color(0.76, 0.64, 0.42, 0.82),
	"lower-market": Color(0.68, 0.49, 0.36, 0.80),
	"vault-steps": Color(0.45, 0.48, 0.56, 0.82),
	"south-toll": Color(0.66, 0.58, 0.42, 0.80),
	"high-ward": Color(0.52, 0.60, 0.48, 0.82),
}

@export var map_size: Vector2 = Vector2(1536.0, 1024.0)
@export var force_placeholder: bool = false
@export var auto_build_on_ready: bool = true

var town_data: Dictionary = {}
var manifest_data: Dictionary = {}
var using_art_backdrop: bool = false
var backdrop_rect: Rect2 = Rect2(Vector2.ZERO, Vector2(1536.0, 1024.0))

var districts_by_id: Dictionary = {}
var venues_by_id: Dictionary = {}
var road_lines: Array[Line2D] = []

@onready var _placeholder_bg: ColorRect = $BackdropLayer/PlaceholderBg
@onready var _map_sprite: Sprite2D = $BackdropLayer/MapSprite
@onready var _placeholder_districts: Node2D = $BackdropLayer/PlaceholderDistricts
@onready var _roads_layer: Node2D = $RoadsLayer
@onready var _districts_layer: Node2D = $DistrictsLayer
@onready var _venues_layer: Node2D = $VenuesLayer
@onready var _actors_layer: Node2D = $ActorsLayer


func _ready() -> void:
	if auto_build_on_ready:
		build_map()


func build_map(override_town: Dictionary = {}, override_manifest: Dictionary = {}) -> void:
	town_data = override_town if not override_town.is_empty() else _load_town_data()
	manifest_data = override_manifest if not override_manifest.is_empty() else _load_manifest_data()

	_clear_children(_placeholder_districts)
	_clear_children(_roads_layer)
	_clear_children(_districts_layer)
	_clear_children(_venues_layer)
	districts_by_id.clear()
	venues_by_id.clear()
	road_lines.clear()

	_placeholder_bg.position = Vector2.ZERO
	_placeholder_bg.size = map_size
	_setup_backdrop()

	var district_positions: Dictionary = {}
	for d in town_data.get("districts", []):
		if typeof(d) != TYPE_DICTIONARY:
			continue
		var d_id := str(d.get("id", ""))
		if d_id.is_empty():
			continue
		var norm := _extract_norm_coord(d.get("map", {}))
		var world_pos := norm_to_world(norm)
		district_positions[d_id] = world_pos
		_spawn_district_node(d, world_pos)
		if not using_art_backdrop:
			_spawn_placeholder_district_rect(d, world_pos)

	_build_roads(district_positions)

	var art_anchors := _extract_art_anchors(manifest_data)
	for loc in town_data.get("locations", []):
		if typeof(loc) != TYPE_DICTIONARY:
			continue
		var v_id := str(loc.get("id", ""))
		if v_id.is_empty():
			continue
		var norm := _extract_norm_coord(loc.get("map", {}))
		if using_art_backdrop and art_anchors.has(v_id):
			norm = art_anchors[v_id]
		var world_pos := norm_to_world(norm)
		_spawn_venue_marker(loc, world_pos, norm)

	# Default Day 1, Rank 0 unlock state matches Locked Spec v1.0.
	evaluate_unlock_states(1, 0, 0, 1)


func norm_to_world(norm: Vector2) -> Vector2:
	return Vector2(
		backdrop_rect.position.x + (norm.x / 100.0) * backdrop_rect.size.x,
		backdrop_rect.position.y + (norm.y / 100.0) * backdrop_rect.size.y
	)


func get_district_node(district_id: String) -> Node2D:
	return districts_by_id.get(district_id, null)


func get_venue_node(venue_id: String) -> Area2D:
	return venues_by_id.get(venue_id, null)


func get_venue_position(venue_id: String) -> Vector2:
	var node := get_venue_node(venue_id)
	return node.position if node != null else map_size * 0.5


func get_actors_layer() -> Node2D:
	return _actors_layer


func get_counts() -> Dictionary:
	return {
		"districts": districts_by_id.size(),
		"roads": road_lines.size(),
		"venues": venues_by_id.size(),
		"using_art_backdrop": using_art_backdrop,
	}


func set_venue_locked(venue_id: String, locked: bool, reason: String = "") -> void:
	var marker := get_venue_node(venue_id)
	if marker != null and marker.has_method("set_locked"):
		marker.set_locked(locked, reason)


func evaluate_unlock_states(day: int, orin_rank: int, bram_rank: int, cycle: int = 1) -> Dictionary:
	var states: Dictionary = {}
	var bond_ranks := {
		"orin": orin_rank,
		"bram": bram_rank,
	}

	for v_id in venues_by_id.keys():
		var marker: Area2D = venues_by_id[v_id]
		var rule: Dictionary = marker.unlock_rule
		var locked := false
		var reason := ""

		if not rule.is_empty():
			var rule_type := str(rule.get("type", ""))
			if rule_type == "tier2":
				var unlocked := (cycle > 1) or (day >= 4) or (orin_rank >= 1)
				locked = not unlocked
				if locked:
					reason = "Day 4 or Orin R1"
			elif rule_type == "bondRank":
				var ch_id := str(rule.get("characterId", ""))
				var min_rank := int(rule.get("minRank", 1))
				var actual_rank := int(bond_ranks.get(ch_id, 0))
				locked = actual_rank < min_rank
				if locked:
					reason = "%s R%d" % [ch_id.capitalize(), min_rank]

		marker.set_locked(locked, reason)
		states[v_id] = {
			"locked": locked,
			"reason": reason,
		}

	unlock_states_updated.emit(states)
	return states


func _setup_backdrop() -> void:
	using_art_backdrop = false
	backdrop_rect = Rect2(Vector2.ZERO, map_size)
	_map_sprite.texture = null
	_map_sprite.visible = false
	_placeholder_districts.visible = true

	if force_placeholder:
		return

	var tex := _load_map_texture(MAP_ART_PATH)
	if tex == null:
		return

	var tex_size := tex.get_size()
	if tex_size.x <= 0.0 or tex_size.y <= 0.0:
		return

	# Letterbox-free aspect-preserving fit centered inside map_size (no stretching or clipping).
	var scale_factor := minf(map_size.x / tex_size.x, map_size.y / tex_size.y)
	var drawn_size := tex_size * scale_factor
	var offset := (map_size - drawn_size) * 0.5
	backdrop_rect = Rect2(offset, drawn_size)

	_map_sprite.texture = tex
	_map_sprite.centered = false
	_map_sprite.position = offset
	_map_sprite.scale = Vector2(scale_factor, scale_factor)
	_map_sprite.visible = true
	_placeholder_districts.visible = false
	using_art_backdrop = true


func _load_map_texture(res_path: String) -> Texture2D:
	if ResourceLoader.exists(res_path):
		var loaded := load(res_path)
		if loaded is Texture2D:
			return loaded

	# Headless fallback when assets have not gone through an editor import pass yet.
	var abs_path := ProjectSettings.globalize_path(res_path)
	if FileAccess.file_exists(abs_path):
		var img := Image.load_from_file(abs_path)
		if img != null and not img.is_empty():
			return ImageTexture.create_from_image(img)
	return null


func _spawn_district_node(district: Dictionary, world_pos: Vector2) -> void:
	var d_id := str(district.get("id", ""))
	var d_name := str(district.get("name", d_id))
	var node := Node2D.new()
	node.name = d_id
	node.position = world_pos
	node.set_meta("district_id", d_id)
	node.set_meta("district_name", d_name)
	node.set_meta("atmosphere", str(district.get("atmosphere", "")))
	node.set_meta("connections", district.get("connections", []))

	var lbl := Label.new()
	lbl.name = "DistrictLabel"
	lbl.text = d_name.to_upper()
	lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	lbl.position = Vector2(-115.0, -56.0)
	lbl.size = Vector2(230.0, 22.0)
	lbl.add_theme_font_size_override("font_size", 12)
	lbl.add_theme_color_override("font_color", Color(0.99, 0.94, 0.80, 0.94))
	lbl.add_theme_color_override("font_shadow_color", Color(0.08, 0.06, 0.04, 0.90))
	lbl.add_theme_constant_override("shadow_offset_x", 1)
	lbl.add_theme_constant_override("shadow_offset_y", 1)
	node.add_child(lbl)

	_districts_layer.add_child(node)
	districts_by_id[d_id] = node


func _spawn_placeholder_district_rect(district: Dictionary, world_pos: Vector2) -> void:
	var d_id := str(district.get("id", ""))
	var rect := ColorRect.new()
	rect.name = "Placeholder_" + d_id
	rect.size = Vector2(290.0, 175.0)
	rect.position = world_pos - rect.size * 0.5
	rect.color = DISTRICT_COLORS.get(d_id, Color(0.55, 0.52, 0.45, 0.78))
	rect.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_placeholder_districts.add_child(rect)


func _build_roads(district_positions: Dictionary) -> void:
	var seen_edges: Dictionary = {}
	for d in town_data.get("districts", []):
		if typeof(d) != TYPE_DICTIONARY:
			continue
		var from_id := str(d.get("id", ""))
		if not district_positions.has(from_id):
			continue
		for target_raw in d.get("connections", []):
			var to_id := str(target_raw)
			if not district_positions.has(to_id) or from_id == to_id:
				continue
			var edge_key := "%s--%s" % [from_id, to_id] if from_id < to_id else "%s--%s" % [to_id, from_id]
			if seen_edges.has(edge_key):
				continue
			seen_edges[edge_key] = true

			var line := Line2D.new()
			line.name = "Road_" + edge_key
			line.width = 4.0 if using_art_backdrop else 14.0
			line.default_color = Color(0.95, 0.84, 0.56, 0.34) if using_art_backdrop else Color(0.76, 0.68, 0.52, 0.92)
			line.joint_mode = Line2D.LINE_JOINT_ROUND
			line.begin_cap_mode = Line2D.LINE_CAP_ROUND
			line.end_cap_mode = Line2D.LINE_CAP_ROUND
			line.add_point(district_positions[from_id])
			line.add_point(district_positions[to_id])
			_roads_layer.add_child(line)
			road_lines.append(line)


func _spawn_venue_marker(loc: Dictionary, world_pos: Vector2, norm: Vector2) -> void:
	var marker: Area2D = VENUE_MARKER_SCENE.instantiate()
	marker.configure(loc, world_pos, norm)
	marker.venue_selected.connect(_on_venue_selected)
	_venues_layer.add_child(marker)
	venues_by_id[marker.venue_id] = marker


func _on_venue_selected(venue_id: String) -> void:
	venue_selected.emit(venue_id)


func _load_town_data() -> Dictionary:
	if has_node("/root/DataLoader"):
		var loader := get_node("/root/DataLoader")
		if loader.get("town") is Dictionary and not loader.town.is_empty():
			return loader.town
	return _read_json_file(TOWN_DATA_PATH)


func _load_manifest_data() -> Dictionary:
	return _read_json_file(ASSET_MANIFEST_PATH)


func _read_json_file(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		return {}
	var text := FileAccess.get_file_as_string(path)
	if text.is_empty():
		return {}
	var parser := JSON.new()
	if parser.parse(text) != OK or typeof(parser.data) != TYPE_DICTIONARY:
		return {}
	return parser.data


func _extract_norm_coord(coord_dict: Variant) -> Vector2:
	if typeof(coord_dict) != TYPE_DICTIONARY:
		return Vector2(50.0, 50.0)
	return Vector2(float(coord_dict.get("x", 50.0)), float(coord_dict.get("y", 50.0)))


func _extract_art_anchors(manifest: Dictionary) -> Dictionary:
	var anchors: Dictionary = {}
	for asset in manifest.get("assets", []):
		if typeof(asset) != TYPE_DICTIONARY:
			continue
		if str(asset.get("id", "")) != "bramblewick-map":
			continue
		var raw_anchors: Variant = asset.get("venueAnchors", {})
		if typeof(raw_anchors) == TYPE_DICTIONARY:
			for v_id in raw_anchors.keys():
				var entry: Variant = raw_anchors[v_id]
				if typeof(entry) == TYPE_DICTIONARY and entry.has("artAnchor"):
					anchors[str(v_id)] = _extract_norm_coord(entry["artAnchor"])
	return anchors


func _clear_children(node: Node) -> void:
	for child in node.get_children():
		node.remove_child(child)
		child.free()
