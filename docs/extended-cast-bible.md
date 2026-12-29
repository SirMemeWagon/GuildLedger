# Guild Ledger — Extended Cast Bible (18 Characters)

> **Task:** Create unique and interesting cast of NPC's with explorable stories (`7dc72bb0-ef87-4be3-89bb-326d85ae81e1`)  
> **Structured Data:** [`data/extended-cast.json`](../data/extended-cast.json)  
> **Validation Tests:** [`tests/extended-cast.test.mjs`](../tests/extended-cast.test.mjs)  
The [town roster](../data/town.json) has 25 scheduled characters, including the five economic Confidants. These 18 have extended arcs. Ida, Vessa, Linn, Auda, Kit, Yusuf and Lev have standalone friendship stories. Run `node scripts/town-stories.mjs` to meet them.
> **Art Direction:** 90s hand-painted anime aesthetic blending Studio Ghibli environmental warmth with Akira Toriyama-inspired proportions, crisp bold ink linework, large expressive eyes, and cel-shading.

---

## Roster Summary

- **6 Single Females** (eligible for romance)
- **6 Single Males** (eligible for romance)
- **6 Ineligible Characters** (married, partnered, aromantic, sworn to a vow or underage)
- **Total:** **18 unique, explorable characters** rooted in Bramblewick's 5 districts.

| Group | ID | Name | Role | Home Venue | Economic Domain |
|---|---|---|---|---|---|
| Single Female | `sera` | **Sera Halvors** | Street Broker | `coffee-stall` | `COUNTER` |
| Single Female | `tamsin` | **Tamsin Rook** | Lantern-Runner | `lantern-alley` | `DELVE` |
| Single Female | `mireille` | **Mireille Vance** | Ruin-Glassblower & Cartographer | `quartermaster-bench` | `APPRAISAL` |
| Single Female | `kestra` | **Kestra Ironbell** | One-Armed Armorer & Bell-Founder | `market-awnings` | `SMITHY` |
| Single Female | `lyra` | **Lyra Saltwind** | River Toll-Diver & Storm-Channeler | `customs-gate` | `WEATHER_TRENDS` |
| Single Female | `aurelia` | **Aurelia Ash-Fane** | Healer-Novice of the Gilded Chapel | `gilded-quill` | `APOTHECARY` |
| Single Male | `orin` | **Orin Vane** | Quartermaster | `cellar-gate` | `DELVE` |
| Single Male | `doran` | **Doran Kestrel** | Caravan Factor | `wagon-yard` | `INVENTORY` |
| Single Male | `bram` | **Lord Bramwell Ashcroft** | Disgraced Patron | `gilded-quill` | `AUDIT` |
| Single Male | `calder` | **Calder Fen** | Debt-Bound Archivist | `guild-hall` | `TAX_AND_FEES` |
| Single Male | `torin` | **Torin Gale** | Beast-Tamer & Mule-Breaker | `customs-gate` | `FORAGING_AND_FREIGHT` |
| Single Male | `veyl` | **Veyl Thorne** | Night-Watch Apothecary | `lantern-alley` | `CURIOS_AND_DUSK_DEMAND` |
| Ineligible (`married`) | `corvus-ashcroft` | **Auditor Corvus Ashcroft** | Guild Audit Clerk | `guild-hall` | `GUILD_OVERSIGHT` |
| Ineligible (`partnered`) | `marta-kettle` | **Marta Kettle** | Coffee Stall Keeper | `coffee-stall` | `HOSPITALITY_RUMORS` |
| Ineligible (`youth`) | `pip-rook` | **Pip Rook** | Watch-House Runner | `customs-gate` | `DISPATCH_COURIERS` |
| Ineligible (`married`) | `hob-bellows` | **Hob Bellows** | Retired Tinker | `market-awnings` | `LOCAL_CRAFT` |
| Ineligible (`aromantic`) | `nell-wick` | **Nell Wick** | Lantern Apprentice | `lantern-alley` | `NIGHT_LIGHTING` |
| Ineligible (`sworn_vow_elder`) | `solenne-vael` | **Abbess Solenne Vael** | Warden of the Brass Bell Ossuary | `ashcroft-house` | `RELIC_STEWARDSHIP` |

---

## Single Females (6)

1. **Sera Halvors** (*Street Broker* · `coffee-stall`) — Memorized every cargo manifest in Bramblewick to dodge her late mother's Syndicate debt. *Tension:* Can you win the square with clean numbers, or does honesty lose to secrets?
2. **Tamsin Rook** (*Lantern-Runner* · `lantern-alley`) — Freelance cellar scout paying off her younger sister Pip's indenture with honest salvage after one desperate forgery backfired. *Tension:* Survival speed vs. slowing down for others.
3. **Mireille Vance** (*Ruin-Glassblower & Cartographer* · `quartermaster-bench`) — Disgraced survey artist who proved the Sunken Vault "breathes" with an underground tide; blows salvaged vault glass into crack-revealing lenses. *Tension:* Publishing the truth vs. risking the town's livelihood.
4. **Kestra Ironbell** (*One-Armed Armorer & Bell-Founder* · `market-awnings`) — Lost her left forearm saving Hob Bellows during the bridge fire; determined to cast a crack-free Audit Bell on her counterweight forge. *Tension:* Pride as armor vs. letting others help lift the crucible.
5. **Lyra Saltwind** (*River Toll-Diver & Storm-Channeler* · `customs-gate`) — Reads approaching storms in her bones and dives under South Toll Arch to recover lost freight and clear her drowned father's name. *Tension:* Bending rigged customs laws vs. civic survival.
6. **Aurelia Ash-Fane** (*Healer-Novice* · `gilded-quill`) — Quietly pawns her own heirloom rosaries to turn the Gilded Chapel's hoarded tithes into an open Lower Market dispensary. *Tension:* Quiet reform from inside vs. walking away cleanly.

---

## Single Males (6)

1. **Orin Vane** (*Quartermaster* · `cellar-gate`) — Lone survivor of a sealed mapping patrol; guards the Whispering Cellar archway to keep new crews properly equipped while hunting his squad's bronze survey plate. *Tension:* Justice for the dead vs. risking the living.
2. **Doran Kestrel** (*Caravan Factor* · `wagon-yard`) — Walks the northern road with three aging pack-mules his family tried to liquidate; rotates dead shelf stock to keep small villages connected. *Tension:* Loyalty to living things vs. cold margin math.
3. **Lord Bramwell "Bram" Ashcroft** (*Disgraced Patron* · `gilded-quill`) — Exiled to a single mended velvet coat after leaking a rigged Guild tender; backs independent shops to atone for one foreclosure he signed in youth. *Tension:* Patronage as atonement vs. real equality.
4. **Calder Fen** (*Debt-Bound Archivist* · `guild-hall`) — Mild-mannered tax clerk blackmailed by Corvus over a youthful filing lie, now hunting Bramblewick's suppressed founding charter. *Tension:* Cowardice vs. burning the flawed order to redeem himself.
5. **Torin Gale** (*Beast-Tamer & Mule-Breaker* · `customs-gate`) — Left his family's poaching camp at seventeen; builds a sanctuary paddock for retired pack beasts funded by rare alpine herbs. *Tension:* Affordability of gentleness in a harsh border winter.
6. **Veyl Thorne** (*Night-Watch Apothecary* · `lantern-alley`) — Haunted by a hurried cure that partially blinded a patient; silently leaves free cough bottles for veteran delvers every Friday while perfecting a vault-lung salve. *Tension:* Perfect safety vs. imperfect mercy today.

---

## Ineligible Characters (6)

1. **Auditor Corvus Ashcroft** (`married`) — Corresponds nightly with his magistrate wife in the capital; enforces brutal Day 14 Dusk discipline because unchecked credit once starved his brother's town.
2. **Marta Kettle** (`partnered`) — Keeps Kettle & Quill neutral ground after losing her husband in the bridge riot; still pours an extra dawn tin cup behind the urn.
3. **Pip Rook** (`youth`) — Tamsin's energetic younger sister and watch-house courier; strictly ineligible, saving copper tips in a cracked teacup to help clear her bond.
4. **Hob Bellows** (`married`) — Retired smith of forty-two winters alongside his wife Ruth; carries quiet guilt over Kestra's lost arm until he helps tune her new bell.
5. **Nell Wick** (`aromantic`) — Earnest lantern apprentice who keeps three candles lit at noon and tracks damp cellar air by flame color.
6. **Abbess Solenne Vael** (`sworn_vow_elder`) — Keeper of the Sunken Vault's second iron key; bound by nightly silence since sealing an unauthorized dig twenty years ago.

---

Every character's full `backstory`, `wound`, `moralTension`, `want`, `visualDesign`, `economicHook`, and 3-beat `storyArc` lives in [`data/extended-cast.json`](../data/extended-cast.json) and is validated by [`tests/extended-cast.test.mjs`](../tests/extended-cast.test.mjs).
