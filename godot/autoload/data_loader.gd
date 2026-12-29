extends Node
## Autoload singleton that loads Guild Ledger's canonical JSON data snapshots
## from res://data/ (synced via scripts/sync-godot-data.mjs).

const DATA_FILES := {
	"lore": "res://data/lore-snippets.json",
	"town": "res://data/town.json",
	"cast": "res://data/cast.json",
	"goods": "res://data/goods.json",
	"economy": "res://data/economy.json",
	"audit_cycle_1": "res://data/audit-cycle-1.json",
	"business_tracks": "res://data/business-tracks.json",
	"bodyguards": "res://data/bodyguards.json",
}

var lore: Dictionary = {}
var town: Dictionary = {}
var cast_data: Dictionary = {}
var goods_data: Dictionary = {}
var economy: Dictionary = {}
var audit_cycle_1: Dictionary = {}
var business_tracks_data: Dictionary = {}
var bodyguards_data: Dictionary = {}

var districts_by_id: Dictionary = {}
var locations_by_id: Dictionary = {}
var npcs_by_id: Dictionary = {}
var goods_by_id: Dictionary = {}
var characters_by_id: Dictionary = {}
var tracks_by_id: Dictionary = {}
var bodyguards_by_id: Dictionary = {}

var load_errors: PackedStringArray = PackedStringArray()
var is_loaded: bool = false


func _ready() -> void:
	load_all()


func load_all() -> Dictionary:
	load_errors = PackedStringArray()
	lore = _load_json(DATA_FILES["lore"])
	town = _load_json(DATA_FILES["town"])
	cast_data = _load_json(DATA_FILES["cast"])
	goods_data = _load_json(DATA_FILES["goods"])
	economy = _load_json(DATA_FILES["economy"])
	audit_cycle_1 = _load_json(DATA_FILES["audit_cycle_1"])
	business_tracks_data = _load_json(DATA_FILES["business_tracks"])
	bodyguards_data = _load_json(DATA_FILES["bodyguards"])

	_index_all()
	is_loaded = load_errors.is_empty()
	if not is_loaded:
		for err in load_errors:
			push_error("DataLoader: " + err)
	return {
		"ok": is_loaded,
		"errors": load_errors,
		"counts": get_counts(),
	}


func _load_json(path: String) -> Dictionary:
	if not FileAccess.file_exists(path):
		load_errors.append("Missing data file: %s" % path)
		return {}
	var text := FileAccess.get_file_as_string(path)
	if text.is_empty():
		load_errors.append("Empty or unreadable data file: %s" % path)
		return {}
	var parser := JSON.new()
	var err := parser.parse(text)
	if err != OK:
		load_errors.append("JSON parse error in %s line %d: %s" % [path, parser.get_error_line(), parser.get_error_message()])
		return {}
	if typeof(parser.data) != TYPE_DICTIONARY:
		load_errors.append("Expected root Dictionary in %s" % path)
		return {}
	return parser.data


func _index_all() -> void:
	districts_by_id.clear()
	locations_by_id.clear()
	npcs_by_id.clear()
	goods_by_id.clear()
	characters_by_id.clear()
	tracks_by_id.clear()
	bodyguards_by_id.clear()

	for d in town.get("districts", []):
		if typeof(d) == TYPE_DICTIONARY and d.has("id"):
			districts_by_id[str(d["id"])] = d
	for loc in town.get("locations", []):
		if typeof(loc) == TYPE_DICTIONARY and loc.has("id"):
			locations_by_id[str(loc["id"])] = loc
	for npc in town.get("npcs", []):
		if typeof(npc) == TYPE_DICTIONARY and npc.has("id"):
			npcs_by_id[str(npc["id"])] = npc
	for good in goods_data.get("goods", []):
		if typeof(good) == TYPE_DICTIONARY and good.has("id"):
			goods_by_id[str(good["id"])] = good
	for ch in cast_data.get("characters", []):
		if typeof(ch) == TYPE_DICTIONARY and ch.has("id"):
			characters_by_id[str(ch["id"])] = ch
	for tr in business_tracks_data.get("tracks", []):
		if typeof(tr) == TYPE_DICTIONARY and tr.has("id"):
			tracks_by_id[str(tr["id"])] = tr
	for bg in bodyguards_data.get("bodyguards", []):
		if typeof(bg) == TYPE_DICTIONARY and bg.has("id"):
			bodyguards_by_id[str(bg["id"])] = bg


func district_line(district_id: String, period: String, day: int) -> String:
	var lines: Array = lore.get("districtAmbience", {}).get(district_id, {}).get(period, [])
	return "" if lines.is_empty() else str(lines[posmod(day - 1, lines.size())])


func board_rumor(day: int, trend: Dictionary, audit_day: bool, local_talk := false) -> String:
	var stories: Array[String] = []
	var category := str(trend.get("category", "none"))
	# The supply glut applies town-wide even though its trend category is "none".
	if float(trend.get("mult", 1.0)) < 1.0:
		category = "all"
	for rumor in lore.get("noticeBoardRumors", []):
		var line := str(rumor.get("text", ""))
		match rumor.get("tag"):
			"audit":
				if audit_day and not local_talk:
					return line
			"market-trend":
				if not local_talk and not audit_day and rumor.get("category") == category:
					return line
			_:
				stories.append(line)
	return "" if stories.is_empty() else stories[posmod(day - 1, stories.size())]


func get_district(district_id: String) -> Dictionary:
	return districts_by_id.get(district_id, {})


func get_location(location_id: String) -> Dictionary:
	return locations_by_id.get(location_id, {})


func get_npc(npc_id: String) -> Dictionary:
	return npcs_by_id.get(npc_id, {})


func get_good(good_id: String) -> Dictionary:
	return goods_by_id.get(good_id, {})


func get_character(character_id: String) -> Dictionary:
	return characters_by_id.get(character_id, {})


func get_business_track(track_id: String) -> Dictionary:
	return tracks_by_id.get(track_id, {})


func get_bodyguard(bodyguard_id: String) -> Dictionary:
	return bodyguards_by_id.get(bodyguard_id, {})


func get_counts() -> Dictionary:
	return {
		"districts": town.get("districts", []).size(),
		"venues": town.get("locations", []).size(),
		"npcs": town.get("npcs", []).size(),
		"goods": goods_data.get("goods", []).size(),
		"cast": cast_data.get("characters", []).size(),
	}


func summary_line() -> String:
	var c := get_counts()
	return "%d districts, %d venues, %d NPCs, %d goods, %d cast" % [
		c["districts"],
		c["venues"],
		c["npcs"],
		c["goods"],
		c["cast"],
	]
