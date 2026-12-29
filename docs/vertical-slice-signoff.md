# Playable vertical slice review

**Sign-off withheld** for local revision `5491437` on 2026-12-29. Task `0b6a54ba-2af6-4f8b-a75a-7042f9fa4bd7`. The last fetched origin/main was `d4f7a2e`. The extra local commit adds the live button test. Network access prevented a fresh fetch.

## Verified

- Godot 4.8 headless loaded main.tscn. All ten scripts in godot/tests exited 0, including the live venue button, lore, actor, HUD, and end-to-end tests. The sandbox emitted a system certificate store warning.
- A separate run compared each visible actor's location with town.json and the home fallback for locked venues. All 25 residents matched across 28 slots (700 checks). Dawn is the day rollover and morning dispatch. Day 1 Dusk advanced to Day 2 Daylight.
- The shop buttons bought and sold selected stock, updated HUD gold and balanced the ledger. The Vault opened on Day 4 and independently with Orin R1. A low-gold run reached automatic foreclosure at Day 14 Dusk. A separate run with 1,000,000 extra cents recorded in the ledger reached Honorary Pass and the Next Cycle button advanced to Cycle 2 Day 1 with a balanced ledger. This funded run checks navigation, not economy balance.
- npm test passed 105/105. npm run check:godot-data matched 13/13. Both verify:cycle1 and verify:day-loop passed.

## Tasks before sign-off

1. **Respect location and daily visit limits.** In a fresh game at Day 1 Daylight, interact with Lantern Alley and press BOND. No Confidant is scheduled there, yet Orin gains two trust and unlocks the Vault. A second press brings trust to four in the same slot. In godot/autoload/game_state.gd, _find_confidant_at_venue falls back to absent characters and visit_confidant records visits without enforcing the daily limit. Require an eligible present character, reject invalid or repeated visits before mutation, and test an empty venue, a valid visit, a repeat and next-day reset.
2. **Show the scene before consuming it.** From a fresh launch press BOND at quartermaster-bench. Orin's Dusk scene orin-scene-01 enters seen_scenes immediately during Daylight. Feedback prints the ID and no opening prompt or choice, and the pending badge clears. The data contains 25 personal stories, nine core scene prompts and 18 extended arcs. The playable path has no way to read the resident stories. Keep the scene pending until its slot and venue, show the prompt and responses, and mark it seen only after completion. Verify the pending marker, actual dialogue and choices, and no replay after completion.
3. **Resolve six Monte Carlo failures.** Run npm run verify:monte-carlo. It exits 0 on `4737845`, then 1 on its successor `dd7c940` and on the reviewed revision. The canonical plan gets 50.2% clean and 65.1% survival in Cycle 1 against 65% and 85% targets. Conditional Cycle 2 results are 47.0% clean and 72.4% survival against 75% and 85%. Only 4 of 149 probation entrants recover. All 1,000 ledgers reconcile. Two further assertions still expect 25% Tier 2 hazard and guaranteed Moonstone on push hazards. Check the intended 40% peaceful push risk and independent drop roll against the simulator, test independence explicitly, and rebalance the plan or economy against the stated survival targets.

Recheck these paths on the integrated revision before granting approval.
