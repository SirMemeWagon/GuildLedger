# Guild Ledger — Town Layout: *Bramblewick*

> **Task:** Design and build town (`f8c9d061-2ac0-4a4e-ac33-6508b308e601`)  
> **Data Source:** [`data/town.json`](../data/town.json)  
> **Module:** [`src/town/`](../src/town/index.mjs) (`catalog.mjs`, `population.mjs`)  
> **Tests:** [`tests/town.test.mjs`](../tests/town.test.mjs)

---

## 1. District Map & Connectivity

**Bramblewick** (Lower Market Ward & Guild Quarter) connects five districts around **Guild Square** so every loop action — `COUNTER`, `DELVE`, `BOND`, and `AUDIT` — lives in a real place with space for both Confidants and everyday townfolk.

```mermaid
flowchart LR
    VS["The Vault Steps\n(Whispering Cellar, Back Room, Sunken Vault)"]
    GS["Guild Square\n(The Brass Ledger, Audit Hall, Coffee Stall)"]
    LM["Lower Market & Lantern Row\n(Lantern Alley, Common Stalls)"]
    ST["South Toll Arch\n(Wagon Yard, Customs Gate)"]
    HW["High Ward\n(Gilded Quill, Ashcroft Library)"]

    GS <--> VS
    GS <--> LM
    GS <--> ST
    GS <--> HW
    LM <--> VS
    LM <--> ST
```

---

## 2. Venues, Actions & NPC Capacity

Every venue in `data/town.json` carries a `npcCapacity` cap, normalized 2D map coordinates (`[0, 100]`), optional unlock rule, and `sceneAliases` mapping verbatim to `data/cast.json`.

| District | Venue ID | Name | Actions | Unlock | Cap |
|---|---|---|---|---|---:|
| `guild-square` | `player-shop` | **The Brass Ledger** | `COUNTER`, `WHOLESALE` | Day 1 | 4 |
| `guild-square` | `guild-hall` | **Guild Audit Hall** | `AUDIT`, `NOTICE_BOARD` | Day 1 | 4 |
| `guild-square` | `coffee-stall` | **Kettle & Quill Coffee Stall** | `BOND` | Day 1 | 4 |
| `lower-market` | `lantern-alley` | **Lantern-Maker's Alley** | `BOND` | Day 1 | 3 |
| `lower-market` | `market-awnings` | **Common Stalls & Assay Row** | `BOND`, `RUMOR` | Day 1 | 6 |
| `vault-steps` | `cellar-gate` | **Whispering Cellar Archway** | `DELVE` (T1), `BOND` | Day 1 | 3 |
| `vault-steps` | `quartermaster-bench` | **Quartermaster's Back Room** | `BOND` | Day 1 | 3 |
| `vault-steps` | `vault-landing` | **Sunken Vault Upper Landing** | `DELVE` (T2), `BOND` | Day 4 or Orin R1 | 3 |
| `south-toll` | `wagon-yard` | **South Toll Wagon Yard** | `BOND`, `CONSIGNMENT` | Day 1 | 5 |
| `south-toll` | `customs-gate` | **Customs Toll Arch** | `RUMOR` | Day 1 | 4 |
| `high-ward` | `gilded-quill` | **Gilded Quill Reading Room** | `BOND` | Day 1 | 4 |
| `high-ward` | `ashcroft-house` | **Ashcroft Townhouse Library** | `BOND` | Bram R2 | 2 |

---

## 3. Initial Population (5 Confidants + 5 Residents)

### Confidants (cross-checked against `data/cast.json`)
| ID | Name | Daylight | Dusk | Pending Scene Venue Override |
|---|---|---|---|---|
| `orin` | Orin Vane | `quartermaster-bench` | `cellar-gate` | `orin-scene-02` → `quartermaster-bench` |
| `tamsin` | Tamsin Rook | `market-awnings` | `lantern-alley` | `tamsin-scene-02` → `vault-landing` (when T2 unlocked) |
| `sera` | Sera Halvors | `coffee-stall` | `market-awnings` | `sera-scene-01/02` → `coffee-stall` |
| `doran` | Doran Kestrel | `customs-gate` | `wagon-yard` | `doran-scene-01` → `wagon-yard` |
| `bram` | Lord Bramwell Ashcroft | `gilded-quill` | `gilded-quill` | `bram-scene-02` → `ashcroft-house` (when Bram R2) |

### Townfolk Residents (`kind: "resident"`)
| ID | Name | Role | Daylight | Dusk |
|---|---|---|---|---|
| `corvus-ashcroft` | Auditor Corvus Ashcroft | `civic-official` | `guild-hall` | `guild-hall` |
| `marta-kettle` | Marta Kettle | `vendor` | `coffee-stall` | `coffee-stall` |
| `pip-rook` | Pip Rook | `messenger` | `guild-hall` | `customs-gate` |
| `hob-bellows` | Hob Bellows | `shopper` | `market-awnings` | `player-shop` |
| `nell-wick` | Nell Wick | `artisan` | `lantern-alley` | `cellar-gate` |

---

## 4. Populating Additional Confidants & NPCs

New characters can be added either by appending to `npcs` in `data/town.json` or programmatically via `populateNpc(town, npcDef, { cast })`, which returns a validated, immutable copy without mutating the original town. Use `listAvailableNpcSlots(town)` to inspect spare capacity per venue and time slot.
