# Guild Ledger — Town Cast & First Audit (Draft v1.0)

> **Task:** Draft the town cast and first Audit (`0c9eea5f-5249-4126-90f7-9c7de3f7c9c4`)  
> **Author:** Sable  
> **Status:** Ready for Lead review pass  
> **Companion Data:** [`data/cast.json`](../data/cast.json), [`data/audit-cycle-1.json`](../data/audit-cycle-1.json)  
> **Validation Tests:** [`tests/cast-and-audit-data.test.mjs`](../tests/cast-and-audit-data.test.mjs)  
> **Locked Spine Reference:** [`docs/day-loop-and-audit-calendar.md`](day-loop-and-audit-calendar.md)

---

## 1. Cast Roster Overview (First Five Characters)

Composition matches the task brief exactly: **2 adventurers**, **2 merchants**, **1 noble**.  
Each character owns a **distinct, non-overlapping economic hook** so no bond duplicates another's mechanical role.

| ID | Name | Role | Domain / Economic Hook | Core Want | Signature Bond Payoff | Sim Status |
|---|---|---|---|---|---|---|
| `orin` | **Orin Vane** | Adventurer (Quartermaster) | **`DELVE_COST_AND_VOLUME`** — Entry fees & bonus loot drops | Recover his lost squad's bronze survey plates from the Sunken Vault to prove the Guild buried the incident. | R1 cuts T1/T2 delve fees (`60→40g`, `150→110g`) + early T2 unlock; R2 adds **+1 bonus loot item** per delve. | `locked-vs-core` (in `SIM_CONFIG`) |
| `tamsin` | **Tamsin Rook** | Adventurer (Lantern-Runner) | **`DELVE_RISK_AND_EXTRACTION`** — Hazard mitigation & rare Push-Room extraction | Buy out her younger sister's indenture to the Wardens with clean salvage—never letting greenhorns die for cheap trinkets. | *Rope-and-Chalk Salvage*: halves hazard loss rate, recovers a lost hazard item at `50%` base salvage value, and improves T2 Room 3 (`Moonstone Seal`) extraction odds. | `draft-expansion` (proposed add-on) |
| `sera` | **Sera Halvors** | Merchant (Street Broker) | **`COUNTER_MARGIN_AND_TRAFFIC`** — Trend foresight, retail price, & customer count | Pay off her late mother's ledger debt to the Wharf Syndicate and open an honest stall without gouging. | R1 previews tomorrow's Market Trend; R2 grants **`+10%` sale price & `+10%` accept** on Standard/Bold; R3 adds **+1 customer** per shift. | `locked-vs-core` (in `SIM_CONFIG`) |
| `doran` | **Doran Kestrel** | Merchant (Caravan Factor) | **`INVENTORY_ROTATION_AND_LIQUIDITY`** — Dead-stock swaps & odd-lot restocks | Keep his three aging pack-mules and northern road open after the Guild spiked toll-gate bonds on small caravans. | *Caravan Consignment Swap*: once per cycle, trade unsold shelf stock at **`85%` base value** (vs. `50%` pawn) into Audit-qualified category goods or a 2-item odd-lot bundle. | `draft-expansion` (proposed add-on) |
| `bram` | **Lord Bramwell "Bram" Ashcroft** | Noble (Disgraced Patron) | **`AUDIT_LEVERAGE_AND_WHOLESALE`** — Wholesale floor, credit, & Audit mercy | Block his cousin on the Audit Council from foreclosing the Lower Market ward to build private guild warehouses. | R1 drops wholesale ratio (`82% → 72%`); R2 grants **1× Audit Grace Token** (`PROBATION (GRACE)` down to `85%` of `Due`). | `locked-vs-core` (in `SIM_CONFIG`) |

> **Compatibility note:** The three `locked-vs-core` characters (`orin`, `sera`, `bram`) already live in `src/sim/config.mjs` and match every constant in `docs/day-loop-and-audit-calendar.md` verbatim. The two `draft-expansion` characters (`tamsin`, `doran`) are intentionally scoped so they do **not** alter any locked Cycle 1 balance math until Lead approves wiring them into `src/sim/`.

---

## 2. Character Dossiers & First Bond Scenes

Every scene below is structured for direct drop-in to the Confidant runner and matches the exact machine-readable payload in [`data/cast.json`](../data/cast.json). All gold amounts are tracked in integer cents (`1g = 100 cents`).

---

### 2.1 Orin Vane — Adventurer *(Quartermaster)*
- **Role:** Retired breach-warden turned Guild cellar quartermaster.
- **Want:** Recover the third survey plate from the **Sunken Vault (Tier 2)** so the Guild must reopen the ledger on his vanished patrol.
- **Favorite Gift Tag:** `consumable` (`herb-tonic`, `scrap-tonic`) — practical field gear beats flattery.
- **Distinct Economic Hook:** `DELVE_COST_AND_VOLUME` — *How cheaply you enter the dungeon and how many items you carry out.*
- **Micro-Boon per Visit:** `+1 Scrap Tonic` (`scrap-tonic`, `30.00g` base stock) + hazard cue for the next delve.
- **Bond Payoff:** R1 drops T1 fee `60g→40g` & T2 fee `150g→110g` (and opens T2 before Day 4). R2 adds **+1 bonus loot item** per delve (`Herb Tonic` T1 / `Copper Reliquary` T2).

#### Scene: *"Chalk on the Cellar Gate"* (`orin-scene-01`)
**Location:** Whispering Cellar archway, rain dripping off the iron lintel.  
**Setup:** Orin sits on an overturned crate scraping verdigris off a notched lantern hook. Two fresh cellar chalk-marks sit beside his boot—one for a stairwell, one crossed out in red wax.

> **Orin:** "You keep bringing back chipped daggers and full purses. Good. Means you didn't stand in the stairwell counting coins."  
> He slides a cloudy glass vial across the crate without looking up.  
> **Orin:** "Guild clerks say the Sunken Vault's sealed till Day Four because of bad air. Lie. Bad air doesn't pry bronze plates off a wall. Why are you really heading down there, shopkeep?"

**Player Choices:**
1. **"For the salvage—and I split what we find fairly."** *(Honest trade)*
   - Effects: `trust.orin +2`, `stock +1 scrap-tonic (0g cost)`, flag `orin_knows_fair_split = true`.
   - Outcome: Orin laughs once, sharp as flint. *"Fair keeps lanterns lit longer than brave. Take this brew—and next time you pay gate silver, ask for the veteran's tally."*
2. **"To pay the Audit before they shutter the street."** *(Pragmatic honesty)*
   - Effects: `trust.orin +1`, `stock +1 scrap-tonic (0g cost)`, `gold -10.00g` (buys a lantern wick for the watchman), flag `orin_owes_watch_favor = true`.
   - Outcome: *"Honest debt's better than proud debt. Slip ten gold to the gate boy for lamp oil and keep your eyes off the wet ledges."*
3. **"Maybe the Guild sealed it for a good reason."** *(Cautious / cold)*
   - Effects: `trust.orin +0`, `stock +1 scrap-tonic (0g cost)`, `gold +0.00g`.
   - Outcome: Orin caps his tin. *"Sure. Clerks always tell the truth right before they lock a door. Drink the tonic anyway; damp rots lungs faster than rumors."*

---

### 2.2 Tamsin Rook — Adventurer *(Lantern-Runner)*
- **Role:** Fast-footed freelance scout who maps shifting corridors before full crews descend.
- **Want:** Buy out her younger sister Pip's indenture paper (`1,200g` Warden bond) using honest dungeon salvage—never crooked fencing.
- **Favorite Gift Tag:** `relic` or `armor` (`amber-compass`, `silver-buckler`).
- **Distinct Economic Hook:** `DELVE_RISK_AND_EXTRACTION` — *Protecting the haul you already grabbed and improving rare Push-Room recovery.*
- **Micro-Boon per Visit:** Reveals the next delve's hazard tag (`damp-rot`, `mimic-lock`, or `loose-shale`) and marks `1×` next `tier-1` salvage item for a `+10%` counter pitch bonus.
- **Bond Payoff:** *Rope-and-Chalk Salvage* — halves hazard item-loss odds inside delves; if a hazard still triggers, Tamsin recovers the dropped item at `50%` base salvage value instead of losing it outright, and improves Tier 2 Room 3 (`Moonstone Seal`) pull reliability.

#### Scene: *"The Half-Burnt Map"* (`tamsin-scene-01`)
**Location:** Back alley behind the lantern-maker's shuttered window, Dusk.  
**Setup:** Tamsin kneels over a waxcloth bundle, re-tying a frayed grapple knot with her teeth. A stamped **Warden Indenture Receipt** peeks from her belt pouch before she tucks it away.

> **Tamsin:** "Don't stare at the red stamp. Pip owes three winters to the watch-house unless I clear the bond in silver—*clean* silver. The floor shifts at midnight, and half the crews leave their best finds in a mimic-lock because they panic when the lamp gutters."  
> She taps a stub of white chalk against your knuckles.  
> **Tamsin:** "Want to walk out with everything you touch? Buy me proper rope oil and I'll mark the false hinges before you go in."

**Player Choices:**
1. **"Spot me the chalk marks—I'll fund your rope oil now."** *(Invest in safety)*
   - Effects: `trust.tamsin +2`, `gold -35.00g`, flag `tamsin_hazard_tip_ready = true`, unlocks `tamsin_rope_chalk_discount` preview.
   - Outcome: Tamsin grins like a fox. *"Deal. Next floor you step on, follow the double-tick on the mortar. And tell nobody I sell to a shopkeep with soft boots."*
2. **"Let's trade info: I'll watch for your sister's creditor at the counter."** *(Mutual network)*
   - Effects: `trust.tamsin +1`, flag `tamsin_watching_indenture = true`, next `tier-1` salvage counter sale `+10%` tag.
   - Outcome: *"Sharp ears. If a grey-coat asks for a `Moonstone Seal` by name, don't haggle—just remember his face."*
3. **"Sounds risky. Just sell me whatever you pull loose."** *(Purely transactional)*
   - Effects: `trust.tamsin +0`, `stock +1 amber-compass (42.50g cost, 50% base)`, `gold -42.50g` (optional; skipped safely if gold < 42.50g).
   - Outcome: She tosses the compass neatly. *"Fine. Cash talks quieter than friendship anyway."*

---

### 2.3 Sera Halvors — Merchant *(Street Broker)*
- **Role:** Sharp-tongued market crier and independent price broker operating off a folded ledger desk.
- **Want:** Pay off her late mother's lingering debt to the Wharf Syndicate and win a clean brokerage stall license on the main square.
- **Favorite Gift Tag:** `relic` (`copper-reliquary`, `amber-compass`).
- **Distinct Economic Hook:** `COUNTER_MARGIN_AND_TRAFFIC` — *Forecasting demand trends, lifting accepted retail prices, and bringing more buyers through your door.*
- **Micro-Boon per Visit:** Previews tomorrow's Market Trend at Dawn + gives a customer patience cue for the next counter shift.
- **Bond Payoff:** R1 unlocks next-day Market Trend forecast; R2 grants **`+10%` sale price and `+10%` accept** on Standard/Bold stances; R3 adds **+1 customer** on every `COUNTER` shift.

#### Scene: *"Coffee for the Rumor Mill"* (`sera-scene-01`)
**Location:** Corner awning overlooking the Guild Square notice board, just before Dawn bell.  
**Setup:** Sera balances two tin cups on a crate lid while scribbling tally marks in a pocket book whose cover is bound in patched blue cloth.

> **Sera:** "Three buyers walked past your shutters yesterday because they thought you only sold rust and cellar-water. Meanwhile, the patrol captain's already grumbling about cracked blades before tomorrow's requisition."  
> She tilts her cup toward the wet cobblestones.  
> **Sera:** "The Wharf Syndicate thinks I'll fold before month's end and hand them my mother's stall. I won't—not if one shop on this street learns when to raise a price and when to smile. So: how do you price a rumor?"

**Player Choices:**
1. **"Fair prices today, loyal buyers tomorrow. Tell me what moves."** *(Trust-first merchant)*
   - Effects: `trust.sera +2`, flag `sera_trend_preview_unlocked = true`, reveals next day's Market Trend.
   - Outcome: Sera closes her book with a satisfied snap. *"Music to a broker's ears. Here—keep an eye on the patrol ledger tomorrow morning. Smithy steel's going to sing."*
2. **"We split the edge: buy me a coffee, I'll send nobles your way."** *(Business partners)*
   - Effects: `trust.sera +1`, `gold -15.00g` (treats the notice-board runner), flag `sera_trend_preview_unlocked = true`.
   - Outcome: *"Generous with small coin—smart. That boy hears every Guild clerk before the wax dries."*
3. **"Keep your rumors. I set my own prices at the counter."** *(Stubborn solo)*
   - Effects: `trust.sera +0`, flag `sera_challenged_price_sense = true`.
   - Outcome: *"Suit yourself. Just don't act surprised when you discount a tonic right before a fever scare."*

---

### 2.4 Doran Kestrel — Merchant *(Caravan Factor)*
- **Role:** Weathered road-merchant hauling north-route goods by pack-mule between border posts and the Guild Quarter.
- **Want:** Keep his three aging mules fed and his route charter alive after the Guild hiked toll-gate bonds on independent caravans.
- **Favorite Gift Tag:** `weapon` or `consumable` (`iron-dagger`, `herb-tonic`).
- **Distinct Economic Hook:** `INVENTORY_ROTATION_AND_LIQUIDITY` — *Converting slow/dead shelf stock into Audit-qualified goods at `85%` base value (instead of `50%` emergency pawn) and offering capped odd-lot restocks.*
- **Micro-Boon per Visit:** Reveals one **Odd-Lot Restock Offer** (`1×` random item offered at `75%` base value for that day's Dawn only; still limited so flipping alone cannot beat the Audit).
- **Bond Payoff:** *Caravan Consignment Swap* — once per Audit cycle, swap up to `2` unsold shelf items at **`85%` base value** into another category needed for the Audit stock assortment or a bulk-discount restock credit.

#### Scene: *"Three Mules and a Broken Axle"* (`doran-scene-01`)
**Location:** Muddy wagon yard beside the South Toll Arch, Dusk.  
**Setup:** Doran cinches a frayed leather strap across a canvas-covered pannier stacked with unsold pots, tin lanterns, and a gleaming **`Silver Buckler`** wrapped in oiled burlap.

> **Doran:** "Guild gate-master doubled the road bond overnight. Says small caravans 'clutter the customs ledger.' Clutter! Wait till winter hits and they wonder who hauled their lamp tallow and iron nails."  
> He pats the nearest mule's grey muzzle, eyeing the dust on your apron.  
> **Doran:** "Bet you've got dead stock sitting at the back of your shelf that the locals ignore. Don't let the Auditor pawn it for half at Day Fourteen. Let me haul it north—and I'll drop you what this town *actually* wants."

**Player Choices:**
1. **"Trade straight across—keep my shelves balanced and your wagon light."** *(Unlock rotation)*
   - Effects: `trust.doran +2`, flag `doran_consignment_swap_ready = true`, reveals 1 odd-lot restock offer (`silver-buckler` at `75%` base = `116.25g`).
   - Outcome: Doran spits on his palm and shakes yours firmly. *"Now *that's* road commerce. Come find me before the Auditor bangs his gavel—I'll swap dead weight for fair silver instead of pawn scraps."*
2. **"Take a tonic for the road crew—no charge."** *(Kindness on the road)*
   - Effects: `trust.doran +2`, `stock -1 herb-tonic` *(falls back to `gold -20.00g` feed sack if no `herb-tonic` in stock)*, flag `doran_mules_fed = true`.
   - Outcome: His shoulders drop an inch. *"Old Barley thanks you more than I do. Next pass through, I'll slip an extra buckle or vial under your awning."*
3. **"Only interested if you're selling below catalog."** *(Hard bargain)*
   - Effects: `trust.doran +0`, unlocks one-day odd-lot `silver-buckler` at `120.00g` (`77%` base).
   - Outcome: Doran shrugs, tying the burlap tighter. *"Price is fair, shopkeep. Take it at Dawn or leave it in the rain."*

---

### 2.5 Lord Bramwell "Bram" Ashcroft — Noble *(Disgraced Patron)*
- **Role:** Third son of a fading minor house, quietly backing independent merchants to spite his cousin on the Guild Audit Council.
- **Want:** Prevent his cousin (Auditor Corvus Ashcroft) from foreclosing the Lower Market ward and replacing neighborhood shops with private monopoly depots.
- **Favorite Gift Tag:** `curios` (`moonstone-seal`, `copper-reliquary`).
- **Distinct Economic Hook:** `AUDIT_LEVERAGE_AND_WHOLESALE` — *Lowering Guild wholesale cost basis and providing emergency Audit mercy.*
- **Micro-Boon per Visit:** `+25.00g` (`2,500` cents) immediate referral fee for steering gentry inquiries toward his brokerage.
- **Bond Payoff:** R1 cuts Guild wholesale ratio (`82% → 72%` of base value); R2 grants **1× Audit Grace Token** (`PROBATION (GRACE)` down to `85%` of `Due`, rolling the shortfall onto Cycle `c + 1` at `1.20×` interest).

#### Scene: *"Tea With an Enemy's Cousin"* (`bram-scene-01`)
**Location:** Private booth inside the Gilded Quill reading room, polished brass lamp dimmed low.  
**Setup:** Bram wears velvet that's frayed precisely at the left cuff—kept just neat enough that Guild clerks still stand when he enters. Between two porcelain teacups rests a heavy Guild wholesale voucher stamped with an owl wax seal.

> **Bram:** "My cousin Corvus believes your street will fold on Day Fourteen. He's already drafted the buyout deed in black ink—quite tasteless, really. He hates when common ledgers balance without his signature."  
> He taps the wax voucher twice and slides a small purse of referral coins beside it.  
> **Bram:** "Keep my family out of the monopoly business, and I'll remind the Guild warehouse which price tier old houses still qualify for. Tell me: are you here to survive the Audit, or to beat him at it?"

**Player Choices:**
1. **"To beat him—with clean numbers and a full shelf."** *(Bold partnership)*
   - Effects: `trust.bram +2`, `gold +25.00g` (referral fee), flag `bram_prefers_bold_ledger = true`.
   - Outcome: Bram smiles without showing teeth. *"Splendid. Corvus respects mercy never and arithmetic rarely. Take the referral silver—and mention the owl seal next time you restock."*
2. **"Help me keep the doors open first; we can gloat on Day Fifteen."** *(Grounded realism)*
   - Effects: `trust.bram +1`, `gold +25.00g` (referral fee), flag `bram_pragmatic_ally = true`.
   - Outcome: *"Sensible. Pride makes terrible collateral. Do stay solvent, won't you?"*
3. **"I don't need noble favors attached to my ledger."** *(Independent pride)*
   - Effects: `trust.bram +0`, `gold +25.00g` (still honors micro-boon per Locked Spec v1.0).
   - Outcome: Bram inclines his head a fraction. *"Refreshingly bristly. Keep the finder's fee regardless—I never welsh on a posted notice. My booth remains open when the ink turns red."*

---

## 3. First Audit Stock Requirement (Cycle 1 — Day 14 Dusk)

### 3.1 Core Liquid Reckoning (Locked Spec v1.0 — Unchanged)
- **Gross Target:** **`4,000.00g`** (`400,000` cents)
- **Bond Relief:** **`80.00g`** (`8,000` cents) per total Confidant rank, capped at `15%` (**`600.00g`** / `60,000` cents max)
- **Emergency Pawn Rate:** **`50%`** (`0.50`) of base value on unsold stock
- **Honorary Pass Threshold:** `>= ceil(1.25 × Due)`
- **Bram R2 Grace Floor:** `>= ceil(0.85 × Due)`

### 3.2 First Audit Stock Requirement — *"Charter Shelf Assortment"*
In addition to the liquid gold target above, the First Guild Audit verifies that the player's shop operates as a **genuine multi-trade guild storefront** rather than a one-item speculation stall.

| Parameter | Requirement | Notes |
|---|---|---|
| **Assortment Name** | **Charter Shelf Assortment** | Inspected at Cycle 1, Day 14 Dusk |
| **Required Categories** | **`apothecary`, `smithy`, `curios`** | All 3 licensed categories represented |
| **Minimum Qualifying Units** | **`3` units** (`1` per category) | Any item matching that category in `data/goods.json` |
| **Minimum Assortment Base Value** | **`260.00g`** (`26,000` cents) | Sum of base values of the 3 displayed items |
| **Canonical Starter-Tier Bundle** | `1× Herb Tonic` (`55g`) + `1× Iron Dagger` (`85g`) + `1× Copper Reliquary` (`120g`) | Exactly **`260.00g`** (`26,000` cents) base value |
| **Audit-Rush Fair Alternative** | Satisfied if **at least `1` unit of each category** was *either* held on shelf at Day 14 Dusk **or** recorded as a completed `SALE` in the Cycle 1 ledger | Prevents penalizing players who legitimately sell out during Day 14's `+15%` Audit Rush! |

### 3.3 Outcomes (Designed to Harmonize with Locked Spec v1.0)
- **Full Display Bonus (all 3 categories physically on shelf at Day 14 Dusk, `>= 260.00g` base):** Earns **`+100.00g` Charter Seal Rebate** credited after the Audit verdict (or `+1` Guild Prestige on `HONORARY PASS`).
- **Proof-of-Trade Pass (sold all 3 categories during Cycle 1, even if shelf ran dry on Day 14):** Standard Audit grading, **no penalty**.
- **Unbalanced Ledger Warning (missing a category on both shelf *and* ledger):** Does **not** convert a `CLEAN PASS` into instant foreclosure. Instead flags **`UNBALANCED_LEDGER`**, applying a temporary `+5%` Cycle 2 surcharge that clears immediately if the player stocks all 3 categories by Cycle 2, Day 2 Dusk.

> **Why this works with existing balance assertions:** In `scripts/verify-cycle-1.mjs`, the Sample Player trades all 3 categories early and finishes Day 14 Dusk with `340g` base stock (cleanly clearing the assortment). Meanwhile, the Counter-Only wholesale flipper (`Copper Reliquary` only) fails **both** the liquid check and the Charter Shelf Assortment, reinforcing the multi-pillar loop.

---

## 4. Open Integration Follow-Ups (For Lead / Ivo)
1. **Wire `tamsin` and `doran` into `src/sim/`:** Add a follow-up task once Lead approves the cast roster (`NPCS`, bond scene runner, Tamsin's hazard mitigation hook, Doran's once-per-cycle consignment swap).
2. **Wire `data/audit-cycle-1.json` into `src/sim/audit.mjs`:** Add optional `assortment` check returning `{ assortmentMet, fullDisplayBonus, missingCategories, rebateCents }` without breaking any existing `day-loop.test.mjs` or `verify-cycle-1.mjs` assertion.
3. **Host git install:** Still noted in `docs/day-loop-and-audit-calendar.md` §10.1 (`git` not installed on `Memewagon`).
