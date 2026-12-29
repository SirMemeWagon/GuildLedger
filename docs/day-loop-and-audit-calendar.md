# Guild Ledger — Day Loop & Audit Calendar (Locked Spec v1.0)

> **Status:** Locked for Vertical Slice (Cycle 1)  
> **Owner:** Maren (Master of the Crew)  
> **Verification Harness:** [`scripts/verify-cycle-1.mjs`](../scripts/verify-cycle-1.mjs) — run `node scripts/verify-cycle-1.mjs` (19/19 assertions passing)

---

## 1. Purpose & Design Pillars

This document locks the spine of **Guild Ledger**:
1. **Fixed Calendar Urgency (Persona):** Every Guild Audit falls on a hard, visible **14-day deadline**. Time is the primary currency.
2. **Risk/Reward Shopkeeping (Recettear):** Only **liquid gold** cleanly pays the Guild. Unsold shelf stock does not save you at full value, and wholesale flipping alone cannot beat the Audit.
3. **Bonds Convert Into Economic Power:** Spending a slot on a Confidant is never flavor-only. Each rank directly improves **supply** (Orin), **margin & throughput** (Sera), or **cost basis & Audit leverage** (Bram).
4. **No Soft-Locks, No Single-Action Cheese:** Running broke triggers an emergency 0g shallow scavenge. Pure delving, pure counter-flipping, pure bonding, and timid Tier-1-only play all fail or scrape Probation.

---

## 2. Locked Constants (Single Source of Truth)

| Constant | Value | Notes |
|---|---:|---|
| `cycleDays` | `14` | Fixed days per Guild Audit cycle (Days 1–14) |
| `slotsPerDay` | `2` | `Daylight` (AM) and `Dusk` (PM) |
| `playerSlotsPerCycle` | `27` | Days 1–13 have 2 slots (`26`); Day 14 has `Daylight` (`1`) + `Dusk = AUDIT` |
| `startingGold` | `300g` | Liquid cash at Cycle 1, Day 1 Dawn |
| `startingStockBase` | `400g` | 2× Herb Tonic (`55g`), 2× Iron Dagger (`85g`), 1× Copper Reliquary (`120g`) |
| `grossTargetBase` (`B`) | `4,000g` | Cycle 1 gross Audit target |
| `escalationFactor` (`G`) | `1.90` | Geometric cycle multiplier, rounded to nearest `50g` *(tuned from `1.65` in task `37f83a7b`)* |
| `bondReliefPerRank` | `80g` | Flat Audit reduction per total Confidant rank across all NPCs |
| `bondReliefCapFrac` | `0.15` | Hard cap (`15%` of `GrossTarget`, floored) so bonds cannot trivialize Audits |
| `pawnRate` | `0.50` | Emergency Audit liquidation value for unsold stock (`50%` of base value) |
| `honoraryMult` | `1.25` | `LiquidGold >= ceil(1.25 * Due)` awards Honorary Pass |
| `graceFloorFrac` | `0.85` | Minimum liquid ratio for Bram R2 Grace Token (`PROBATION (GRACE)`) |
| `wholesaleRatio` | `0.82` | Standard restock cost as fraction of item base value (`0.72` with Bram R1) |
| `trustThresholds` | `[0, 2, 5, 9]` | Cumulative Trust required for Confidant Ranks `0, 1, 2, 3` |

---

## 3. Fixed 14-Day Cycle & Daily Phase Loop

```mermaid
flowchart LR
    Dawn["Dawn (Free / Auto)\n- Advance Day & Days Left\n- Roll Market Trend\n- Shift Dungeon Floors\n- Update NPC Availability"] --> AM["Daylight Slot\nChoose: COUNTER | DELVE | BOND"]
    AM --> Check14{"Is it Day 14?"}
    Check14 -- No --> PM["Dusk Slot\nChoose: COUNTER | DELVE | BOND\n(Daily limits apply)"]
    PM --> NextDay["Night -> Next Day Dawn"]
    NextDay --> Dawn
    Check14 -- Yes --> Audit["Day 14 Dusk: GUILD AUDIT\nReckoning Formula & Grade"]
```

### 3.1 Dawn (Automatic, 0 slots)
- Decrements `Days Left until Audit` (Days 1–14).
- Rolls the day's **Market Trend** (`+25%` to `+35%` category surge, `1.00×` calm, `0.85×` supply glut, or `+15%` all on Day 14 Audit Rush).
- **Optional Free Action before choosing a slot:** Wholesale restock from the Guild Catalog at `82%` of base value (`72%` with Bram R1).
- **Deadline Warnings (UI):**
  - **Day 11 Dawn:** Amber banner — *"Audit in 3 days."*
  - **Day 13 Dawn:** Crimson banner — *"Final full day before Audit."*
  - **Day 14 Dawn:** Flashing seal — *"Audit Tonight at Dusk."*

### 3.2 Daily Slot Limits
- **2 slots per day** (`Daylight`, `Dusk`) on Days 1–13; **1 slot** (`Daylight`) on Day 14.
- **`DELVE` limit:** Max **1 per day** (physically taxing; pairs cleanly with `COUNTER` or `BOND`).
- **`BOND` limit:** Each Confidant may be visited **at most once per day**.
- **`COUNTER` limit:** May be run in both slots, but the **2nd shift on the same day** serves **1 fewer base customer** (`3 → 2`, foot-traffic lull).

---

## 4. The Three Daily Actions

### 4.1 `COUNTER` (Shop Shift — 1 slot)
- **Customers served:** `3` on the first shift of the day, `2` on a second shift the same day. **Sera Rank 3** adds `+1` customer to every shift.
- **Display priority:** Player selects which shelf items to offer (modeled in the harness by putting highest `base × trendMult` items first).
- **Pricing Stances (Recettear-lite):**

| Stance | Price Mult | Base Accept Rate | Accept w/ Sera R2 | Expected Sales (3 cust) |
|---|---:|---:|---:|---:|
| **Fair** | `1.05×` | `95%` | `95%` | `3` |
| **Standard** | `1.20×` | `80%` | `90%` | `2` (`3` w/ Sera R2) |
| **Bold** | `1.40×` | `50%` | `65%` | `2` (`2` w/ Sera R2) |

> **Deterministic modeling note:** In `verify-cycle-1.mjs`, expected sales per shift use `max(1, round(customers × acceptRate))`. That cleanly captures Sera R2 converting a typical `3 × 0.80 = 2.4 → 2` shift into `3 × 0.90 = 2.7 → 3`. In live gameplay, each customer rolls accept/balk individually (a rejected customer keeps the item on the shelf and consumes 1 customer slot).

- **Sale Price Formula:**
  ```text
  price = round(item.base × effectiveTrendMult(item, trend) × stance.mult × seraBonus)
  ```
  where `seraBonus = 1.10` if Sera Rank ≥ 2, else `1.00`.
- **Trend Matching:**
  - Matching category (`apothecary`, `smithy`, `curios`) gets the surge multiplier (`1.25×`–`1.35×`).
  - `all` applies to every item (Day 14: `1.15×`).
  - Glut (`mult < 1.0`, Day 7: `0.85×`) penalizes every item, making Day 7 an intentional `BOND`/`DELVE` day.

### 4.2 `DELVE` (Shifting Dungeon Run — 1 slot, max 1/day)
Margin comes primarily from delving, not wholesale flipping.

| Floor | Unlock | Entry Fee (Base / Orin R1) | Safe Loot Base | Push Room 3 Bonus | Hazard Risk |
|---|---|---:|---:|---:|---|
| **Tier 1 — Whispering Cellar** | Day 1 | `60g` / `40g` | `260g` (3 items) | N/A | Low (15%, lose 1 item) |
| **Tier 2 — Sunken Vault** | Day 4 **or** Orin R1 | `150g` / `110g` | `420g` (3 items) | `+230g` Moonstone Seal | Medium (25%, lose 1 item; push bust risks extra slot) |

- **Orin R2 Perk:** Adds **+1 bonus salvage item** per delve (`Herb Tonic 55g` on T1, `Copper Reliquary 120g` on T2).
- **Soft-Lock Protection:** If `gold < fee` when selecting `DELVE`:
  - Tier 2 falls back to Tier 1.
  - If `gold < Tier 1 fee`, entry fee drops to **`0g` (Emergency Shallow Scavenge)** and yields 2 starter items (`Herb Tonic 55g` + `Iron Dagger 85g` = `140g` base). A player can **never** get stuck at 0g/0 stock.
- **Floor Floor Rule:** A hazard event never empties the haul below `1` item.

### 4.3 `BOND` (Confidant Visit — 1 slot, max 1/NPC/day)
- **Action Cost:** `0g` standard hangout (`+1` Trust). Optional **Gift** costs `40g` (`+2` Trust total).
- **Rank Thresholds (Vertical Slice Cap = Rank 3):**
  - `R0 → R1`: `2` Trust
  - `R1 → R2`: `5` cumulative Trust (`+3`)
  - `R2 → R3`: `9` cumulative Trust (`+4`)
- **Immediate Micro-Boon (no dead turns):**
  - **Orin:** `+1 Scrap Tonic` (`30g` base stock) + delve hazard warning.
  - **Sera:** Reveals **tomorrow's Market Trend** at Dawn + customer patience cue.
  - **Bram:** `+25g` referral fee immediately.

| Confidant | Economic Domain | Rank 1 | Rank 2 | Rank 3 |
|---|---|---|---|---|
| **Orin** (Quartermaster) | **Supply (`DELVE`)** | T1 fee `60→40g`, T2 fee `150→110g`, early T2 unlock | `+1` bonus loot item per delve (`+55g` T1 / `+120g` T2 base) | *(Post-VS: T3 preview & free extraction charm)* |
| **Sera** (Broker) | **Margin (`COUNTER`)** | Preview next day's Market Trend | `+10%` sale price **and** `+10%` accept on Standard/Bold | `+1` customer per `COUNTER` shift |
| **Bram** (Patron) | **Leverage (`AUDIT`)** | Wholesale cost `82% → 72%` of base value | **1× Audit Grace Token** (allows `PROBATION (GRACE)` down to `85%` of `Due`) | *(Post-VS: Consignment credit line)* |

---

## 5. Vertical Slice Item Catalog (6 Core Items + 1 Micro-Boon)

| Item | Category | Base Value | Wholesale (82%) | Wholesale w/ Bram R1 (72%) | Primary Source |
|---|---|---:|---:|---:|---|
| Scrap Tonic | `apothecary` | `30g` | — | — | Orin Bond micro-boon |
| Herb Tonic | `apothecary` | `55g` | `45g` | `40g` | Start, T1 Delve, Wholesale |
| Sunbloom Elixir | `apothecary` | `115g` | `94g` | `83g` | T2 Delve, Wholesale |
| Iron Dagger | `smithy` | `85g` | `70g` | `61g` | Start, T1 Delve, Wholesale |
| Warded Blade | `smithy` | `185g` | `152g` | `133g` | T2 Delve, Wholesale |
| Copper Reliquary | `curios` | `120g` | `98g` | `86g` | Start, T1/T2 Delve, Wholesale |
| Moonstone Seal | `curios` | `230g` | `189g` | `166g` | T2 Push Room 3 |

---

## 6. Audit Pass / Fail Formula

Evaluated at **Day 14 Dusk**.

### 6.1 Formulas

```text
GrossTarget(c) = round_50(4000 × 1.90^(c - 1))

BondRelief(c)  = min(TotalBondRanks × 80, floor(0.15 × GrossTarget(c)))

Due(c)         = GrossTarget(c) - BondRelief(c)

PawnValue      = floor(sum(remainingStock.base) × 0.50)
```

### 6.2 Grading Table (Evaluated Top-to-Bottom)

| Grade | Condition | Consequence |
|---|---|---|
| **`HONORARY PASS`** | `LiquidGold >= ceil(1.25 × Due)` | Pay `Due`, keep surplus, `+1` Guild Prestige, unlock bonus contract. |
| **`CLEAN PASS`** | `LiquidGold >= Due` | Pay `Due`, keep surplus, advance to Cycle `c + 1` with no penalty. |
| **`PROBATION (PAWN)`** | `LiquidGold < Due` **AND** `LiquidGold + PawnValue >= Due` | Auto-pawn enough stock at `50%` base value to cover shortfall; advance with **`110g` working-capital stipend** and **`+5%` surcharge** on next cycle (max 1× while on Final Notice). |
| **`PROBATION (GRACE)`** | `LiquidGold < Due` **AND** Bram R2 Grace active **AND** `LiquidGold >= ceil(0.85 × Due)` | Pay all `LiquidGold`, roll shortfall onto Cycle `c + 1` at `1.20×` interest; set **Final Notice** flag. |
| **`FAIL`** | Otherwise (or any shortfall while on **Final Notice**) | **Foreclosure.** End run with Audit Ledger Summary (Cycles cleared, peak gold, net margin, ranks, cause). |

### 6.3 Multi-Cycle Escalation Preview (Cycles 1–4)

| Cycle | Gross Target | Max Bond Relief (`15%`) | Min Possible `Due` |
|---:|---:|---:|---:|
| **1** | `4,000g` | `600g` | `3,400g` |
| **2** | `7,600g` | `1,140g` | `6,460g` |
| **3** | `14,450g` | `2,167g` | `12,283g` |
| **4** | `27,450g` | `4,117g` | `23,333g` |

---

## 7. Paper Walkthrough — Full 14-Day Cycle 1 (Sample Player)

This canonical run represents a **balanced, realistic player** (uses all three actions, hits one Tier 2 hazard loss on Day 6, takes one conservative `fair` shift on Day 13 PM, pushes Room 3 once on Day 11, and avoids selling during the Day 7 glut). All figures match `node scripts/verify-cycle-1.mjs` to the single gold piece.

- **Starting state:** `300g` gold, `5` items (`400g` base), Bonds `O0 / S0 / B0`.
- **Canonical Market Trend Calendar:**
  - D1 Calm · D2 Apothecary `+25%` · D3 Smithy `+25%` · D4 Quiet (T2 opens) · D5 Curios `+30%` · D6 Apothecary `+25%` · D7 Glut `-15%` · D8 Smithy `+25%` · D9 Curios `+30%` · D10 Apothecary `+25%` · D11 Quiet (`3d left`) · D12 Smithy `+30%` · D13 Curios `+35%` · D14 All `+15%` (`AUDIT DUSK`).

| Day | Slot | Action | Gold Δ | Gold After | Stock # | Notes |
|---|---|---|---:|---:|---:|---|
| D01 | AM | `DELVE T1` | `-60g` | `240g` | 8 | `+3` items (`260g` base) |
| D01 | PM | `COUNTER (std)` | `+288g` | `528g` | 6 | 2/3 sold: 2× Copper Reliquary (`144g` ea) |
| D02 | AM | `COUNTER (std)` | `+204g` | `732g` | 4 | 2/3 sold: 2× Iron Dagger (`102g` ea) |
| D02 | PM | `BOND Orin` | `0g` | `732g` | 5 | Trust 1; `+1` Scrap Tonic (`30g`) |
| D03 | AM | `DELVE T1` | `-60g` | `672g` | 8 | `+3` items (`260g` base) |
| D03 | PM | `BOND Orin` | `0g` | `672g` | 9 | Trust 2 → **Rank 1** (T1 `40g`, T2 `110g`) |
| D04 | AM | `DELVE T2` | `-110g` | `562g` | 12 | `+3` items (`420g` base) |
| D04 | PM | `BOND Sera` | `0g` | `562g` | 12 | Trust 1; next trend revealed |
| D05 | AM | `COUNTER (std)` | `+409g` | `971g` | 10 | 2/3 sold: Warded Blade (`222g`), Reliquary (`187g`, +30%) |
| D05 | PM | `BOND Sera` | `0g` | `971g` | 10 | Trust 2 → **Rank 1** (trend forecast active) |
| D06 | AM | `DELVE T2 (hazard)` | `-110g` | `861g` | 12 | Hazard lost 1 item; `+2` items (`235g` base) |
| D06 | PM | `COUNTER (std)` | `+346g` | `1,207g` | 10 | 2/3 sold: 2× Sunbloom Elixir (`173g` ea, +25%) |
| D07 | AM | `BOND Bram` | `+25g` | `1,232g` | 10 | Skips `-15%` glut; Trust 1; `+25g` referral |
| D07 | PM | `BOND Orin` | `0g` | `1,232g` | 11 | Trust 3; `+1` Scrap Tonic (`30g`) |
| D08 | AM | `COUNTER (std)` | `+288g` | `1,520g` | 9 | 2/3 sold: 2× Copper Reliquary (`144g` ea) |
| D08 | PM | `BOND Sera+Gift` | `-40g` | `1,480g` | 9 | Trust 4 (`+2`) |
| D09 | AM | `DELVE T2` | `-110g` | `1,370g` | 12 | `+3` items (`420g` base) |
| D09 | PM | `BOND Bram` | `+25g` | `1,395g` | 12 | Trust 2 → **Rank 1** (`72%` wholesale); `+25g` |
| D10 | AM | `COUNTER (std)` | `+395g` | `1,790g` | 10 | 2/3 sold: Warded Blade (`222g`), Sunbloom (`173g`, +25%) |
| D10 | PM | `BOND Sera` | `0g` | `1,790g` | 10 | Trust 5 → **Rank 2** (`+10%` price & accept) |
| D11 | AM | `DELVE T2+` | `-110g` | `1,680g` | 14 | Pushed Room 3; `+4` items (`650g` base incl. Moonstone Seal) |
| D11 | PM | `BOND Orin+Gift` | `-40g` | `1,640g` | 15 | Trust 5 → **Rank 2** (`+1` bonus item/delve) |
| D12 | AM | `COUNTER (std)` | `+779g` | `2,419g` | 12 | **3/3 sold** (Sera R2!): Blade (`317g`), Seal (`304g`), Reliquary (`158g`) |
| D12 | PM | `DELVE T2` | `-110g` | `2,309g` | 16 | Orin R2 bonus! `+4` items (`540g` base) |
| D13 | AM | `COUNTER (std)` | `+672g` | `2,981g` | 13 | 3/3 sold: Blade (`244g`), 2× Reliquary (`214g` ea, +35%) |
| D13 | PM | `COUNTER (fair)` | `+320g` | `3,301g` | 11 | 2/2 sold (lull): Reliquary (`187g`), Sunbloom (`133g`) |
| D14 | AM | `COUNTER (fair)` | `+379g` | `3,680g` | 8 | 3/3 sold (+15% all): Sunbloom (`153g`), 2× Dagger (`113g` ea) |
| **D14** | **PM** | **GUILD AUDIT** | **`-3,600g`** | **`80g`** | **8** | **Final Ranks `O2 / S2 / B1` (5 total → `400g` relief). `CLEAN PASS`!** |

**Takeaway:** The sample player reaches `3,680g` against `3,600g` due — a **`+80g` (`1.02×`) Clean Pass** with `8` items (`340g` base) remaining for Cycle 2. One missed synergy or careless loss pushes them into `PROBATION (PAWN)`, proving the Audit deadline creates real tension without being unfair.

---

## 8. Archetype Balance Matrix (Reachable, Not Trivial)

Output from `node scripts/verify-cycle-1.mjs`:

| Archetype | Liquid Gold | Due (Gross − Relief) | Unsold Stock (Base) | Ratio | Final Ranks | Audit Grade |
|---|---:|---:|---:|---:|---|---|
| **1. Sample Player (Balanced)** | `3,680g` | `3,600g` (`4,000 − 400`) | `340g` | `1.02×` | `O2/S2/B1` | **`CLEAN PASS`** |
| **2. Counter-Only (Wholesale)** | `2,221g` | `4,000g` (`4,000 − 0`) | `0g` | `0.56×` | `O0/S0/B0` | **`FAIL`** |
| **3. Pure Delver (Hoarder)** | `1,013g` | `4,000g` (`4,000 − 0`) | `2,505g` | `0.25×` | `O0/S0/B0` | **`FAIL`** |
| **4. Pure Social (Bond Spam)** | `983g` | `3,400g` (`4,000 − 600`) | `295g` | `0.29×` | `O2/S3/B3` | **`FAIL`** |
| **5. Timid (T1 + Fair + No Bond)** | `3,509g` | `4,000g` (`4,000 − 0`) | `205g` | `0.88×` | `O0/S0/B0` | **`FAIL`** |
| **6. Grinder (T2 Safe + No Bond)** | `3,741g` | `4,000g` (`4,000 − 0`) | `1,335g` | `0.94×` | `O0/S0/B0` | **`PROBATION (PAWN)`** |
| **7. Optimizer (T2+ & Early R2/R3)** | `6,817g` | `3,520g` (`4,000 − 480`) | `855g` | `1.94×` | `O2/S3/B1` | **`HONORARY PASS`** |

All **19/19** automated checks pass:
- Triad engagement cleanly beats every single-pillar strategy.
- The `15%` Bond relief cap blocks bond-spam cheese (`Pure Social` still fails at `0.29×`).
- Skipping bonds is strictly punished (`Grinder` only survives via emergency pawn).
- Mastery has huge upside (`Optimizer` hits `1.94×` Honorary Pass).
- Edge cases (exact pass/honorary boundaries, `-1g` shortfall, pawn coverage, Grace Token floor, 0g/0-stock soft-lock guard, double-delve & double-bond guards) are all verified.

---

## 9. Vertical Slice Scope Cuts (Out of Scope for VS)

To protect the 14-day vertical slice ship date, the following are **explicitly deferred**:
- Stamina Tonic items (allowing 2 delves in one day)
- Real-time dungeon combat (VS delves are fast risk/reward room-choice nodes)
- Confidant Ranks `4–10` and romance/branching story endings
- Shop interior decorating / furniture buffs
- Dynamic guild events & weather beyond the 14-day Market Trend roll
- Multi-town / regional trading routes

---

## 10. Open Items & Known Environment Issues

1. **Git remote not configured on host (`Memewagon`):** Git for Windows (`2.56.1.windows.2`) is installed at `C:\Program Files\Git\cmd\git.exe` and `C:\Users\cga-t\guild-ledger` is initialized on `main` (`1ad23df`, `adb96cd`), working tree clean. Needs the owner's team remote URL (and auth if private) to add `origin` and push.
2. **Cycle 2 tuning pass (completed):** Validated via 1,000-seed Monte Carlo ([`docs/monte-carlo-and-cycle-2-report.md`](monte-carlo-and-cycle-2-report.md)); tuned `escalationFactor` `1.65 → 1.90` (`7,600g` Cycle 2), `probationPawnSurchargeMult` `1.10 → 1.05`, and added `110g` `PROBATION_STIPEND`.
3. **Random-seed Monte Carlo check (completed):** Implemented in `src/sim/rng.mjs`, `src/sim/monte-carlo.mjs`, and `scripts/verify-monte-carlo.mjs`; 1,000-seed check passes 12/12 gates (`77.1%` clean / `91.0%` survival C1; `87.0%` clean / `94.9%` survival C2; `66.9%` Probation recovery).
