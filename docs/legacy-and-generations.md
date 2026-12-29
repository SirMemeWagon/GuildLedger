# Guild Ledger — Legacy, Generations & Child Aging

> **Task:** Legacy, generations, child aging (`2fb91cf6-88e3-4937-a1d6-bf887472d173`)  
> **Data Source:** [`data/legacy.json`](../data/legacy.json) (synced to [`godot/data/legacy.json`](../godot/data/legacy.json))  
> **Module:** [`src/legacy/`](../src/legacy/index.mjs) (`catalog.mjs`, `engine.mjs`)  
> **Tests:** [`tests/legacy.test.mjs`](../tests/legacy.test.mjs)

---

## 1. Life Stages & Aging Cadence

By default, **`4` Audit cycles (56 days) = `1` year**, allowing children to visibly grow across a multi-cycle campaign while keeping every age threshold faithful to Bramblewick's canon (`minRomanceAge: 18`, `minHeirAge: 18`).

```mermaid
flowchart LR
    I["Infant\n(0-2)"]
    C["Child\n(3-7)"]
    A["Apprentice\n(8-13)"]
    Y["Youth\n(14-17)"]
    AD["Adult Heir\n(18+)"]

    I --> C --> A --> Y --> AD
```

| Stage | Age | Shop Help | Delve | Inherit | Romance | Perks |
|---|---:|:---:|:---:|:---:|:---:|---|
| `infant` | 0–2 | No | No | No | No | +2 hearth morale |
| `child` | 3–7 | No | No | No | No | +3 hearth morale, +1 visitor |
| `apprentice` | 8–13 | Yes | No | No | No | +2 morale, +1 visitor, +3% counter valuation, +25g Audit relief |
| `youth` | 14–17 | Yes | No | No | No | +1 morale, +1 visitor, +5% counter valuation, +50g Audit relief |
| `adult` | 18+ | Yes | Yes | Yes | Yes | +2 visitors, +6% counter valuation, +80g Audit relief |

---

## 2. Generational Succession (`passLedgerToHeir`)

When an eligible child reaches **age 18+**, **The Brass Ledger** can be passed down atomically:

- **Gold Carryover:** Base **`75%`** (`25%` Guild estate fee), raised up to **`100%`** by heirlooms (`owl-seal-copy`, `brass-sprig-pin`, `glass-vault-ruler`) and heir traits (`charter-eye`, `facet-touch`).
- **Inventory:** All shelf stock carries over intact.
- **Business Track:** Current track stays unlocked without re-specialization fee.
- **Inherited Trust Echo:** Townsfolk start with `40%` of the previous shopkeeper's trust (plus heirloom echo), capped at `3` so each heir still builds personal bonds.
- **Family Archive:** The retiring shopkeeper is recorded with generation number, retirement cycle, age, track, and chosen heir.
- **Heirloom Shelf:** Stores up to **`3`** permanent keepsakes across generations.

---

## 3. Parent-to-Child Traits

| Trait | District | Track | Bonus |
|---|---|---|---|
| `anvil-hands` | `vault-steps` | `smithing` | +5% `smithy` valuation, -5% hazard |
| `market-ear` | `lower-market` | `tailoring` | +1 visitor, +3% buyer acceptance |
| `charter-eye` | `high-ward` | `enchanting` | +6% `curios` valuation, +5% gold carryover |
| `steady-lamp` | `south-toll` | `mining` | +1 delve loot, -4% hazard |
| `facet-touch` | `guild-square` | `jeweller` | +10% bond gain, +5% gold carryover |

---

## 4. Module API (`src/legacy/index.mjs`)

- `loadLegacyConfig()` / `validateLegacyConfig()`
- `getLifeStage(config, ageYears)`
- `createLegacyState(config, { founderName, founderAge, founderTrackId, startCycle })`
- `addChild(state, config, { id, name, otherParentId, traitIds })`
- `recordHeirloom(state, config, heirloomId)`
- `advanceLegacyCycles(state, config, deltaCycles)`
- `getLegacyHouseholdBonuses(state, config)`
- `passLedgerToHeir(state, config, heirId, shopContext)`
