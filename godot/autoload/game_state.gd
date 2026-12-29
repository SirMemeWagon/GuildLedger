extends Node
## Authoritative Godot runtime state for Guild Ledger:
## - Day 1-14 calendar & Daylight/Dusk cycle
## - Gold, trust, bond ranks, pending scenes, and venue unlock gates
## - All town NPC schedules with pending-scene venue overrides
## - Living economy condition, moods, and passing visitors from economy.json

signal state_changed()
signal slot_advanced(cycle: int, day: int, slot: String)
signal day_advanced(cycle: int, day: int)
signal audit_due(cycle: int, due_cents: int)
signal npc_schedule_updated(placements: Array)
signal visitors_updated(visitors: Array)
signal unlocks_changed(unlock_states: Dictionary)

const CYCLE_DAYS := 14
const SLOTS := ["Daylight", "Dusk"]
const TRUST_THRESHOLDS := [0, 2, 5, 9]
const CORE_BOND_IDS := ["orin", "sera", "bram"]
const BOND_RELIEF_PER_RANK_CENTS := 8000
const BOND_RELIEF_CAP_FRAC := 0.15

const CYCLE_1_TRENDS := [
	{"day": 1, "category": "none", "mult": 1.0, "label": "Calm Opening"},
	{"day": 2, "category": "apothecary", "mult": 1.25, "label": "Tonic Surge (+25% Apothecary)"},
	{"day": 3, "category": "smithy", "mult": 1.25, "label": "Patrol Requisition (+25% Smithy)"},
	{"day": 4, "category": "none", "mult": 1.0, "label": "Quiet Market (Tier 2 Vault Opens)"},
	{"day": 5, "category": "curios", "mult": 1.30, "label": "Noble Auction (+30% Curios)"},
	{"day": 6, "category": "apothecary", "mult": 1.25, "label": "Fever Scare (+25% Apothecary)"},
	{"day": 7, "category": "none", "mult": 0.85, "label": "Supply Glut (-15% All)"},
	{"day": 8, "category": "smithy", "mult": 1.25, "label": "Border Muster (+25% Smithy)"},
	{"day": 9, "category": "curios", "mult": 1.30, "label": "Scholar Visit (+30% Curios)"},
	{"day": 10, "category": "apothecary", "mult": 1.25, "label": "Guild Run (+25% Apothecary)"},
	{"day": 11, "category": "none", "mult": 1.0, "label": "Audit Warning: 3 Days Left"},
	{"day": 12, "category": "smithy", "mult": 1.30, "label": "Caravan Guard (+30% Smithy)"},
	{"day": 13, "category": "curios", "mult": 1.35, "label": "Eve Festival (+35% Curios)"},
	{"day": 14, "category": "all", "mult": 1.15, "label": "Audit Rush (+15% All; Dusk = Audit)"},
]

var _loader: Node = null
var initialized: bool = false

var cycle: int = 1
var day: int = 1
var slot_index: int = 0
var slot: String = "Daylight"
var audit_pending: bool = false

var gold_cents: int = 30000
var audit_gross_target_cents: int = 400000

var trust: Dictionary = {
	"orin": 0,
	"sera": 0,
	"bram": 0,
	"tamsin": 0,
	"doran": 0,
}
var seen_scenes: Array[String] = []
var pending_scenes: Dictionary = {} # character_id -> Array[String]

var prosperity: int = 50
var condition_id: String = "steady"
var condition_label: String = "Honest Trade"
var demand_mult: float = 1.0
var treasury_cents: int = 100000
var avg_mood: String = "calm"
var avg_mood_label: String = "Calm"
var daily_visitor_influx_cents: int = 0
var daily_npc_contribution_cents: int = 0
var active_visitors: Array[Dictionary] = []
var npc_placements: Array[Dictionary] = []
var unlock_states: Dictionary = {}
var current_trend: Dictionary = {}

var _rng := RandomNumberGenerator.new()


func _ready() -> void:
	var loader := get_node_or_null("/root/DataLoader")
	if loader != null:
		initialize(loader)


func initialize(loader: Node = null, seed_value: int = 1337) -> void:
	_loader = loader if loader != null else get_node_or_null("/root/DataLoader")
	_rng.seed = seed_value

	cycle = 1
	day = 1
	slot_index = 0
	slot = SLOTS[0]
	audit_pending = false
	gold_cents = 30000
	trust = {"orin": 0, "sera": 0, "bram": 0, "tamsin": 0, "doran": 0}
	seen_scenes.clear()
	pending_scenes.clear()

	var audit_data := _get_audit_data()
	var ft: Dictionary = audit_data.get("financialTarget", {})
	audit_gross_target_cents = int(ft.get("grossTargetBaseCents", 400000))

	var eco_data := _get_economy_data()
	prosperity = int(eco_data.get("startingProsperity", 50))
	treasury_cents = int(eco_data.get("startingTreasuryCents", 100000))

	current_trend = _get_trend_for_day(day)
	_refresh_economy(false)
	_refresh_unlocks()
	_refresh_npc_placements()

	initialized = true
	state_changed.emit()


func advance_slot() -> Dictionary:
	if audit_pending:
		return get_hud_snapshot()

	if slot_index == 0:
		slot_index = 1
		slot = SLOTS[1]
		if day >= CYCLE_DAYS:
			audit_pending = true
			_refresh_unlocks()
			_refresh_npc_placements()
			audit_due.emit(cycle, get_due_audit_cents())
			slot_advanced.emit(cycle, day, slot)
			state_changed.emit()
			return get_hud_snapshot()
	else:
		slot_index = 0
		slot = SLOTS[0]
		day += 1
		current_trend = _get_trend_for_day(day)
		_refresh_economy(true)
		day_advanced.emit(cycle, day)

	_refresh_unlocks()
	_refresh_npc_placements()
	slot_advanced.emit(cycle, day, slot)
	state_changed.emit()
	return get_hud_snapshot()


func get_bond_rank(character_id: String) -> int:
	var val: int = int(trust.get(character_id, 0))
	var rank := 0
	for i in range(1, TRUST_THRESHOLDS.size()):
		if val >= int(TRUST_THRESHOLDS[i]):
			rank = i
	return rank


func add_trust(character_id: String, amount: int) -> int:
	var prev_rank := get_bond_rank(character_id)
	trust[character_id] = maxi(0, int(trust.get(character_id, 0)) + amount)
	var new_rank := get_bond_rank(character_id)

	if new_rank > prev_rank:
		_queue_scenes_for_character(character_id, prev_rank, new_rank)

	_refresh_unlocks()
	_refresh_npc_placements()
	state_changed.emit()
	return new_rank


func mark_scene_seen(character_id: String, scene_id: String) -> void:
	if not seen_scenes.has(scene_id):
		seen_scenes.append(scene_id)
	if pending_scenes.has(character_id):
		var list: Array = pending_scenes[character_id]
		list.erase(scene_id)
		pending_scenes[character_id] = list
	_refresh_npc_placements()
	state_changed.emit()


func get_pending_scene_id(character_id: String) -> String:
	var list: Array = pending_scenes.get(character_id, [])
	return str(list[0]) if not list.is_empty() else ""


func is_location_unlocked(location_id: String) -> bool:
	return bool(unlock_states.get(location_id, true))


func get_due_audit_cents() -> int:
	var total_ranks := 0
	for cid in CORE_BOND_IDS:
		total_ranks += get_bond_rank(cid)
	var max_relief := int(floor(float(audit_gross_target_cents) * BOND_RELIEF_CAP_FRAC))
	var relief := mini(total_ranks * BOND_RELIEF_PER_RANK_CENTS, max_relief)
	return maxi(0, audit_gross_target_cents - relief)


func get_deadline_warning() -> Dictionary:
	var days_left := CYCLE_DAYS - day
	if days_left <= 0:
		return {"level": "seal", "message": "Audit Tonight at Dusk."}
	if days_left == 1:
		return {"level": "crimson", "message": "Final full day before Audit."}
	if days_left == 3:
		return {"level": "amber", "message": "Audit in 3 days."}
	return {}


func get_all_npc_placements() -> Array[Dictionary]:
	return npc_placements.duplicate(true)


func get_npc_placement(npc_id: String) -> Dictionary:
	for p in npc_placements:
		if str(p.get("npcId", "")) == npc_id:
			return p.duplicate(true)
	return {}


func get_hud_snapshot() -> Dictionary:
	return {
		"cycle": cycle,
		"day": day,
		"cycle_days": CYCLE_DAYS,
		"slot": slot,
		"gold_cents": gold_cents,
		"gold_text": format_gold_cents(gold_cents),
		"audit_target_cents": audit_gross_target_cents,
		"audit_due_cents": get_due_audit_cents(),
		"audit_target_text": format_whole_gold(audit_gross_target_cents),
		"audit_due_text": format_whole_gold(get_due_audit_cents()),
		"trend": current_trend.duplicate(true),
		"warning": get_deadline_warning(),
		"prosperity": prosperity,
		"condition_id": condition_id,
		"condition_label": condition_label,
		"demand_mult": demand_mult,
		"treasury_cents": treasury_cents,
		"avg_mood": avg_mood,
		"avg_mood_label": avg_mood_label,
		"visitor_count": active_visitors.size(),
		"daily_visitor_influx_cents": daily_visitor_influx_cents,
		"daily_npc_contribution_cents": daily_npc_contribution_cents,
		"audit_pending": audit_pending,
	}


static func format_gold_cents(cents: int) -> String:
	var sign_prefix := "-" if cents < 0 else ""
	var abs_c := absi(cents)
	return "%s%d.%02dg" % [sign_prefix, abs_c / 100, abs_c % 100]


static func format_whole_gold(cents: int) -> String:
	var whole := int(round(float(cents) / 100.0))
	var s := str(whole)
	var out := ""
	var count := 0
	for i in range(s.length() - 1, -1, -1):
		if count > 0 and count % 3 == 0:
			out = "," + out
		out = s[i] + out
		count += 1
	return out + "g"


func _get_town_data() -> Dictionary:
	return _loader.get("town") if _loader != null and "town" in _loader else {}


func _get_cast_data() -> Dictionary:
	return _loader.get("cast_data") if _loader != null and "cast_data" in _loader else {}


func _get_economy_data() -> Dictionary:
	return _loader.get("economy") if _loader != null and "economy" in _loader else {}


func _get_audit_data() -> Dictionary:
	return _loader.get("audit_cycle_1") if _loader != null and "audit_cycle_1" in _loader else {}


func _get_trend_for_day(d: int) -> Dictionary:
	var idx := (d - 1) % CYCLE_1_TRENDS.size()
	return CYCLE_1_TRENDS[idx].duplicate(true)


func _queue_scenes_for_character(character_id: String, prev_rank: int, new_rank: int) -> void:
	var cast_dict := _get_cast_data()
	for ch in cast_dict.get("characters", []):
		if str(ch.get("id", "")) != character_id:
			continue
		var list: Array = pending_scenes.get(character_id, [])
		var scenes: Array = ch.get("scenes", [])
		for i in range(scenes.size()):
			var sc: Dictionary = scenes[i]
			var trigger_rank: int = int(sc.get("triggerRank", i + 1))
			var sid := str(sc.get("id", ""))
			if trigger_rank > prev_rank and trigger_rank <= new_rank:
				if not seen_scenes.has(sid) and not list.has(sid):
					list.append(sid)
		pending_scenes[character_id] = list
		return


func _refresh_unlocks() -> void:
	unlock_states.clear()
	var town_dict := _get_town_data()
	for loc in town_dict.get("locations", []):
		var loc_id := str(loc.get("id", ""))
		var rule = loc.get("unlock", null)
		var unlocked := true
		if typeof(rule) == TYPE_DICTIONARY:
			var utype := str(rule.get("type", ""))
			if utype == "tier2":
				unlocked = cycle > 1 or day >= 4 or get_bond_rank("orin") >= 1
			elif utype == "bondRank":
				var cid := str(rule.get("characterId", ""))
				unlocked = get_bond_rank(cid) >= int(rule.get("minRank", 1))
			elif utype == "day":
				unlocked = cycle > 1 or day >= int(rule.get("minDay", 1))
		unlock_states[loc_id] = unlocked
	unlocks_changed.emit(unlock_states.duplicate(true))


func _refresh_npc_placements() -> void:
	npc_placements.clear()
	var town_dict := _get_town_data()
	var locs_by_id: Dictionary = {}
	for loc in town_dict.get("locations", []):
		locs_by_id[str(loc.get("id", ""))] = loc

	for npc in town_dict.get("npcs", []):
		var npc_id := str(npc.get("id", ""))
		var kind := str(npc.get("kind", "resident"))
		var schedule: Dictionary = npc.get("schedule", {})
		var home_id := str(npc.get("homeLocationId", ""))
		var target_id := str(schedule.get(slot, home_id))
		var pending_sid := ""

		if kind == "confidant":
			var cid := str(npc.get("castId", npc_id))
			pending_sid = get_pending_scene_id(cid)
			if not pending_sid.is_empty():
				var overrides: Dictionary = npc.get("sceneOverrides", {})
				if overrides.has(pending_sid):
					var override_id := str(overrides[pending_sid])
					if is_location_unlocked(override_id):
						target_id = override_id

		if not is_location_unlocked(target_id):
			target_id = home_id

		var loc_dict: Dictionary = locs_by_id.get(target_id, {})
		npc_placements.append({
			"npcId": npc_id,
			"name": str(npc.get("name", npc_id)),
			"title": str(npc.get("title", "")),
			"kind": kind,
			"role": str(npc.get("role", kind)),
			"locationId": target_id,
			"districtId": str(loc_dict.get("districtId", "")),
			"slot": slot,
			"pendingSceneId": pending_sid,
			"idleLine": str(npc.get("idleLine", "")),
		})

	npc_schedule_updated.emit(npc_placements.duplicate(true))


func _refresh_economy(advance_prosperity: bool) -> void:
	var eco_data := _get_economy_data()
	if eco_data.is_empty():
		return

	var contribs: Array = eco_data.get("contributions", [])
	var total_circ := 0
	var total_p_delta := 0
	for c in contribs:
		var cid := str(c.get("npcId", ""))
		var rank := get_bond_rank(cid) if str(c.get("kind", "resident")) == "confidant" else 0
		total_circ += int(c.get("baseCirculationCents", 0)) + int(c.get("perRankCirculationCents", 0)) * rank
		total_p_delta += int(c.get("baseProsperityDelta", 0)) + int(c.get("perRankProsperityDelta", 0)) * rank

	if advance_prosperity:
		var trend_mult := float(current_trend.get("mult", 1.0))
		var delta := mini(4, total_p_delta / 3)
		if trend_mult > 1.0:
			delta += 2
		elif trend_mult < 1.0:
			delta -= 4
		prosperity = clampi(prosperity + delta, 0, 100)

	var cond := _resolve_condition(eco_data.get("conditions", []), prosperity)
	condition_id = str(cond.get("id", "steady"))
	condition_label = str(cond.get("label", "Honest Trade"))
	demand_mult = float(cond.get("demandMult", 1.0))

	var mood_score := prosperity
	var t_mult := float(current_trend.get("mult", 1.0))
	if t_mult > 1.0:
		mood_score += 5
	elif t_mult < 1.0:
		mood_score -= 6
	var mood := _resolve_mood(eco_data.get("moods", []), mood_score)
	avg_mood = str(mood.get("id", "calm"))
	avg_mood_label = str(mood.get("label", "Calm"))

	# Spawn deterministic passing visitors from economy.json archetypes.
	_rng.seed = cycle * 1009 + day * 97
	var archetypes: Array = eco_data.get("visitorArchetypes", [])
	var visitor_count := clampi(2 + int(cond.get("visitorCountMod", 0)), 1, 5)
	active_visitors.clear()
	daily_visitor_influx_cents = 0

	if not archetypes.is_empty():
		for i in range(visitor_count):
			var arch: Dictionary = archetypes[_rng.randi_range(0, archetypes.size() - 1)]
			var names: Array = arch.get("names", [arch.get("label", "Traveler")])
			var influx_range: Array = arch.get("townInfluxRangeCents", [5000, 9000])
			var budget_range: Array = arch.get("budgetRangeCents", [10000, 18000])
			var influx := _rng.randi_range(int(influx_range[0]), int(influx_range[1]))
			var budget := _rng.randi_range(int(budget_range[0]), int(budget_range[1]))
			daily_visitor_influx_cents += influx
			active_visitors.append({
				"id": "visitor-c%d-d%d-%d" % [cycle, day, i + 1],
				"archetypeId": str(arch.get("id", "traveler")),
				"label": str(arch.get("label", "Traveler")),
				"name": str(names[_rng.randi_range(0, names.size() - 1)]),
				"entryDistrictId": str(arch.get("entryDistrictId", "guild-square")),
				"favoriteCategory": str(arch.get("favoriteCategory", "curios")),
				"budgetCents": budget,
				"townInfluxCents": influx,
			})

	daily_npc_contribution_cents = total_circ
	treasury_cents += daily_visitor_influx_cents + daily_npc_contribution_cents
	visitors_updated.emit(active_visitors.duplicate(true))


func _resolve_condition(conditions: Array, score: int) -> Dictionary:
	var best: Dictionary = {}
	for c in conditions:
		if score >= int(c.get("minProsperity", 0)):
			best = c
	return best


func _resolve_mood(moods: Array, score: int) -> Dictionary:
	var clamped := clampi(score, 0, 100)
	var best: Dictionary = {}
	for m in moods:
		if clamped >= int(m.get("minScore", 0)):
			best = m
	return best
