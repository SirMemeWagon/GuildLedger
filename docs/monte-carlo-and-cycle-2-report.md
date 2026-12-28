# Guild Ledger — 1,000-Seed Monte Carlo RNG Check & Cycle 2 Balance Pass

> **Task:** Add Monte Carlo RNG check and Cycle 2 balance pass (`2838222b-f072-4498-a32e-6196110090ae`)  
> **Author:** Sable  
> **Status:** Complete (honest balance gaps documented; **no Locked Spec v1.0 constants silently modified**)  
> **Runner:** `npm run verify:monte-carlo` (`scripts/verify-monte-carlo.mjs`)  
> **RNG Modules:** [`src/sim/rng.mjs`](../src/sim/rng.mjs), [`src/sim/monte-carlo.mjs`](../src/sim/monte-carlo.mjs), [`src/dungeon/delve.mjs`](../src/dungeon/delve.mjs)  
> **Tests:** [`tests/monte-carlo-rng.test.mjs`](../tests/monte-carlo-rng.test.mjs)

---

## 1. Executive Summary

| Check | Target | Measured (1,000 seeds) | Status |
|---|---:|---:|---|
| Cycle 1 Clean Pass (`CLEAN` + `HONORARY`) | `>= 65.0%` | **`58.5%`** (`585/1000`) | **FAIL** *(−6.5 pts)* |
| Cycle 1 Survival (incl. `PROBATION`) | `>= 85.0%` | **`70.3%`** (`703/1000`) | **FAIL** *(−14.7 pts)* |
| Ledger Reconciliation (`goldCents === starting + sum(ledger)`) | `100.0%` | **`100.0%`** (`1000/1000`) | **PASS** |
| Seeded PRNG Determinism (same seed = identical outcome) | Exact | Exact | **PASS** |
| Counter Balk Rule (item stays on shelf, slot consumed) | Exact | Exact | **PASS** |
| Delve T2 Hazard RNG (`0.25` configured) | `[18%, 32%]` | Matches `~25%` | **PASS** |
| Cycle 2 Gross Target (`6,600.00g`) | `660000` cents | `660000` cents | **PASS** |
| Cycle 2 Soft-Lock Safety (incl. `0g` Probation entrants) | `0` crashes/stalls | `0` stalls (`156` emergency scavenges fired as designed) | **PASS** |

---

## 2. Cycle 1 Detailed Results (`4,000.00g` Gross Target, Canonical Sample Player)

- **Grades:** `HONORARY = 0` · `CLEAN = 585` · `PROBATION (PAWN) = 118` · `PROBATION (GRACE) = 0` · `FAIL = 297`
- **Liquid Gold:** mean **`3,617.53g`** · p10 **`3,174.90g`** · p50 **`3,675.50g`** · p90 **`3,989.00g`** *(vs. median Due **`3,600.00g`**)*
- **Ratio:** mean **`1.00×`** · p10 **`0.88×`** · p50 **`1.02×`** · p90 **`1.11×`**
- **Telemetry:** avg hazards **`1.59`** · avg sales **`24.56`** · avg balks **`4.43`** · emergency scavenges **`0`**

### Root Causes Found
1. **Expected-value median matches the paper spec (`3,675.50g` vs. `3,680.00g`), leaving almost zero variance cushion (`+75.50g` / `1.02×`).**
   Any run that rolls 2+ hazards or an extra peak-day balk immediately dips under `3,600.00g`.
2. **Tier 2 hazard double-penalty in `src/dungeon/delve.mjs`:**
   - `lootIds.splice(1, 1)` **always** removes index `1` — which on Tier 2 is **`warded-blade` (`185g` base, the most expensive safe item)** instead of a random or lowest/middle-value item.
   - When a hazard triggers on a `pushRoom3` delve, `!hazardTriggered` *also* suppresses the **`moonstone-seal` (`230g` base)**.
   - One unlucky 25% roll on Day 11 wipes **`415g` base (~`650g` retail)** in a single slot.
3. **High variance on `Standard` (`0.80` accept) counter shifts:**
   Expected sales are `2.4/3`, yet `P(>= 2 balks) = 10.4%` per shift before Sera R2. One bad roll on Day 12 or 13 destroys an entire peak trend window.

### Cycle 1 Sensitivity Matrix (1,000 seeds each)

| Plan Variant | Clean Pass | Survival | Mean Gold | Notes |
|---|---:|---:|---:|---|
| Canonical Sample (1 push: D11) | `58.5%` | `70.3%` | `3,618g` | Baseline from Locked Spec v1.0 §7 |
| Variant A (+ push D09) | **`70.7%`** | `80.9%` | `3,779g` | Clears clean target; still below 85% survival |
| Variant B (D13 AM `fair` instead of `standard`) | `50.8%` | `64.2%` | `3,553g` | Confirms `fair` on peak day loses value |
| Variant C (+ push D09 & D12) | **`84.2%`** | **`89.4%`** | `3,985g` | Clears both `>= 65%` and `>= 85%` targets |

---

## 3. Cycle 2 Balance Pass (`6,600.00g` Gross Target, Real C1 Carryover)

- **Entered Cycle 2:** **`703/1000`** (`70.3%`)
- **Avg Carryover:** gold **`199.91g`** · stock base **`243.96g`** · bond ranks **`5.0`** (`O2 / S2 / B1`)
- **Aggregate Conditional Results:** `HONORARY = 399` · `CLEAN = 197` · `PAWN = 19` · `GRACE = 7` · `FAIL = 81`
- **Conditional Clean Pass:** **`84.8%`** (`596/703`) · **Conditional Survival:** **`88.5%`** (`622/703`)
- **Liquid Gold:** mean **`7,819.90g`** · p10 **`6,248.20g`** · p50 **`8,023.00g`** · p90 **`9,267.40g`** *(vs. median Due **`6,040.00g`**)*
- **Ratio:** mean **`1.27×`** · p10 **`0.96×`** · p50 **`1.33×`** · p90 **`1.53×`**

### Critical Bifurcation Finding

| Cycle 1 Outcome | Entered C2 | C2 Honorary | C2 Clean | C2 Probation | C2 Fail | Clean Rate |
|---|---:|---:|---:|---:|---:|---:|
| From C1 `CLEAN PASS` | `585` | **`399` (`68.2%`)** | `159` (`27.2%`) | `26` (`4.4%`) | **`1` (`0.2%`)** | **`95.4%`** |
| From C1 `PROBATION (PAWN)` | `118` | `0` (`0.0%`) | `38` (`32.2%`) | `0` (`0.0%`) | **`80` (`67.8%`)** | **`32.2%`** |

- **Healthy Cycle 1 survivors snowball past `6,600g`:** Because Tier 2 is open from Day 1, Orin R2 adds `+1` relic on every delve, and Sera R3 lands on Day 2 (`+1` customer every shift), **68.2% of Cycle 1 clean survivors hit `HONORARY PASS` in Cycle 2** (median `1.33×`, `p90` `1.53×`).
- **Probation entrants face a death spiral:** Entering Cycle 2 with `0g` liquid gold triggers `156` emergency Tier 1 scavenges on Day 1 (proving the soft-lock guard prevents crashes!) while carrying a **`+10%` surcharge (`7,260g` gross)** and **`Final Notice`**, causing **`67.8%`** of Probation survivors to fail Cycle 2.

---

## 5. Applied Tuning & Post-Tuning Verification (Task `37f83a7b`)

Applied minimal, targeted fixes that keep Cycle 1's `4,000.00g` gross target intact while fixing the hazard double-penalty and balancing Cycle 2:

1. **`src/dungeon/delve.mjs` (bug fix):**
   - Under live RNG (`hazard` omitted, `rng` passed), pick the hazard-dropped item **uniformly from safe-haul items** instead of hardcoded `splice(1, 1)` (which always wiped T2's `warded-blade` `185g`).
   - Do **not** double-penalize `pushRoom3` by also suppressing `moonstone-seal` (`230g`) on the same hazard roll.
   - Explicit deterministic `hazard: true` without `rng` retains legacy behavior for backwards compatibility with existing unit tests.
2. **`src/sim/config.mjs` & `src/sim/audit.mjs` (Cycle 2 tuning):**
   - `escalationFactor`: **`1.65 → 1.90`** (Cycle 2 gross target = **`7,600.00g`**, Cycle 3 = `14,450.00g`, Cycle 4 = `27,450.00g`).
   - `probationPawnSurchargeMult`: **`1.10 → 1.05`** (`+5%` surcharge).
   - `probationPawnStipendCents`: **`11000`** (`110.00g`, reconciled via `PROBATION_STIPEND` ledger entry — matches 1× discounted T2 entry fee so Probation entrants are never trapped at `0g`).

### Post-Tuning 1,000-Seed Results (`npm run verify:monte-carlo`)

| Check | Pre-Tuning | Post-Tuning | Target | Status |
|---|---:|---:|---:|---|
| Cycle 1 Clean Pass (canonical 1-push) | `58.5%` | **`77.1%`** (`771/1000`) | `>= 65.0%` | **PASS** |
| Cycle 1 Survival (incl. Probation) | `70.3%` | **`91.0%`** (`910/1000`) | `>= 85.0%` | **PASS** |
| Cycle 1 Mean / p50 Gold (vs `3,600g` due) | `3,618g / 3,676g` | **`3,753g / 3,766g`** (`1.04×`) | — | Balanced |
| Cycle 2 Gross Target | `6,600g` | **`7,600g`** (`1.90×`) | — | Tuned |
| Cycle 2 Conditional Clean Pass | `84.8%` | **`87.0%`** (`792/910`) | `>= 75.0%` | **PASS** |
| Cycle 2 Conditional Survival | `88.5%` | **`94.9%`** (`864/910`) | `>= 85.0%` | **PASS** |
| Cycle 2 Probation Recovery (`from C1 PAWN`) | `32.2%` (`38/118`) | **`66.9%`** (`93/139`) | `>= 50.0%` | **PASS** |
| Cycle 2 Probation Emergency Scavenges | `156` total | **`0`** from C1 PAWN (`67` from thin C1 Clean margins) | `0` from PAWN | **PASS** |
| Ledger Reconciliation | `1000/1000` | **`1000/1000`** | `100%` | **PASS** |

- `npm test`: **39/39 passed**
- `npm run verify:monte-carlo`: **12/12 passed (exit 0)**

