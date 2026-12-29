# Guild Ledger — Chronicle of Bramblewick & the Breathing Vault

> **Task:** Establish town history with deep mysteries and ancient threats. Ancient ties are why characters are fond of town. (`a7771914-7230-427b-bb77-ebe612f1f7f6`)  
> **Structured Data:** [`data/town-history.json`](../data/town-history.json) (synced to [`godot/data/town-history.json`](../godot/data/town-history.json))  
> **Module:** [`src/town-history/`](../src/town-history/index.mjs)  
> **Validation Tests:** [`tests/town-history.test.mjs`](../tests/town-history.test.mjs)  
> **Cross-References:** [`docs/town-layout.md`](town-layout.md), [`docs/town-cast-and-first-audit.md`](town-cast-and-first-audit.md), [`docs/extended-cast-bible.md`](extended-cast-bible.md)

> *"A bell does not keep a town awake to count its debts; it rings so the deep remembers someone still lives overhead."*

---

## 1. Founding Premise

Four centuries ago, **Bramblewick** was founded directly above a tidal granite fissure called **the Hollow Throat**. Rather than sealing the deep away and fleeing, the town's original bell-founders, lamp-makers, divers, and merchants bound it with a living compact: three bronze survey plates, a tidal drainage gallery, and a bustling market plaza whose ordinary rhythm—bells, hearth smoke, footsteps, and fair trade—kept the valley's breathing fault in balance.

The **14-day Guild Audit** was originally created to fund that shared upkeep. Only in the last century did the central Guild quietly rewrite the charter margins, turning a stewardship compact into a foreclosure lever.

---

## 2. Historical Timeline

```mermaid
flowchart LR
    E1["~420 Years Ago\nThe Brass-Bell Compact"]
    E2["~260 Years Ago\nThe Tide-Lock & Ossuary Vow"]
    E3["~95 Years Ago\nGuild Charter & Quiet Erasure"]
    E4["~20 Years Ago\nThe Breach & Twenty-Year Silence"]
    E5["Present Cycle (Days 1-14)\nThe Present Reckoning"]

    E1 --> E2 --> E3 --> E4 --> E5
```

1. **The Brass-Bell Compact (~420 years ago)** — Founders discover the breathing fissure, forge three bronze survey plates, and tune the village bell to its resting pitch.
2. **The Tide-Lock & Ossuary Vow (~260 years ago)** — Divers and cartographers carve the Sunken Vault drainage arches, raise the **Brass Bell Ossuary**, and build **Customs Toll Arch** to fund lamp oil and bronze rivets.
3. **The Guild Charter & Quiet Erasure (~95 years ago)** — The Guild codifies the 14-day Audit cycle and gradually trims references to the living Vault from public charters.
4. **The Breach & Twenty-Year Silence (~20 years ago)** — An unauthorized deep dig damages the third anchor. Water floods the lower stairs, rhythmic knocking echoes behind the iron door, **Abbess Solenne Vael** seals the vault, and years later the bridge fire scars **Kestra Ironbell** while **Orin Vane's** patrol vanishes.
5. **The Present Reckoning (Current Cycle, Days 1–14)** — Steps shift, blue flames bend early at Dusk, and **Auditor Corvus Ashcroft** drafts foreclosure deeds while ancient ties hold Bramblewick's residents together.

---

## 3. Six Deep Mysteries

| ID | Mystery | Key Venues | Linked Characters | Linked Relics |
|---|---|---|---|---|
| `third-bronze-plate` | **The Third Bronze Survey Plate** | `cellar-gate`, `vault-landing`, `quartermaster-bench` | Orin, Solenne, Mireille | `copper-reliquary`, `moonstone-seal` |
| `breathing-stairwell` | **Why the Vault Steps Breathe** | `quartermaster-bench`, `cellar-gate`, `vault-landing` | Mireille, Lev, Nell | `amber-compass`, `warded-blade` |
| `suppressed-founding-charter` | **The Suppressed Founding Charter** | `guild-hall`, `ashcroft-house`, `gilded-quill` | Calder, Bram, Corvus, Linn | `moonstone-seal` |
| `unanswered-knocking` | **The Knocking After Dusk** | `ashcroft-house`, `cellar-gate`, `gilded-quill` | Solenne, Vessa, Tamsin | `copper-reliquary`, `scrap-tonic` |
| `missing-caravan-toll-bonds` | **The Sunken Toll Ledger & Double Stamps** | `customs-gate`, `wagon-yard`, `coffee-stall` | Lyra, Doran, Sera, Pip | `sunbloom-elixir`, `silver-buckler` |
| `cracked-bell-pitch` | **The Cracked Audit Bell's True Note** | `market-awnings`, `guild-hall`, `player-shop` | Kestra, Hob, Auda, Marta | `warded-blade`, `iron-dagger` |

Every mystery ties directly to existing dialogue clues, venue features, and tradeable relics from [`data/goods.json`](../data/goods.json).

---

## 4. Four Ancient Threats

| ID | Threat | Classification | Severity | Primary Venues |
|---|---|---|---|---|
| `breathing-tide` | **The Breathing Tide** | `subterranean-anomaly` | `high` | `vault-landing`, `cellar-gate`, `customs-gate` |
| `hollow-tally` | **The Hollow Tally** | `civic-curse-and-debt-engine` | `critical` | `guild-hall`, `player-shop`, `wagon-yard` |
| `bell-eater-rust` | **The Bell-Eater Rust** | `ancient-blight` | `medium` | `market-awnings`, `lantern-alley`, `cellar-gate` |
| `mimic-masonry` | **The Mimic-Masonry** | `spatial-hazard` | `high` | `vault-landing`, `cellar-gate` |

Each threat includes concrete **omens** (observable in everyday shopkeeping and dungeon runs) and **countermeasures** grounded in Bramblewick's townspeople and goods.

---

## 5. Why the Cast Loves Bramblewick (Ancient Ties)

Every one of Bramblewick's **25 scheduled residents** carries a distinct `characterTie` in [`data/town-history.json`](../data/town-history.json) explaining why they refuse to abandon the town:

- **Guild Square:** Sera's mother's thumbprint ferry ledger, Marta's sounding-stone coffee table, Corvus's fourteenth-stroke duty, Linn's orchard pauses, Yusuf's warm-brick hearth pact, and Calder's suppressed-date rubbings.
- **Lower Market & Lantern Row:** Tamsin's chalk yellow room, Hob's forty-two winters of forge-song, Nell's blue-flame whistle code, Kit's shadow-dragon myths, Kestra's missed hammer-rest, and Veyl's co-signed green-lamp warning.
- **The Vault Steps:** Orin's patrol pact, Vessa's two-short-one-long diving signal, Lev's Lower Eyot shared kitchen map, and Mireille's pencil height-marks on the breathing wall.
- **South Toll Arch:** Doran's mules and mountain passes, Pip's thirty folded sea-letters, Ida's honest runner-bean ground, Lyra's flooded quarantine crates, and Torin's three-note storm call.
- **High Ward:** Bram's childhood paper model and dog-named lane, Auda's borrowed kitchen-clock watches, Aurelia's felt-silenced chapel latch, and Abbess Solenne's punctured witness-slip.

These ties ensure that Bramblewick feels lived-in, fragile, and deeply worth saving—both when balancing the ledger at Day Fourteen Dusk and when descending below the Vault Steps.
