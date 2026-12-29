# Guild Ledger — Phase 2 Plan: Godot 4.8 Map & World

> **Owner Request:** Audit Phase 1 completions, plan next phase in Godot, and delegate map & world build.  
> **Prepared by:** Maren (Master of the Crew)  
> **Baseline:** `main` @ `c582794` (`11/11` Phase 1 tasks done, `53/53` `npm test` passing)  
> **Engine Target:** **Godot Engine `4.8`** (GDScript standard build via `winget install --id GodotEngine.GodotEngine`)

---

## 1. Architecture Strategy — Keep One Source of Truth

The Node.js simulation (`src/`, `data/*.json`, `tests/`) stays untouched at the repo root as our **fast, deterministic balance & rules oracle** (`npm test` remains the CI gate).

The Godot client lives in **`godot/`** and reads the **exact same JSON data files** (`data/town.json`, `data/cast.json`, `data/goods.json`, `data/economy.json`, `data/audit-cycle-1.json`) — copied or symlinked via a small sync script (`scripts/sync-godot-data.mjs`) so Godot exports cleanly while avoiding duplicated numbers.

```text
guild-ledger/
├── data/                # Canonical JSON source of truth (town, cast, goods, economy, audit)
├── src/                 # Node.js headless simulation & balance oracle (53/53 tests green)
├── tests/               # Node test suite
├── scripts/
│   └── sync-godot-data.mjs   # Syncs data/*.json -> godot/data/ and verifies parity
└── godot/               # Godot 4.8 playable vertical slice
    ├── project.godot
    ├── data/            # Synced JSON snapshots (read-only from data/)
    ├── assets/          # Map backdrop, venue props, portraits (generated via draw-cli.js)
    ├── autoload/        # DataLoader, GameState, TimeAndMood
    ├── scenes/
    │   ├── world/       # bramblewick_map.tscn, venue_marker.tscn, district_zone.tscn
    │   ├── actors/      # player.tscn, npc_actor.tscn, visitor_actor.tscn
    │   └── ui/          # hud.tscn, venue_panel.tscn, dialogue_box.tscn
    └── tests/           # Headless GDScript smoke & validation scripts
```

---

## 2. Phase 2 Delegation Breakdown (Buildable, Reviewable Pieces)

| # | Task Title | Suggested Owner | Scope & Acceptance Check |
|---:|---|---|---|
| **1** | **Install Godot 4.8 & scaffold `godot/` project** | **Odo** | Install `GodotEngine.GodotEngine` (`4.8`), add `.godot/` to `.gitignore`, create `godot/project.godot`, `scripts/sync-godot-data.mjs`, and `godot/autoload/data_loader.gd` loading all 5 JSON files. Checked by `godot --headless --quit` and a smoke test printing counts (`5` districts, `12` venues, `10` NPCs, `9` goods, `5` cast). |
| **2** | **Generate Bramblewick map backdrop & key art** | **Sable** | Use `draw-cli.js` (ChatGPT plan, free) to generate cohesive painterly top-down fantasy artwork for Bramblewick's 5 districts (`godot/assets/bramblewick_map.png`, `1536x1024`), plus a shop counter crest / UI icon set. Checked by inspecting image files, confirming layout matches Guild Square center + 4 surrounding districts, and committing paths + manifest. |
| **3** | **Build Bramblewick 2D world map & 12 venues** | **Sable** *(after #1)* | Create `godot/scenes/world/bramblewick_map.tscn` and `venue_marker.tscn` plotting all 5 districts, road connections, and 12 venues from `data/town.json` `[0,100]` coordinates, with visual lock states for Sunken Vault (`Day 4` or `Orin R1`) and Ashcroft Library (`Bram R2`). Checked by headless scene-load test asserting `12` venue nodes, `5` districts, and lock toggles. |
| **4** | **Build player movement, camera & venue interaction** | **Odo** *(after #1 & #3)* | Create `godot/scenes/actors/player.tscn` (WASD/arrows + click-to-move), clamped smooth `Camera2D`, venue proximity/click detection, and `venue_panel.tscn` showing each venue's legal actions (`COUNTER`, `DELVE`, `BOND`, `AUDIT`, `RUMOR`). Checked by headless test verifying player spawn at `player-shop`, bounds clamp, and action dispatch signals. |
| **5** | **Wire NPC scheduling, Daylight/Dusk cycle & economy HUD** | **Ivo / Petra** *(or Sable after #3)* | Create `godot/autoload/game_state.gd`, `npc_actor.tscn`, `visitor_actor.tscn`, and `hud.tscn`: place all 10 NPCs per `data/town.json` schedule, move them Daylight→Dusk with pending-scene overrides, reflect prosperity/mood/passing visitors from `data/economy.json`, and display Day `1–14`, slot, gold, and `4,000g` Audit target. Checked by headless 2-day tick test verifying NPC swaps, unlock gates, and visitor spawns. |
| **6** | **Re-bind Ivo & Petra heartbeats in RFab Station** | **Owner / Ops** | Both `Ivo` (`every: 20m`) and `Petra` (`every: 45m`) have `clockAt` stuck at `2026-12-28T21:34:56Z` and `at: null` (never auto-beating), causing `twoKeyReview` to stall on `gemini`-only work. Verify their Station sessions are open/active and bound to the `Guild Ledger` room so `heart.js` polls them automatically. |

---

## 3. Clean-Up Items Caught in Phase 1 Audit

- Two stale inline comments (non-blocking):
  - `src/sim/audit.mjs:125` mentions `17950` (old `1.65×` C4 target; current `1.90×` target is `27,450g`).
  - `src/sim/monte-carlo.mjs:251` mentions `6,600g` (old `1.65×` C2 target; current `1.90×` target is `7,600g`).
- Task #1 or a tiny cleanup commit can fix both comments when touching `scripts/`.

---

## 4. Phase 2 Exit Criteria (Vertical Slice Gate)

- `godot --headless --quit` exits `0` with zero errors or missing resource warnings.
- Walking from **The Brass Ledger** (`player-shop`) to **Whispering Cellar** (`cellar-gate`), **Kettle & Quill** (`coffee-stall`), and **Guild Audit Hall** (`guild-hall`) works with keyboard and mouse.
- Advancing `Daylight → Dusk → Day 2` visibly moves all scheduled NPCs, updates the Market Trend, and refreshes town mood/visitors.
- `npm test` remains `100%` green (`53/53+`), and every Godot milestone commits and pushes to `origin/main`.
