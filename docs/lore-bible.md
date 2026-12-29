# Guild Ledger — Master Lore Bible

> **Status:** Canonical worldbuilding reference for writers, designers, artists, and engineers  
> **Setting:** **Bramblewick** — *Lower Market Ward & Guild Quarter*  
> **Aesthetic:** *Sunlit Ink* — Studio Ghibli hand-painted gouache warmth × classic *Dragon Quest* overgrown fantasy mystery × 1990s *Akira Toriyama*-inspired character design  
> **Source Data:** [`data/town.json`](../data/town.json) · [`data/town-history.json`](../data/town-history.json) · [`data/cast.json`](../data/cast.json) · [`data/extended-cast.json`](../data/extended-cast.json) · [`data/goods.json`](../data/goods.json) · [`data/business-tracks.json`](../data/business-tracks.json) · [`data/aesthetic.json`](../data/aesthetic.json)

> *"A bell does not keep a town awake to count its debts; it rings so the deep remembers someone still lives overhead."*

---

## Table of Contents
1. [The World & Tone](#1-the-world--tone)
2. [Historical Timeline & Founding Compact](#2-historical-timeline--founding-compact)
3. [Geography: Bramblewick's Five Districts & Twelve Venues](#3-geography-bramblewicks-five-districts--twelve-venues)
4. [Factions, Institutions & Civic Tensions](#4-factions-institutions--civic-tensions)
5. [The Breathing Vault, Magic & Relics](#5-the-breathing-vault-magic--relics)
6. [Six Deep Mysteries & Four Ancient Threats](#6-six-deep-mysteries--four-ancient-threats)
7. [Trade Goods & the Five Business Tracks](#7-trade-goods--the-five-business-tracks)
8. [People of Bramblewick (25 Residents & Ancient Ties)](#8-people-of-bramblewick-25-residents--ancient-ties)
9. [Visual & Dialogue Style Guide](#9-visual--dialogue-style-guide)
10. [Glossary of Terms & In-World Idioms](#10-glossary-of-terms--in-world-idioms)
11. [Canon & Maintenance Rules](#11-canon--maintenance-rules)

---

## 1. The World & Tone

**Guild Ledger** is set in **Bramblewick**, a sunlit hillside market town perched above a living subterranean fault known in older charters as **the Hollow Throat**. It is a world of warm cobbles, terracotta eaves, bitter morning coffee, iron-gall ledgers, and overgrown ancient masonry—where cosmic stakes sit directly beneath ordinary errands.

### Narrative Pillars
- **Cozy Stakes Above Ancient Wonder:** Bramblewick feels worth saving because of its people's small habits—a silent coffee table over a sounding stone, a warm brick wrapped in a towel, a green apothecary lamp left lit after dusk.
- **Economics as Moral Choice:** Every price, loan, wholesale voucher, and bond shapes who stays housed, which caravans survive winter, and whether the town fulfills its founding compact.
- **Earned Mystery:** Nothing ancient shouts. Clues appear as pencil height-marks on damp cellar walls, blue lantern flames bending without a draft, double-stamped quarantine crates, and missing lines rubbed through a tax ledger.
- **Hope Without Cynicism:** Institutions can be rigid or compromised, yet ordinary neighbors consistently choose craft, humor, and stubborn mercy over fear.

---

## 2. Historical Timeline & Founding Compact

Full structured data lives in [`data/town-history.json`](../data/town-history.json) and [`docs/town-history-and-mysteries.md`](town-history-and-mysteries.md).

```mermaid
flowchart LR
    E1["~420 Years Ago\nBrass-Bell Compact"]
    E2["~260 Years Ago\nTide-Lock & Ossuary Vow"]
    E3["~95 Years Ago\nGuild Charter & Erasure"]
    E4["~20 Years Ago\nBreach & 20-Year Silence"]
    E5["Cycle 1 (Days 1-14)\nPresent Reckoning"]

    E1 --> E2 --> E3 --> E4 --> E5
```

1. **The Brass-Bell Compact (~420 years ago):** Bell-founders, smiths, and herb-gatherers discover a tidal granite fissure exhaling salt mist and low harmonic hums. They forge **three bronze survey plates** to anchor it and tune the village bell to the fault's resting tone.
2. **The Tide-Lock & Ossuary Vow (~260 years ago):** Divers carve the **Sunken Vault** drainage arches, raise the **Brass Bell Ossuary**, and construct **Customs Toll Arch** so luxury cargo pays for lamp oil, bronze rivets, and river ferries.
3. **The Guild Charter & Quiet Erasure (~95 years ago):** The central Guild formalizes the **14-day Audit Bell** originally meant to fund anchor upkeep. Within two generations, clauses referencing the living Vault are trimmed from public charters and locked in the High Ward.
4. **The Breach & Twenty-Year Silence (~20 years ago):** An unauthorized deep dig damages the third anchor. Water floods the lower stairs while rhythmic knocking sounds behind the sealed iron door. **Abbess Solenne Vael** seals the vault to protect six hundred sleeping citizens; later, the bridge fire scars **Kestra Ironbell**, and **Orin Vane's** mapping patrol vanishes inside.
5. **The Present Reckoning (Current Audit Cycle, Days 1–14):** The Vault breathes faster, steps shift between surveys, blue flames bend earlier each Dusk, and **Auditor Corvus Ashcroft** drafts foreclosure deeds for the Lower Market. The player inherits **The Brass Ledger** at the exact point where civic debt and ancient omen converge.

---

## 3. Geography: Bramblewick's Five Districts & Twelve Venues

See [`docs/town-layout.md`](town-layout.md) for the full map graph, coordinates, and NPC capacity rules.

| District | Atmosphere | Venues | Worldbuilding Role |
|---|---|---|---|
| **Guild Square** (`guild-square`) | Bustling | **The Brass Ledger** (`player-shop`), **Guild Audit Hall** (`guild-hall`), **Kettle & Quill Coffee Stall** (`coffee-stall`) | Civic heart beneath the Audit Bell. Marta's silent corner table rests directly over an old Brass-Bell sounding stone. |
| **Lower Market & Lantern Row** (`lower-market`) | Crowded | **Lantern-Maker's Alley** (`lantern-alley`), **Common Stalls & Assay Row** (`market-awnings`) | Working-class spine of tinkers, smiths, runners, and apothecaries. Walls still carry chalk codes and tiny cornerstone bell-marks. |
| **The Vault Steps** (`vault-steps`) | Damp | **Whispering Cellar Archway** (`cellar-gate`), **Quartermaster's Back Room** (`quartermaster-bench`), **Sunken Vault Upper Landing** (`vault-landing`, *Day 4 or Orin R1*) | Rain-slick stairs climbing into old hillside masonry directly over the Tier 1 and Tier 2 dungeon gates. |
| **South Toll Arch** (`south-toll`) | Dusty | **South Toll Wagon Yard** (`wagon-yard`), **Customs Toll Arch** (`customs-gate`) | Caravan staging yard and customs gate connecting Bramblewick to the northern passes and tidal **Lower Eyot**. |
| **High Ward** (`high-ward`) | Refined | **Gilded Quill Reading Room** (`gilded-quill`), **Ashcroft Townhouse Library** (`ashcroft-house`, *Bram R2*) | Terraced brass-lamp parlors holding old owl-sealed charters, private brokerage booths, and quiet dissenters. |

### Beyond the Town Gates
- **Lower Eyot:** A tidal river island mapped by Lev Finch—at low tide it belongs to Bramblewick; by breakfast it lies across the border.
- **The Northern Passes:** Winter freight route worked by Doran Kestrel's aging pack-mules, supplying lamp tallow, iron nails, and timber.
- **The Capital:** Seat of the central Guild and magistrate courts, where Corvus's wife works and where the suppressed charter editions originate.

---

## 4. Factions, Institutions & Civic Tensions

| Faction | Base | Core Interest | Tension in Bramblewick |
|---|---|---|---|
| **The Guild Audit Council** | `guild-hall` | Strict solvency on **Day 14 Dusk**, standardized ledgers, foreclosure authority. | Treats Bramblewick's ward-vault as taxable collateral instead of a living compact requiring upkeep. |
| **The Brass Bell Ossuary** | `ashcroft-house` / `cellar-gate` | Guarding the sealed lower door, preserving witness records, keeping silence over the Breach. | Led by Abbess Solenne Vael; torn between protecting citizens from panic and correcting the twenty-year-old minutes. |
| **The Wharf Syndicate** | External creditor | Collecting old street debts (such as Sera's mother's ledger) and pressing independent stalls to fold. | Offers partial debt forgiveness in exchange for names and addresses of Lower Market families. |
| **The Gilded Chapel** | `gilded-quill` | Charity prestige and hoarded tithe coffers. | Aurelia Ash-Fane quietly pawns her own heirlooms to run an open, bell-free Lower Market dispensary. |
| **Lower Market Independents** | `lower-market` / `guild-square` | Keeping workshops open, neighbors fed, and ferries free for schoolchildren. | Relies on fair prices, mutual credit, and Confidant solidarity to survive Audit pressure. |
| **Caravan & River Hands** | `south-toll` | Open northern passes, fair customs bonds, and honest river-salvage tallies. | Hit hardest by spiked road bonds and double-stamped quarantine cargo beneath South Toll Arch. |

### Guild Audits & Probation Stakes
- **Cycle 1 Reckoning (Day 14 Dusk):** Gross liquid target is **`4,000.00g`**, reduced by **`80.00g` per core Confidant bond rank** (capped at `15%` / **`600.00g`**).
- **`HONORARY PASS` (`>= 125%` of Due):** Earns Guild prestige and public confidence across Guild Square.
- **`CLEAN PASS` (`>= 100%` of Due):** Keeps shutters open cleanly with no penalty.
- **`PROBATION (PAWN)` (shortfall covered by emergency `50%` pawn liquidation):** Evaluated **before** Grace. When liquid gold plus pawnable stock (liquidated lowest base value first at `50%`) covers `Due`, applies a `+5%` next-cycle surcharge, `110g` working-capital stipend, and **Final Notice**—any shortfall at the next Audit triggers foreclosure.
- **`PROBATION (GRACE)` (`>= 85%` of Due with unused Bram R2 token):** Triggered **only** when emergency pawn cannot cover the shortfall and liquid gold reaches at least `85%` of `Due`. Consumes Lord Bramwell's Ashcroft voucher token, rolls the shortfall onto Cycle `c + 1` at `1.20×` interest, and sets **Final Notice**—any shortfall at the next Audit triggers foreclosure.
- **`GAME_OVER` (`FAIL`):** The Brass Ledger is shuttered and the Lower Market ward faces buyout by Auditor Corvus's monopoly deeds.

### Ashcroft House Library & Bram R2 Gate
- **`ashcroft-house` (Ashcroft Townhouse Library):** Tucked high on the eastern terrace in `high-ward`. Sealed to casual merchants until **Lord Bramwell Ashcroft reaches Bond Rank 2**, when he quietly shares the brass side-door key.
- Inside sit faded house charters, owl-seal wax stamps, and the original lower-market drainage blueprints that prove Bramblewick's founding covenant was meant to protect residents—not foreclose them.

---

## 5. The Breathing Vault, Magic & Relics

Magic in Guild Ledger is **grounded, mineral, acoustic, and tidal**—never effortless or decorative.

- **Mint Glow (`#5be0c2`):** Reserved visually and narratively for the Vault, shrine flora, enchanted steel, and blue-flame warning lamps.
- **The Breathing Tide:** The subterranean aquifer rises and settles in a slow lunar-tidal cadence. As it swells, cold salt mist seeps through cellar mortar and the stairs shift measurably against fixed pencil marks.
- **Blue-Flame Air:** Damp vault vapor bends ordinary tallow flames blue before danger spikes. Nell Wick tuned a three-note whistle lamp—learned from alley children—to warn colorblind delvers.
- **Acoustic Resonance:** Bronze bells, diving bells, and anvil rests all share a hidden low overtone with the Hollow Throat. Ordinary daily life and true-pitched brass calm the fault.
- **The Three Bronze Survey Plates:** Founding anchors driven into the Vault ribs. Two remain on ledger; the third is missing, worn smooth on the corner where Orin's patrol rubbed it for luck.
- **Dungeon Tiers:**
  - **Tier 1 — Whispering Cellar:** Damp iron-lintel corridors holding `herb-tonic`, `scrap-tonic`, `iron-dagger`, `amber-compass`, and `copper-reliquary`.
  - **Tier 2 — Sunken Vault:** Sealed brass stairhead (opens Day 4 or Orin Rank 1) containing `sunbloom-elixir`, `silver-buckler`, `warded-blade`, and rare Push-Room `moonstone-seal`.

---

## 6. Six Deep Mysteries & Four Ancient Threats

Full clues, stakes, omens, and countermeasures live in [`data/town-history.json`](../data/town-history.json).

### Mysteries
1. **The Third Bronze Survey Plate** (`third-bronze-plate`) — Was the missing anchor plate corroded by damp, or pried loose to hide who broke the seal?
2. **Why the Vault Steps Breathe** (`breathing-stairwell`) — Mireille's ruler proves the lower masonry rises and settles with Lower Eyot's hidden tide.
3. **The Suppressed Founding Charter** (`suppressed-founding-charter`) — Calder's rubbings and Linn's translation hint that *"held in common trust"* was rewritten as *"held in forfeit."*
4. **The Knocking After Dusk** (`unanswered-knocking`) — Solenne's punctured witness-slip shows knocking continued until dawn in a diver's *two-short-one-long* signal.
5. **The Sunken Toll Ledger & Double Stamps** (`missing-caravan-toll-bonds`) — Double-stamped quarantine crates beneath South Toll Arch expose siphoned upkeep silver.
6. **The Cracked Audit Bell's True Note** (`cracked-bell-pitch`) — Kestra's silent hammer rest matches the lower harmonic needed to calm the ridge gently.

### Ancient Threats
1. **The Breathing Tide** (`high`, *subterranean anomaly*) — Luminous cold surge eroding timber, stock, and lantern flames.
2. **The Hollow Tally** (`critical`, *civic curse & debt engine*) — The ledger stone beneath Guild Square enforcing cold arithmetic without mercy when the compact breaks.
3. **The Bell-Eater Rust** (`medium`, *ancient blight*) — Verdigris tarnish that pits blades in rain, cracks foundry bells, and scars delvers' lungs.
4. **The Mimic-Masonry** (`high`, *spatial hazard*) — Deep vault stone imitating familiar doorways, reversed chalk ticks, and false home-knocks.

---

## 7. Trade Goods & the Five Business Tracks

### Three Licensed Guild Categories (`data/goods.json`)
- **Apothecary:** `herb-tonic` (55g), `scrap-tonic` (30g), `sunbloom-elixir` (115g) — field medicine, cellar brews, and sunbloom-petal nectar.
- **Smithy:** `iron-dagger` (85g), `silver-buckler` (155g), `warded-blade` (185g) — patrol steel, anti-hex silver filigree, and etched vault blades.
- **Curios:** `amber-compass` (85g), `copper-reliquary` (120g), `moonstone-seal` (230g) — iron-seeking lodestones, green-tarnished shrine boxes, and owl-charter signets.

### Five Shop Specializations (`data/business-tracks.json`)
See [`docs/business-tracks.md`](business-tracks.md) for full modifier formulas.

| Track | Guild Title | District | Patron Confidant | History & Voice |
|---|---|---|---|---|
| **Smithing** | **Iron & Steel Forge** | `vault-steps` | Orin Vane | Born from the original bell-founders' quench tubs above the cellar gate. *Voice:* blunt, measured, rhythmic—judges a tool by how it sounds in rain. |
| **Tailoring** | **Loom & Haberdashery** | `lower-market` | Sera Halvors | Grew out of ferry-coat and awning menders lining Lantern Row. *Voice:* brisk, observant, warm—remembers every buyer's sleeve and every rumor. |
| **Enchanting** | **Arcane Sigil Desk** | `high-ward` | Lord Bramwell Ashcroft | Keeps old appraisal lenses and quiet ward-charms for fragile relics. *Voice:* hushed, precise, dryly ironic—never trusts a seal until the wax cools. |
| **Mining** | **Deep Vein Extraction** | `south-toll` | Tamsin Rook | Traces back to the drainage-arch stonecutters and cartage hands. *Voice:* practical, quick, chalk-dusty—values clean ropes over grand speeches. |
| **Jeweller** | **Facet & Signet Bench** | `guild-square` | Doran Kestrel | Cut the town's earliest owl signets and brass sprig pins. *Voice:* patient, tactile, nostalgic—treats every heirloom as a promise between generations. |

### JSON-Ready Notice Board Rumors & District Ambience
- Canonical machine-readable snippets live in **[`data/lore-snippets.json`](../data/lore-snippets.json)** (synced to **[`godot/data/lore-snippets.json`](../godot/data/lore-snippets.json)**), validated by **[`tests/lore-snippets.test.mjs`](../tests/lore-snippets.test.mjs)**.
- Contains **10 Notice Board rumor lines** mapped to valid districts and categories plus **Dawn / Daylight / Dusk ambience lines** for all **5 districts**.

### Continuity Audit (2026-12-29)
- Audited `data/town.json` (**25 NPCs**), `data/cast.json` (**5 core Confidants**), `data/extended-cast.json` (**18 extended arcs**), and `data/goods.json` (**9 goods**) without modifying any existing IDs.
- **Result:** **0 missing IDs** and **0 name mismatches** across all four canonical datasets.
- `vault-landing`, `moonstone-seal`, and `sunbloom-elixir` align cleanly across `town.json`, `goods.json`, `cast.json`, and `town-history.json`.
- `ashcroft-house` Bram R2 unlock gate matches consistently across `town.json`, `bramblewick_map.gd`, and `game_state.gd`.

---

## 8. People of Bramblewick (25 Residents & Ancient Ties)

Bramblewick hosts **25 scheduled residents** in [`data/town.json`](../data/town.json): **5 core economic Confidants**, **18 characters with extended 3-beat arcs** ([`docs/extended-cast-bible.md`](extended-cast-bible.md)), and **7 residents with standalone friendship stories**.

### Romance Eligibility Split (Strict Canon)
- **6 Single Adult Women:** Tamsin Rook, Sera Halvors, Mireille Vance, Kestra Ironbell, Lyra Saltwind, Aurelia Ash-Fane.
- **6 Single Adult Men:** Orin Vane, Doran Kestrel, Lord Bramwell Ashcroft, Calder Fen, Torin Gale, Veyl Thorne.
- **13 Friendship-Only / Ineligible Residents:** Corvus Ashcroft (*married*), Marta Kettle (*partnered*), Pip Rook (*minor, age 16*), Hob Bellows (*married*), Nell Wick (*aromantic*), Abbess Solenne Vael (*sworn vow elder*), plus Ida Moss, Vessa Pike, Linn Ferris, Lady Auda Mere, Kit Sallow, Yusuf Reed, and Lev Finch (*friendship only*).

### Core Theme of Ancient Ties
Every single resident's personal reason to stay in Bramblewick is cataloged in `characterTies` inside [`data/town-history.json`](../data/town-history.json). No one loves Bramblewick because it is safe or tidy—they love it for the thumbprint ferry book, the warm brick left by the baker's hearth, the felt under the chapel latch, the dogs in the front row of the forge, and the quiet pact never to leave a neighbor alone with the dark.

---

## 9. Visual & Dialogue Style Guide

### Visual Direction — *Sunlit Ink* ([`docs/art-style-guide.md`](art-style-guide.md))
- **Motifs:** The **Brass Ledger crest** anchors the town's visual language—a brass sprig (two-leaf cap pin), a cream envelope/open book (satchel flap), and a single spot of **wax crimson (`#a83333`)**.
- **Color Roles:** Warm gouache cobbles (`#d6be96`), terracotta roofs (`#c86544`), dark-brown ink linework (`#231c1a`), cerulean skies (`#3f8cd6`), and mint glow (`#5be0c2`) strictly reserved for Vault magic and enchanted items.
- **Characters:** Crisp outlines, expressive oversized anime eyes, angular silhouettes legible at `48 × 48` map scale.

### Writing Voice & Dialogue Guardrails
- **Specific, tactile details over grand speeches:** Talk about boot nails, wet tallow, thumbprints, fried-egg miniatures, and four-minute clock drift.
- **Subtlety on ancient lore:** NPCs rarely explain the founding compact in a monologue; they speak about their own small piece of it—a sound in their jaw, a pencil mark, a second stamp.
- **Consistent time & economy language:** Use `Daylight`, `Dusk`, and `Dawn`; quote gold in whole gold or exact cents; respect `Day Fourteen Dusk` as the Audit reckoning.

---

## 10. Glossary of Terms & In-World Idioms

- **Audit Bell:** The central brass bell of Guild Square rung on Day 14 Dusk; originally tuned to calm the Hollow Throat.
- **Blue Flame:** Warning glow of damp vault air bending a tallow lamp before tidal surge or bad air hits.
- **Double-Tick:** Tamsin Rook's chalk mark on solid flagstone (*"Double chalk tick means solid flagstone. Single tick means run."*).
- **Hollow Throat:** Old charter name for the breathing subterranean cavity beneath Bramblewick.
- **Owl Seal:** Wax emblem of House Ashcroft and the older suppressed charters.
- **Two Short, One Long:** Bell-diver knocking signal meaning *coming home*—heard both underwater and behind the sealed lower door.
- **Warm Brick:** Yusuf Reed's freeze-winter tradition of wrapping a heated hearth brick for night porters and travelers.

---

## 11. Canon & Maintenance Rules

1. **Data is the single source of truth:** Any change to venues, NPCs, schedules, items, tracks, or lore facts goes into `data/*.json` first.
2. **Always sync Godot snapshots:** Run `npm run sync:godot-data` after editing any canonical JSON file, and verify with `npm run check:godot-data`.
3. **Always run tests:** `npm test` validates cross-references across `town.json`, `cast.json`, `extended-cast.json`, `goods.json`, `economy.json`, `business-tracks.json`, `aesthetic.json`, and `town-history.json`.
4. **Preserve romance boundaries:** Pip Rook (`minor`), married/partnered residents, aromantic Nell Wick, and sworn-vow Solenne Vael remain strictly ineligible in all future arcs and scenes.
