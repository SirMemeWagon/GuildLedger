# Guild Ledger — Core Economy Loop

> **Task:** Establish Core Economy Loop (`0cbcea16-996d-4429-bd3d-a16436bd1a9a`)  
> **Data Source:** [`data/economy.json`](../data/economy.json)  
> **Module:** [`src/economy/`](../src/economy/index.mjs) (`catalog.mjs`, `loop.mjs`)  
> **Tests:** [`tests/economy-loop.test.mjs`](../tests/economy-loop.test.mjs)

---

## 1. Mutual-Link Living Economy Loop

Bramblewick's economy ties **player trade**, **passing merchants & mercenaries**, **Confidants**, and **ambient townsfolk** into one closed feedback cycle.

```mermaid
flowchart LR
    Shop["Player Shop\n(Sales, Stock Variety, Pricing)"] --> Prosp["Town Prosperity (0..100)\n& Condition Tier"]
    NPCs["Confidants & Residents\n(10 Economic Contributors)"] --> Prosp
    NPCs --> Treasury["Town Treasury\n(Daily Coin Circulation)"]
    Prosp --> Moods["Townsfolk Moods\n(Anxious -> Jubilant)"]
    Prosp --> Visitors["Passing Visitors\n(Caravans, Mercs, Collectors)"]
    NPCs --> Visitors
    Visitors --> Treasury
    Visitors -->|"buildVisitorCustomers()"| Shop
```

---

## 2. Town Condition & Demand Correlation

| Prosperity | Condition ID | Label | Demand Mult | Visitor Mod | Baseline Mood |
|---:|---|---|---:|---:|---|
| `0–19` | `struggling` | Boarded Shutters | `0.85×` | `-1` | `anxious` |
| `20–39` | `tight` | Careful Coin | `0.93×` | `0` | `wary` |
| `40–59` | `steady` | Honest Trade | `1.00×` | `0` | `calm` |
| `60–79` | `thriving` | Lively Lanterns | `1.08×` | `+1` | `optimistic` |
| `80–100` | `booming` | Golden Fair | `1.15×` | `+2` | `jubilant` |

---

## 3. Passing Visitor Archetypes (Cash Influx)

| Archetype | Entry District | Favorite Category | Budget Range | Town Cash Influx |
|---|---|---|---|---|
| `caravan-merchant` | `south-toll` | `curios` | `160–260g` | `80–140g` |
| `guild-mercenary` | `vault-steps` | `smithy` | `110–190g` | `60–110g` |
| `relic-collector` | `high-ward` | `curios` | `220–340g` | `110–180g` |

Use `buildVisitorCustomers(state, catalog)` to convert active visitors straight into shop counter customers compatible with `runCounterShift` / `serveCustomer` in `src/shop/counter.mjs`.

---

## 4. NPC & Confidant Economic Contributors (Mutual Links)

All **10** characters from `data/town.json` contribute daily coin circulation, prosperity, and/or visitor draw:

- **Confidants:** `orin` (mercenary draw + delve supply), `tamsin` (safety + mercenary retention), `sera` (brokered traders + `priceTolerance` boost), `doran` (caravan routing + road silver), `bram` (credit stability + High Ward collectors).
- **Residents:** `corvus-ashcroft` (audit confidence), `marta-kettle` (rumor hub circulation), `pip-rook` (courier dispatch speed), `hob-bellows` (local smithy craft demand), `nell-wick` (dusk lantern safety).
