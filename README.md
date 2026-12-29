# Guild Ledger

A fantasy shop-management and calendar-driven social sim fusing the risk/reward counter haggling of *Recettear* with the tight deadline loop of *Persona*.

## Key Docs
- [Day Loop & Audit Calendar (Locked Spec v1.0)](docs/day-loop-and-audit-calendar.md)
- [Town Cast & First Audit](docs/town-cast-and-first-audit.md)

## Modules
- `src/shop/` — Integer-cent goods catalog, demand curves, counter shifts, ledger reconciliation, and bond-gated rare wholesale stock
- `src/sim/` — Fixed 14-day calendar, phase machine, action budgets, and Guild Audit evaluation/resolution
- `src/bonds/` — Confidant bond track (`data/cast.json`), rank thresholds, threshold scene triggers & choices, and cross-system effect aggregation
- `src/dungeon/` — Minimal delve access, fee discounting, hazard mitigation/recovery, bonus loot, and bond-driven dungeon hints

## Verification
```powershell
npm test
npm run verify:cycle1
npm run verify:day-loop
```
