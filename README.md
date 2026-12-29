# Guild Ledger

A fantasy shop-management and calendar-driven social sim fusing the risk/reward counter haggling of *Recettear* with the tight deadline loop of *Persona*.

## Key Docs
- [Master Lore Bible](docs/lore-bible.md)
- [Town History, Mysteries & Ancient Threats](docs/town-history-and-mysteries.md)
- [Day Loop & Audit Calendar (Locked Spec v1.0)](docs/day-loop-and-audit-calendar.md)
- [Town Cast & First Audit](docs/town-cast-and-first-audit.md)
- [Extended Cast Bible (18 Characters)](docs/extended-cast-bible.md)
- [Town Layout: Bramblewick](docs/town-layout.md)
- [Core Economy Loop](docs/core-economy-loop.md)

## Modules
- `src/shop/` — Integer-cent goods catalog, demand curves, counter shifts, ledger reconciliation, and bond-gated rare wholesale stock
- `src/sim/` — Fixed 14-day calendar, phase machine, action budgets, and Guild Audit evaluation/resolution
- `src/bonds/` — Confidant bond track (`data/cast.json`), rank thresholds, threshold scene triggers & choices, and cross-system effect aggregation
- `src/dungeon/` — Minimal delve access, fee discounting, hazard mitigation/recovery, bonus loot, and bond-driven dungeon hints
- `src/town/` — Data-driven town graph (`data/town.json`), 5 districts, 12 venues, NPC scheduling, unlock gating, pending-scene placement, and dynamic NPC population
- `src/economy/` — Living town economy (`data/economy.json`), prosperity & condition tiers, townsfolk mood correlation, passing merchant/mercenary cash influx, and mutual NPC/Confidant contributions

## Verification
```powershell
npm test
npm run verify:cycle1
npm run verify:day-loop
```

## Bramblewick story preview

Run `node scripts/town-stories.mjs` to visit the 25 townspeople by venue at Daylight or Dusk. Ask either question. For the 18 featured residents you can also read their backstory and follow three story beats in order. Returning to town resets the conversation. Press Q to quit. The preview uses the starting schedules and leaves the calendar, bonds and saves untouched.

The six eligible women are Tamsin, Sera, Mireille, Kestra, Lyra and Aurelia. The six eligible men are Orin, Doran, Bram, Calder, Torin and Veyl. Corvus, Marta, Pip, Hob, Nell, Solenne, Ida, Vessa, Linn, Auda, Kit, Yusuf and Lev have friendship stories. Romance eligibility is independent of economic Confidant ranks.

Each NPC in `data/town.json` has a story with an opening, a first-person account and two question/reply pairs. The Godot snapshot includes these records. The conversation interface is currently available in the Node preview only.
