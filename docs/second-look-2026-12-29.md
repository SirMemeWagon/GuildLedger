# Guild Ledger second look, 29 December 2026

Local review of 7c46fda in Station queue order. These findings do not change board status. The installed Godot 4.8 console returned Access is denied before the schedule test launched. Runtime verification remains open.

## 1. Cast — keep Petra as independent reviewer

The submitted 7751f6a predates the integration of eight residents. Include 7c46fda in the revision under review. The combined roster now has 25 scheduled residents, six eligible women, six eligible men and thirteen friendship paths. All 17 cast and town tests passed. Odo contributed to the underlying roster in 3280be6.

## 2. NPC scheduling, clock and HUD — changes requested

The schedule test builds its own actors in _sync_actors and advances the clock itself. The launch scene in godot/scenes/main.tscn instantiates only BramblewickMap. The map creates the actor layer but leaves it empty. The HUD and slot controls are missing from the launch scene.

- [ ] Connect the HUD, actors, visitors and clock to GameState in the running scene. Update markers when unlock states change.
- [ ] Load main.tscn in a headless test. Verify 25 NPCs at startup, move Orin from the bench to the gate at Dusk, and advance to Day 2 through the same control used by players. Check the displayed day, gold, visitors and Audit target without building actors in the test.

## 3. Map and key art — confirm size exception

The painted plaza, northern vault, western market, southern toll and eastern manor match the five districts. The ledger crest and eight icons share the brass and red wax details. All three PNG dimensions match their manifest. The map is 1672 × 941 versus the plan’s 1536 × 1024. The map script fits it to a centered area about 1536 × 864.

- [ ] Confirm the aspect ratio is acceptable or supply the planned canvas and recheck the venue anchors.

## 4. Godot scaffold — runtime check pending

The project, ignored import cache, autoloads, sync script and five core JSON inputs are present. Snapshot parity passed. The smoke test expects the updated roster of 25. Run the startup and smoke checks on a host where Godot can execute.

## 5. Map and venues — static checks passed

The town has five districts, six roads and twelve venues. All twelve manifest town coordinates agree with town.json. The map implements the Day 4 or Orin rank 1 vault gate and Bram rank 2 library gate. Verify the scene test in Godot, including both art and fallback placement.

## 6. Player, camera and interaction — changes requested

The launch scene omits the player, camera and venue panel. The player loader scales town coordinates against the full canvas. The map uses manifest art anchors within the fitted image. At the default viewport, eight of twelve centers differ by more than the 44 px click radius. Four also exceed the 88 px interaction radius.

| Venue | Center offset in pixels |
| --- | ---: |
| Player shop | 80 |
| Lantern alley | 119 |
| Market awnings | 65 |
| Quartermaster bench | 123 |
| Vault landing | 55 |
| Wagon yard | 162 |
| Customs gate | 114 |
| Gilded Quill | 79 |

- [ ] Mount the player and panel in main.tscn. Resolve spawn and interaction positions from the map’s get_venue_position and pass current locks to the panel.
- [ ] In the launched scene, click each marker center with artwork enabled and disabled. Verify the matching venue ID, locked action behavior, camera bounds and keyboard interaction.
