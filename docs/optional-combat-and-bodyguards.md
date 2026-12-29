# Optional Combat & Hireable Bodyguards

Combat in Guild Ledger's dungeon loop is **completely optional**. Shopkeepers can run peaceful scavenging dives to keep stock flowing without ever fighting personally—while rarer Vault resources (such as the **Moonstone Seal**) require either higher risk or hiring a mercenary bodyguard to clear the way.

## Delve Approaches (`combatMode`)

| Mode | Combat Required? | Hazard Profile | Rare Resource Access |
| --- | --- | --- | --- |
| `avoid` (default) | No | Base floor hazard | Standard safe loot only; rare guarded items are harder to obtain without pushing deeper |
| `fight` | Yes (player) | Elevated (`1.35×` base hazard, capped at 95%) | Access to rare guarded drops via roll or `pushRoom3` |
| `bodyguard` | Guard fights for you | Mitigated by guard's `hazardChanceMult` | Bonus rare drop chance and guaranteed rare extraction on Tier 2 contracts (`shieldbearer` / `vault-veteran`) |

## Bodyguard Roster ([`data/bodyguards.json`](../data/bodyguards.json))

| ID | Name | Fee | Hazard Mult | Rare Bonus | Guarantees Rare? | Recovery Floor |
| --- | --- | ---: | ---: | ---: | :---: | ---: |
| `copper-escort` | Copper-Badge Escort | 80g | 0.65× | +15% | No | 0% |
| `shieldbearer` | Iron Lantern Shieldbearer | 150g | 0.35× | +35% | Yes | 25% |
| `vault-veteran` | Retired Vault Veteran | 240g | 0.15× | +60% | Yes | 50% |

Hiring via `hireBodyguard(state, id)` is atomic, reconciles against `state.shop.ledger` (`BODYGUARD_FEE`), and attaches a single-run contract consumed when `executeDelve(..., { combatMode: 'bodyguard' })` runs.
