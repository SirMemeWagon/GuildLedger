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
signal action_resolved(result: Dictionary)
signal audit_resolved(result: Dictionary)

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
var starting_gold_cents: int = 30000
var audit_gross_target_cents: int = 400000

var inventory: Dictionary = {} # good_id -> qty
var gross_sales_cents: int = 0
var sold_categories: Dictionary = {} # category -> units sold
var ledger: Array[Dictionary] = [] # reconciled cash movements
var active_track_id: String = "tailoring"
var hired_bodyguard_id: String = ""
var bond_visits_today: Dictionary = {} # character_id -> day
var probation_active: bool = false
var final_notice: bool = false
var bram_grace_used: bool = false
var surcharge_mult: float = 1.0
var carried_debt_cents: int = 0
var prestige: int = 0
var audit_resolved_this_cycle: bool = false
var game_over: bool = false
var last_audit_result: Dictionary = {}
var action_log: Array[Dictionary] = []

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
	starting_gold_cents = 30000
	inventory = {
		"herb-tonic": 1,
		"iron-dagger": 1,
	}
	gross_sales_cents = 0
	sold_categories.clear()
	ledger.clear()
	active_track_id = "tailoring"
	hired_bodyguard_id = ""
	bond_visits_today.clear()
	probation_active = false
	final_notice = false
	bram_grace_used = false
	surcharge_mult = 1.0
	carried_debt_cents = 0
	prestige = 0
	audit_resolved_this_cycle = false
	game_over = false
	last_audit_result.clear()
	action_log.clear()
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
	if game_over or audit_pending or audit_resolved_this_cycle:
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
	var raw_gross := float(audit_gross_target_cents) * pow(1.90, float(cycle - 1))
	var base_target := int(round(raw_gross / 5000.0)) * 5000
	var gross_target := base_target if absf(surcharge_mult - 1.0) < 0.0001 else int(round(float(base_target) * surcharge_mult))
	var total_ranks := 0
	for cid in CORE_BOND_IDS:
		total_ranks += get_bond_rank(cid)
	var cap_pct := int(round(BOND_RELIEF_CAP_FRAC * 100.0))
	var max_relief := ((gross_target / 100) * cap_pct / 100) * 100
	var relief := mini(total_ranks * BOND_RELIEF_PER_RANK_CENTS, max_relief)
	return maxi(0, gross_target - relief) + carried_debt_cents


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


func _board_line(local_talk := false) -> String:
	if _loader == null or not _loader.has_method("board_rumor"):
		return ""
	return _loader.call("board_rumor", day, current_trend, day == CYCLE_DAYS, local_talk)


func get_hud_snapshot() -> Dictionary:
	return {
		"cycle": cycle,
		"day": day,
		"cycle_days": CYCLE_DAYS,
		"slot": slot,
		"gold_cents": gold_cents,
		"gold_text": format_gold_cents(gold_cents),
		"gross_sales_cents": gross_sales_cents,
		"stock_units": get_total_stock_units(),
		"active_track_id": active_track_id,
		"hired_bodyguard_id": hired_bodyguard_id,
		"ledger_reconciled": is_ledger_reconciled(),
		"probation_active": probation_active,
		"final_notice": final_notice,
		"surcharge_mult": surcharge_mult,
		"carried_debt_cents": carried_debt_cents,
		"prestige": prestige,
		"audit_resolved": audit_resolved_this_cycle,
		"game_over": game_over,
		"audit_target_cents": audit_gross_target_cents,
		"audit_due_cents": get_due_audit_cents(),
		"audit_target_text": format_whole_gold(audit_gross_target_cents),
		"audit_due_text": format_whole_gold(get_due_audit_cents()),
		"trend": current_trend.duplicate(true),
		"board_line": _board_line(),
		"dawn_line": _loader.call("district_line", "guild-square", "Dawn", day) if slot == "Daylight" and _loader != null and _loader.has_method("district_line") else "",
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


# --- Reconciled Vertical-Slice Actions ---

func _record_ledger(kind: String, delta_cents: int, note: String) -> Dictionary:
	gold_cents += delta_cents
	var entry := {
		"id": ledger.size() + 1,
		"cycle": cycle,
		"day": day,
		"slot": slot,
		"kind": kind,
		"delta_cents": delta_cents,
		"balance_after_cents": gold_cents,
		"note": note,
	}
	ledger.append(entry)
	return entry


func get_ledger_balance_cents() -> int:
	var total := starting_gold_cents
	for entry in ledger:
		total += int(entry.get("delta_cents", 0))
	return total


func is_ledger_reconciled() -> bool:
	return get_ledger_balance_cents() == gold_cents


func get_stock_qty(good_id: String) -> int:
	return int(inventory.get(good_id, 0))


func get_total_stock_units() -> int:
	var total := 0
	for gid in inventory.keys():
		total += maxi(0, int(inventory[gid]))
	return total


func _get_goods_data() -> Dictionary:
	return _loader.get("goods_data") if _loader != null and "goods_data" in _loader else {}


func _get_good(good_id: String) -> Dictionary:
	if _loader != null and _loader.has_method("get_good"):
		return _loader.call("get_good", good_id)
	for g in _get_goods_data().get("goods", []):
		if str(g.get("id", "")) == good_id:
			return g
	return {}


func _get_track(track_id: String) -> Dictionary:
	if _loader != null and _loader.has_method("get_business_track"):
		return _loader.call("get_business_track", track_id)
	return {}


func get_business_track_modifiers() -> Dictionary:
	var tr := _get_track(active_track_id)
	return tr.get("modifiers", {})


func set_business_track(track_id: String, charge_switch_fee: bool = false) -> Dictionary:
	if game_over:
		return _finish_action({"ok": false, "action": "TRACK", "title": "Charter Revoked", "message": "Cannot change trade after Guild Audit failure."})
	if audit_pending:
		return _finish_action({"ok": false, "action": "TRACK", "title": "Audit Pending", "message": "Cannot change trade while the Guild Audit is pending."})
	if audit_resolved_this_cycle:
		return _finish_action({"ok": false, "action": "TRACK", "title": "Cycle Complete", "message": "Start the next cycle before changing trade."})
	var tr := _get_track(track_id)
	if tr.is_empty():
		return _finish_action({"ok": false, "action": "TRACK", "title": "Unknown Track", "message": "Business track '%s' not found." % track_id})
	var fee := int(tr.get("switchCostCents", 0)) if charge_switch_fee and track_id != active_track_id else 0
	if fee > gold_cents:
		return _finish_action({"ok": false, "action": "TRACK", "title": "Insufficient Gold", "message": "Need %s to switch to %s." % [format_gold_cents(fee), str(tr.get("name", track_id))]})
	active_track_id = track_id
	if fee > 0:
		_record_ledger("TRACK_SWITCH", -fee, "Switched business track to %s" % track_id)
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "TRACK",
		"track_id": track_id,
		"fee_cents": fee,
		"title": "Track: %s" % str(tr.get("name", track_id)),
		"message": "Active track set to %s." % str(tr.get("guildTitle", track_id)),
	})


func _get_bodyguard(bodyguard_id: String) -> Dictionary:
	if _loader != null and _loader.has_method("get_bodyguard"):
		return _loader.call("get_bodyguard", bodyguard_id)
	return {}


func get_wholesale_price_cents(good_id: String) -> int:
	var good := _get_good(good_id)
	if good.is_empty():
		return 0
	var goods_root := _get_goods_data()
	var base_cents := int(good.get("baseCents", 0))
	var ratio := float(good.get("wholesaleRatio", goods_root.get("defaultWholesaleRatio", 0.82)))
	# Match src/shop/counter.mjs: apply Bram R1 ratio cap BEFORE adding track delta.
	if get_bond_rank("bram") >= 1:
		var bram_ratio := float(goods_root.get("bramR1WholesaleRatio", 0.72))
		ratio = minf(ratio, bram_ratio)
	var mods := get_business_track_modifiers()
	ratio += float(mods.get("wholesaleRatioDelta", 0.0))
	ratio = clampf(ratio, 0.45, 1.15)
	return int(round(float(base_cents) * ratio))


func _pick_default_wholesale_good() -> String:
	var goods_list: Array = _get_goods_data().get("goods", [])
	# Prefer a stocked-out category item first so Audit assortment stays balanced.
	for pref_id in ["herb-tonic", "iron-dagger", "copper-reliquary", "scrap-tonic"]:
		if get_stock_qty(pref_id) == 0 and not _get_good(pref_id).is_empty():
			var cost := get_wholesale_price_cents(pref_id)
			if cost > 0 and cost <= gold_cents:
				return pref_id
	for g in goods_list:
		var gid := str(g.get("id", ""))
		var cost := get_wholesale_price_cents(gid)
		if cost > 0 and cost <= gold_cents:
			return gid
	return "scrap-tonic" if not _get_good("scrap-tonic").is_empty() else "herb-tonic"


func buy_wholesale(good_id: String = "", qty: int = 1) -> Dictionary:
	if qty <= 0:
		return _finish_action({"ok": false, "action": "WHOLESALE", "title": "Invalid Quantity", "message": "Quantity must be at least 1."})
	var gid := good_id if not good_id.is_empty() else _pick_default_wholesale_good()
	var good := _get_good(gid)
	if good.is_empty():
		return _finish_action({"ok": false, "action": "WHOLESALE", "title": "Unknown Good", "message": "No catalog entry for '%s'." % gid})

	var unit_cost := get_wholesale_price_cents(gid)
	var total_cost := unit_cost * qty
	if total_cost > gold_cents:
		return _finish_action({
			"ok": false,
			"action": "WHOLESALE",
			"good_id": gid,
			"cost_cents": total_cost,
			"title": "Wholesale Blocked",
			"message": "Need %s to buy %dx %s (have %s)." % [format_gold_cents(total_cost), qty, str(good.get("name", gid)), format_gold_cents(gold_cents)],
		})

	inventory[gid] = get_stock_qty(gid) + qty
	_record_ledger("WHOLESALE", -total_cost, "Bought %dx %s" % [qty, gid])
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "WHOLESALE",
		"good_id": gid,
		"qty": qty,
		"unit_cost_cents": unit_cost,
		"total_cost_cents": total_cost,
		"bram_discount_applied": get_bond_rank("bram") >= 1,
		"track_id": active_track_id,
		"title": "Wholesale Purchase",
		"message": "Bought %dx %s for %s (%s each). Balance: %s." % [
			qty,
			str(good.get("name", gid)),
			format_gold_cents(total_cost),
			format_gold_cents(unit_cost),
			format_gold_cents(gold_cents),
		],
	})


func _pick_default_sell_good() -> String:
	for gid in inventory.keys():
		if int(inventory[gid]) > 0:
			return str(gid)
	return ""


func sell_counter_item(good_id: String = "", price_stance: String = "standard") -> Dictionary:
	var gid := good_id if not good_id.is_empty() else _pick_default_sell_good()
	if gid.is_empty() or get_stock_qty(gid) <= 0:
		return _finish_action({
			"ok": false,
			"action": "COUNTER",
			"title": "Empty Shelf",
			"message": "No stock available to sell. Visit Wholesale or Delve first.",
		})
	var good := _get_good(gid)
	if good.is_empty():
		return _finish_action({"ok": false, "action": "COUNTER", "title": "Unknown Good", "message": "Cannot price unknown good '%s'." % gid})

	var cat := str(good.get("category", "curios"))
	var sale_cents := get_counter_price_cents(gid, price_stance)
	inventory[gid] = get_stock_qty(gid) - 1
	gross_sales_cents += sale_cents
	sold_categories[cat] = int(sold_categories.get(cat, 0)) + 1
	_record_ledger("SALE", sale_cents, "Sold 1x %s (%s)" % [gid, price_stance])
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "COUNTER",
		"good_id": gid,
		"category": cat,
		"price_stance": price_stance,
		"sale_cents": sale_cents,
		"title": "Counter Sale",
		"message": "Sold 1x %s for %s. Gold: %s (Audit gross: %s)." % [
			str(good.get("name", gid)),
			format_gold_cents(sale_cents),
			format_gold_cents(gold_cents),
			format_gold_cents(gross_sales_cents),
		],
	})


func get_counter_price_cents(gid: String, price_stance: String = "standard") -> int:
	var good := _get_good(gid)
	if good.is_empty():
		return 0
	var cat := str(good.get("category", "curios"))
	var base_cents := int(good.get("baseCents", 0))
	var stances: Dictionary = _get_goods_data().get("pricingStances", {})
	var stance_dict: Dictionary = stances.get(price_stance, {"mult": 1.2})
	var mult := float(stance_dict.get("mult", 1.2))

	var trend_cat := str(current_trend.get("category", "none"))
	if trend_cat == "all" or trend_cat == cat:
		mult *= float(current_trend.get("mult", 1.0))

	var mods := get_business_track_modifiers()
	mult *= float(mods.get("valuationMult", 1.0))
	var cat_mults: Dictionary = mods.get("categoryValuationMult", {})
	if cat_mults.has(cat):
		mult *= float(cat_mults[cat])
	if get_bond_rank("sera") >= 2:
		mult *= 1.10

	return maxi(100, int(round(float(base_cents) * mult)))


func hire_bodyguard(bodyguard_id: String = "copper-escort") -> Dictionary:
	if game_over:
		return _finish_action({"ok": false, "action": "BODYGUARD", "title": "Charter Revoked", "message": "Cannot hire an escort after Guild Audit failure."})
	if audit_pending:
		return _finish_action({"ok": false, "action": "BODYGUARD", "title": "Audit Pending", "message": "Cannot hire an escort while the Guild Audit is pending."})
	if audit_resolved_this_cycle:
		return _finish_action({"ok": false, "action": "BODYGUARD", "title": "Cycle Complete", "message": "Start the next cycle before hiring an escort."})
	if not hired_bodyguard_id.is_empty():
		return _finish_action({
			"ok": false,
			"action": "BODYGUARD",
			"bodyguard_id": hired_bodyguard_id,
			"title": "Contract Active",
			"message": "Bodyguard '%s' is already contracted for your next delve." % hired_bodyguard_id,
		})
	var bg := _get_bodyguard(bodyguard_id)
	if bg.is_empty():
		return _finish_action({"ok": false, "action": "BODYGUARD", "title": "Unknown Escort", "message": "Bodyguard '%s' not found." % bodyguard_id})
	var fee := int(bg.get("feeCents", 0))
	if fee > gold_cents:
		return _finish_action({
			"ok": false,
			"action": "BODYGUARD",
			"bodyguard_id": bodyguard_id,
			"fee_cents": fee,
			"title": "Cannot Hire Escort",
			"message": "Need %s to hire %s." % [format_gold_cents(fee), str(bg.get("name", bodyguard_id))],
		})
	hired_bodyguard_id = bodyguard_id
	_record_ledger("BODYGUARD", -fee, "Hired %s" % bodyguard_id)
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "BODYGUARD",
		"bodyguard_id": bodyguard_id,
		"fee_cents": fee,
		"title": "Escort Contracted",
		"message": "Hired %s for %s (single-use delve contract)." % [str(bg.get("name", bodyguard_id)), format_gold_cents(fee)],
	})


func run_delve(mode: String = "avoid", tier: int = 1, bodyguard_id: String = "") -> Dictionary:
	var active_bg_id := hired_bodyguard_id
	if mode == "bodyguard" and active_bg_id.is_empty():
		var hire_id := bodyguard_id if not bodyguard_id.is_empty() else ("shieldbearer" if tier >= 2 else "copper-escort")
		var hire_res := hire_bodyguard(hire_id)
		if not bool(hire_res.get("ok", false)):
			return hire_res
		active_bg_id = hired_bodyguard_id

	var bg := _get_bodyguard(active_bg_id) if not active_bg_id.is_empty() else {}
	var mods := get_business_track_modifiers()
	var hazard_chance := 0.35 if tier == 1 else 0.50
	if mode == "fight":
		hazard_chance *= 0.70
	elif mode == "avoid":
		hazard_chance *= 0.90
	if not bg.is_empty():
		hazard_chance *= float(bg.get("hazardChanceMult", 1.0))
	if get_bond_rank("tamsin") >= 1:
		hazard_chance *= 0.75
	hazard_chance = clampf(hazard_chance + float(mods.get("delveHazardDelta", 0.0)), 0.05, 0.90)

	var roll := _rng.randf()
	var hazard_hit := roll < hazard_chance
	var loot_id := "copper-reliquary" if tier >= 2 else "scrap-tonic"
	if mode == "fight" and not hazard_hit:
		loot_id = "sunbloom-elixir" if not _get_good("sunbloom-elixir").is_empty() else "iron-dagger"
	if not bg.is_empty() and bool(bg.get("guaranteesRare", false)):
		loot_id = "copper-reliquary"
	elif not hazard_hit and tier >= 1 and _rng.randf() < (0.25 + float(mods.get("rareFindDelta", 0.0))):
		loot_id = "copper-reliquary"

	var penalty_cents := 0
	if hazard_hit:
		penalty_cents = mini(gold_cents, 1500 if tier == 1 else 3000)
		if penalty_cents > 0:
			_record_ledger("DELVE_HAZARD", -penalty_cents, "Delve hazard (%s, tier %d)" % [mode, tier])

	if not _get_good(loot_id).is_empty():
		inventory[loot_id] = get_stock_qty(loot_id) + 1

	var consumed_bg := active_bg_id
	hired_bodyguard_id = "" # single-use contract consumed
	state_changed.emit()

	var loot_name := str(_get_good(loot_id).get("name", loot_id))
	var msg := "Delve (%s, T%d) recovered 1x %s." % [mode, tier, loot_name]
	if penalty_cents > 0:
		msg += " Hazard cost %s." % format_gold_cents(penalty_cents)
	if not consumed_bg.is_empty():
		msg += " Bodyguard contract consumed."
	return _finish_action({
		"ok": true,
		"action": "DELVE",
		"mode": mode,
		"tier": tier,
		"loot_id": loot_id,
		"hazard_hit": hazard_hit,
		"penalty_cents": penalty_cents,
		"consumed_bodyguard_id": consumed_bg,
		"title": "Dungeon Delve",
		"message": msg,
	})


func _find_confidant_at_venue(venue_id: String) -> String:
	for p in npc_placements:
		if str(p.get("kind", "")) == "confidant" and str(p.get("locationId", "")) == venue_id:
			return str(p.get("npcId", ""))
	if venue_id == "coffee-stall":
		return "sera"
	if venue_id == "quartermaster-bench" or venue_id == "cellar-gate" or venue_id == "vault-landing":
		return "orin"
	if venue_id == "high-ward-parlor" or venue_id == "ashcroft-house":
		return "bram"
	if venue_id == "customs-gate" or venue_id == "wagon-yard":
		return "doran"
	return "orin"


func visit_confidant(character_id: String = "", venue_id: String = "") -> Dictionary:
	var cid := character_id if not character_id.is_empty() else _find_confidant_at_venue(venue_id)
	if not trust.has(cid):
		return _finish_action({"ok": false, "action": "BOND", "title": "No Confidant", "message": "No bond track found for '%s'." % cid})

	var mods := get_business_track_modifiers()
	var gain := maxi(1, int(round(2.0 * float(mods.get("bondGainMult", 1.0)))))
	var prev_rank := get_bond_rank(cid)
	var new_rank := add_trust(cid, gain)
	bond_visits_today[cid] = day
	var pending_sid := get_pending_scene_id(cid)
	if not pending_sid.is_empty():
		mark_scene_seen(cid, pending_sid)

	var msg := "Spent time with %s (+%d trust, Rank %d)." % [cid.capitalize(), gain, new_rank]
	if new_rank > prev_rank:
		msg += " Rank up!"
	if not pending_sid.is_empty():
		msg += " Experienced scene %s." % pending_sid
	return _finish_action({
		"ok": true,
		"action": "BOND",
		"character_id": cid,
		"trust_gain": gain,
		"new_rank": new_rank,
		"scene_seen": pending_sid,
		"title": "Confidant Visit",
		"message": msg,
	})


func read_notice_board() -> Dictionary:
	var next_trend := _get_trend_for_day(mini(CYCLE_DAYS, day + 1))
	return _finish_action({
		"ok": true,
		"action": "NOTICE_BOARD",
		"current_trend": current_trend.duplicate(true),
		"next_trend": next_trend,
		"title": "Market Trend Board",
		"message": "%s\nToday: %s. Tomorrow: %s. Town mood: %s (%d)." % [
			_board_line(),
			str(current_trend.get("label", "Calm")),
			str(next_trend.get("label", "Unknown")),
			avg_mood_label,
			prosperity,
		],
	})


func gather_rumors(venue_id: String = "") -> Dictionary:
	var next_trend := _get_trend_for_day(mini(CYCLE_DAYS, day + 1))
	var hint := "Next shift trend hints at %s." % str(next_trend.get("label", "calm trade"))
	if not is_location_unlocked("vault-landing"):
		hint += " Orin R1 or Day 4 unseals the Sunken Vault."
	elif not is_location_unlocked("ashcroft-house"):
		hint += " Bram R2 opens Ashcroft Library."
	return _finish_action({
		"ok": true,
		"action": "RUMOR",
		"venue_id": venue_id,
		"title": "Bramblewick Rumors",
		"message": (_board_line(true) + "\n" + hint).strip_edges(),
	})


func trade_consignment(venue_id: String = "") -> Dictionary:
	var commission_cents := 2500
	_record_ledger("CONSIGNMENT", commission_cents, "Caravan consignment fee (%s)" % venue_id)
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "CONSIGNMENT",
		"commission_cents": commission_cents,
		"title": "Caravan Consignment",
		"message": "Brokered a passing crate for +%s commission. Gold: %s." % [
			format_gold_cents(commission_cents),
			format_gold_cents(gold_cents),
		],
	})


func _check_stock_assortment() -> Dictionary:
	var audit_data := _get_audit_data()
	var req: Dictionary = audit_data.get("stockRequirement", {})
	var required_cats: Array = req.get("requiredCategories", ["apothecary", "smithy", "curios"])
	var min_base := int(req.get("minBaseValueCents", 26000))
	var shelf_cats: Dictionary = {}
	var shelf_base := 0
	for gid in inventory.keys():
		var q := int(inventory[gid])
		if q <= 0:
			continue
		var g := _get_good(str(gid))
		if g.is_empty():
			continue
		var c := str(g.get("category", ""))
		shelf_cats[c] = int(shelf_cats.get(c, 0)) + q
		shelf_base += int(g.get("baseCents", 0)) * q

	var has_all_shelf := true
	var has_all_sold := true
	for raw_cat in required_cats:
		var c := str(raw_cat)
		if int(shelf_cats.get(c, 0)) < 1:
			has_all_shelf = false
		if int(sold_categories.get(c, 0)) < 1:
			has_all_sold = false
	if has_all_shelf and shelf_base >= min_base:
		return {"status": "fullDisplayBonus", "shelf_base_cents": shelf_base, "rebate_cents": 10000}
	if has_all_sold:
		return {"status": "proofOfTradePass", "shelf_base_cents": shelf_base, "rebate_cents": 0}
	return {"status": "unbalancedLedgerWarning", "shelf_base_cents": shelf_base, "rebate_cents": 0}


func _ceil_percent_cents(cents: int, multiplier: float) -> int:
	var basis_points := int(round(multiplier * 100.0))
	return int(ceil(float(cents * basis_points) / 100.0))


func compute_stock_pawn_value_cents(pawn_rate: float = 0.50) -> int:
	var total := 0
	for gid in inventory.keys():
		var qty := int(inventory[gid])
		if qty <= 0:
			continue
		var g := _get_good(str(gid))
		if g.is_empty():
			continue
		var unit_pawn := int(floor(float(int(g.get("baseCents", 0))) * pawn_rate))
		total += unit_pawn * qty
	return total


func _pawn_stock_for_shortfall(shortfall_cents: int, pawn_rate: float = 0.50) -> Dictionary:
	var pawned_items: Array[Dictionary] = []
	var pawned_total := 0
	var remaining := shortfall_cents
	if remaining <= 0:
		return {"pawned_items": pawned_items, "pawned_total_cents": 0}

	var goods_list: Array = _get_goods_data().get("goods", []).duplicate()
	goods_list.sort_custom(func(a: Dictionary, b: Dictionary) -> bool:
		var ba := int(a.get("baseCents", 0))
		var bb := int(b.get("baseCents", 0))
		if ba != bb:
			return ba < bb
		return str(a.get("id", "")) < str(b.get("id", ""))
	)

	for good in goods_list:
		if remaining <= 0:
			break
		var gid := str(good.get("id", ""))
		var available := get_stock_qty(gid)
		if available <= 0:
			continue
		var unit_pawn := int(floor(float(int(good.get("baseCents", 0))) * pawn_rate))
		if unit_pawn <= 0:
			continue
		var needed_qty := int(ceil(float(remaining) / float(unit_pawn)))
		var qty_to_pawn := mini(available, needed_qty)
		var total_pawn := unit_pawn * qty_to_pawn
		inventory[gid] = available - qty_to_pawn
		pawned_total += total_pawn
		remaining -= total_pawn
		_record_ledger("AUDIT_PAWN", total_pawn, "Emergency Audit pawn: %dx %s" % [qty_to_pawn, gid])
		pawned_items.append({
			"good_id": gid,
			"name": str(good.get("name", gid)),
			"qty": qty_to_pawn,
			"unit_pawn_cents": unit_pawn,
			"total_pawn_cents": total_pawn,
		})

	return {"pawned_items": pawned_items, "pawned_total_cents": pawned_total}


func start_next_cycle() -> Dictionary:
	if game_over:
		return _finish_action({
			"ok": false,
			"action": "CYCLE",
			"title": "Charter Revoked",
			"message": "Cannot start next cycle after Guild Audit failure.",
		})
	if not audit_resolved_this_cycle:
		return _finish_action({
			"ok": false,
			"action": "CYCLE",
			"title": "Cycle In Progress",
			"message": "Complete the Day 14 Dusk Audit before advancing cycles.",
		})
	cycle += 1
	day = 1
	slot_index = 0
	slot = SLOTS[0]
	audit_pending = false
	audit_resolved_this_cycle = false
	current_trend = _get_trend_for_day(day)
	_refresh_economy(false)
	_refresh_unlocks()
	_refresh_npc_placements()
	state_changed.emit()
	return _finish_action({
		"ok": true,
		"action": "CYCLE",
		"cycle": cycle,
		"title": "Cycle %d Begun" % cycle,
		"message": "Entered Cycle %d Day 1 Daylight." % cycle,
	})


func evaluate_audit() -> Dictionary:
	if game_over:
		return _finish_action({
			"ok": false,
			"action": "AUDIT",
			"title": "Charter Revoked",
			"message": "Audit already failed. Game over.",
		})
	if audit_resolved_this_cycle:
		return _finish_action({
			"ok": false,
			"action": "AUDIT",
			"title": "Audit Already Resolved",
			"message": "Cycle %d Audit has already been resolved (%s)." % [cycle, str(last_audit_result.get("grade", ""))],
		})
	if not audit_pending:
		return _finish_action({
			"ok": false,
			"action": "AUDIT",
			"due_cents": get_due_audit_cents(),
			"liquid_gold_cents": gold_cents,
			"title": "Audit Not Due",
			"message": "Guild Audit is held on Day 14 Dusk (currently Day %d %s). Due: %s, liquid gold: %s." % [
				day,
				slot,
				format_gold_cents(get_due_audit_cents()),
				format_gold_cents(gold_cents),
			],
		})

	var due_cents := get_due_audit_cents()
	var audit_data := _get_audit_data()
	var ft: Dictionary = audit_data.get("financialTarget", {})
	var pawn_rate := float(ft.get("pawnRate", 0.50))
	var honorary_threshold := _ceil_percent_cents(due_cents, float(ft.get("honoraryMult", 1.25)))
	var grace_floor := _ceil_percent_cents(due_cents, float(ft.get("graceFloorFrac", 0.85)))
	var has_bram_grace := get_bond_rank("bram") >= 2 and not bram_grace_used
	var pawn_value_cents := compute_stock_pawn_value_cents(pawn_rate)
	var shortfall_cents := maxi(0, due_cents - gold_cents)
	var liquid_before := gold_cents
	var assortment := _check_stock_assortment()

	var grade := "FAIL"
	var gold_paid_cents := 0
	var pawned_items: Array = []
	var pawned_total_cents := 0
	var next_surcharge_mult := 1.0
	var next_carried_debt_cents := 0
	var next_final_notice := false
	var summary := "AUDIT FAILED: Charter revoked (%s liquid / %s due)." % [format_gold_cents(liquid_before), format_gold_cents(due_cents)]

	if liquid_before >= honorary_threshold:
		grade = "HONORARY PASS"
		gold_paid_cents = due_cents
		_record_ledger("AUDIT_PAYMENT", -gold_paid_cents, "Cycle %d Guild Audit (%s)" % [cycle, grade])
		prestige += 1
		probation_active = false
		game_over = false
		summary = "HONORARY PASS! Paid %s (liquid %s beat %s)." % [format_gold_cents(due_cents), format_gold_cents(liquid_before), format_gold_cents(honorary_threshold)]
	elif liquid_before >= due_cents:
		grade = "CLEAN PASS"
		gold_paid_cents = due_cents
		_record_ledger("AUDIT_PAYMENT", -gold_paid_cents, "Cycle %d Guild Audit (%s)" % [cycle, grade])
		probation_active = false
		game_over = false
		summary = "CLEAN PASS! Paid %s from %s liquid gold." % [format_gold_cents(due_cents), format_gold_cents(liquid_before)]
	elif not final_notice and liquid_before + pawn_value_cents >= due_cents:
		grade = "PROBATION (PAWN)"
		var pawn_res := _pawn_stock_for_shortfall(shortfall_cents, pawn_rate)
		pawned_items = pawn_res["pawned_items"]
		pawned_total_cents = int(pawn_res["pawned_total_cents"])
		gold_paid_cents = due_cents
		_record_ledger("AUDIT_PAYMENT", -gold_paid_cents, "Cycle %d Guild Audit (%s)" % [cycle, grade])
		var stipend_cents := 11000
		_record_ledger("PROBATION_STIPEND", stipend_cents, "Working-capital stipend after %s" % grade)
		next_surcharge_mult = 1.05
		next_final_notice = true
		probation_active = true
		game_over = false
		summary = "PROBATION (PAWN): Pawned %s in stock, paid %s, +110.00g stipend, +5%% surcharge, Final Notice." % [format_gold_cents(pawned_total_cents), format_gold_cents(gold_paid_cents)]
	elif not final_notice and has_bram_grace and liquid_before >= grace_floor:
		grade = "PROBATION (GRACE)"
		gold_paid_cents = liquid_before
		_record_ledger("AUDIT_PAYMENT", -gold_paid_cents, "Cycle %d Guild Audit (%s; Bram R2 Grace consumed)" % [cycle, grade])
		bram_grace_used = true
		next_carried_debt_cents = _ceil_percent_cents(shortfall_cents, 1.20)
		next_final_notice = true
		probation_active = true
		game_over = false
		summary = "PROBATION (GRACE): Bram R2 grace consumed; carried %s debt (1.20x), Final Notice." % format_gold_cents(next_carried_debt_cents)
	else:
		grade = "FAIL"
		probation_active = false
		game_over = true
		if final_notice:
			summary = "AUDIT FAILED (Final Notice): Charter revoked (%s liquid / %s due)." % [format_gold_cents(liquid_before), format_gold_cents(due_cents)]

	surcharge_mult = next_surcharge_mult
	carried_debt_cents = next_carried_debt_cents
	final_notice = next_final_notice
	audit_pending = false
	audit_resolved_this_cycle = true

	var result := {
		"ok": true,
		"action": "AUDIT",
		"grade": grade,
		"due_cents": due_cents,
		"liquid_gold_before_cents": liquid_before,
		"gold_paid_cents": gold_paid_cents,
		"gold_remaining_cents": gold_cents,
		"pawn_value_cents": pawn_value_cents,
		"pawned_items": pawned_items,
		"pawned_total_cents": pawned_total_cents,
		"shortfall_cents": shortfall_cents,
		"gross_sales_cents": gross_sales_cents,
		"next_surcharge_mult": next_surcharge_mult,
		"next_carried_debt_cents": next_carried_debt_cents,
		"next_final_notice": next_final_notice,
		"assortment": assortment,
		"probation_active": probation_active,
		"final_notice": final_notice,
		"game_over": game_over,
		"title": "Guild Audit: %s" % grade,
		"message": "%s Assortment: %s." % [summary, str(assortment.get("status", ""))],
	}
	last_audit_result = result.duplicate(true)
	audit_resolved.emit(last_audit_result)
	state_changed.emit()
	return _finish_action(result)


func perform_venue_action(venue_id: String, action_id: String, params: Dictionary = {}) -> Dictionary:
	if game_over:
		return _finish_action({
			"ok": false,
			"action": action_id,
			"venue_id": venue_id,
			"title": "Charter Revoked",
			"message": "Your Guild charter has been revoked. Actions are closed.",
		})
	if audit_resolved_this_cycle and action_id != "NOTICE_BOARD" and action_id != "RUMOR":
		return _finish_action({
			"ok": false,
			"action": action_id,
			"venue_id": venue_id,
			"title": "Cycle Complete",
			"message": "Cycle %d Audit is resolved. Start the next cycle to continue." % cycle,
		})
	if not is_location_unlocked(venue_id):
		return _finish_action({
			"ok": false,
			"action": action_id,
			"venue_id": venue_id,
			"title": "Venue Locked",
			"message": "%s is currently sealed." % venue_id,
		})
	match action_id:
		"WHOLESALE":
			return buy_wholesale(str(params.get("good_id", "")), int(params.get("qty", 1)))
		"COUNTER":
			return sell_counter_item(str(params.get("good_id", "")), str(params.get("price_stance", "standard")))
		"DELVE":
			var tier := 2 if venue_id == "vault-landing" else 1
			return run_delve(str(params.get("mode", "avoid")), tier, str(params.get("bodyguard_id", "")))
		"BOND":
			return visit_confidant(str(params.get("character_id", "")), venue_id)
		"NOTICE_BOARD":
			return read_notice_board()
		"RUMOR":
			return gather_rumors(venue_id)
		"CONSIGNMENT":
			return trade_consignment(venue_id)
		"AUDIT":
			return evaluate_audit()
		_:
			return _finish_action({
				"ok": false,
				"action": action_id,
				"venue_id": venue_id,
				"title": "Unsupported Action",
				"message": "Action '%s' is not yet wired." % action_id,
			})


func _finish_action(result: Dictionary) -> Dictionary:
	action_log.append(result.duplicate(true))
	action_resolved.emit(result.duplicate(true))
	return result
