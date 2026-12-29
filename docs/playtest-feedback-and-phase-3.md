# Playtest Feedback & Phase 3 Roadmap (2026-12-29)

Direct hands-on playtest feedback from the project owner on the playable vertical slice (`5491437` / `9be5c47`), combined with Sable's independent sign-off findings in [`docs/vertical-slice-signoff.md`](vertical-slice-signoff.md).

## Owner Feedback Summary

- **Vision:** Tycoon sim meets visual novel (*The Guild 2* meets *Persona*). Every location should have its own scene, every character their own art. Procedural children based on simulated genetics. Full lifecycle through death leading to a playable heir.
- **Economy:** Currently feels like single-item buy/sell clicker instead of tycoon/management sim. Gold balance is hard to spot on the HUD.
- **Map:** Loved as built; icons can be polished later.
- **Story:** Game reports scenes happened, but no scenes are actually displayed (matches Sable's blocker #2).
- **Gameplay:** Click-to-travel into venues is the intended flow. Adventure zones (ruins/underground/Vault) should be the only area with real intensity.
- **Menu & UI:** Needs a proper menu with **Save/Load**, **Settings**, and **Quit** (both Pause/`Esc` menu and Title entry screen).

## Phase 3 Tasks (Priority Order)

### 1. Game Menu, Save/Load, Settings, Quit & Prominent Gold HUD
- Build `godot/scenes/ui/game_menu.{tscn,gd}` accessible via `Esc` and a HUD Menu button: **Resume**, **Save Game** (`user://savegame.json` full `GameState` snapshot), **Load Game** (restores state & refreshes map/HUD/NPCs), **Settings** (window mode, volume sliders, text speed), and **Quit**.
- Build a Title / Entry screen (`New Game`, `Continue`, `Load`, `Settings`, `Quit`).
- Upgrade `hud.tscn`/`hud.gd` with a prominent, high-contrast gold counter (brass coin readout, daily delta, Audit target progress bar).

### 2. Visible VN Scene View & Sign-Off Blockers #1–#2
- Build `godot/scenes/ui/vn_scene.{tscn,gd}` (location backdrop, character portrait slot, speaker nameplate, dialogue text, branching choices) wired to `cast.json` and `extended-cast.json`.
- Fix Sable's blocker #1: enforce location presence and daily visit limits in `GameState._find_confidant_at_venue()` and `visit_confidant()`.
- Fix Sable's blocker #2: keep scenes pending until their valid slot/venue, display prompt & choices in the VN scene view, and mark `seen_scenes` only after completion.

### 3. Fix Monte Carlo Regression (Sign-Off Blocker #3)
- Resolve the 6 failures in `npm run verify:monte-carlo` introduced at `dd7c940` (C1 `50.2%`/`65.1%` vs `65%`/`85%` targets; C2 `47.0%`/`72.4%` vs `75%`/`85%`; two assertions expecting 25% T2 hazard & guaranteed Moonstone on push). Reconcile peaceful-push risk/roll against balance targets.

### 4. Click-to-Travel & Intense Adventure Zone View
- Clicking a venue marker on `BramblewickMap` directly travels and opens its scene (calm town flow, no tedious walking).
- Build a dedicated Adventure Zone view (`godot/scenes/ui/adventure_zone.{tscn,gd}`) for Cellar/Vault/ruins with room-by-room risk, push-or-retreat tension, and optional combat / hired bodyguard action.

### 5. Sunlit Ink Location Backdrops & Character Portraits
- Generate via `draw-cli.js` (free ChatGPT plan) following [`docs/art-style-guide.md`](art-style-guide.md):
  - Batch A: 5 core venue backdrops + 5 core Confidant portraits (`orin`, `tamsin`, `sera`, `doran`, `bram`) with neutral/happy/guarded expressions.
  - Batch B: remaining 7 venue backdrops + 20 extended residents.
- Register all assets in `godot/assets/manifest.json` and pass `tests/art-style.test.mjs`.

### 6. Tycoon Management UI (Beyond Clicker)
- Expose existing backend systems in Godot UI: business track workshop selection (`smithing`, `tailoring`, `enchanting`, `mining`, `jeweller`), multi-item wholesale orders, margin/pricing sliders, daily upkeep/wages breakdown, market trend forecasts, and escort contracts.

### 7. Simulated Genetics & Full Lifecycle Heir Handoff
- Add `src/legacy/genetics.mjs` (plus synced data & tests) modeling inherited traits and appearance tokens from both parents for procedural children.
- Build a death → heir handoff VN scene in Godot passing the shop ledger to the next playable generation.
