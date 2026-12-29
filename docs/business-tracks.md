# Bramblewick Business Tracks

Players can specialize their shop in one of five Guild Ledger business tracks. Each track ties to a Bramblewick district, a core Confidant, and distinct numeric perks and drawbacks defined in [`data/business-tracks.json`](../data/business-tracks.json) and synced to [`godot/data/business-tracks.json`](../godot/data/business-tracks.json).

| Track | Guild Title | District | Confidant | Key Perks | Key Drawbacks | Upkeep / Day |
| --- | --- | --- | --- | --- | --- | ---: |
| **Smithing** | Iron & Steel Forge | `vault-steps` | Orin | +18% `smithy` valuation, -15% delve hazard | +22g daily upkeep, -8% `curios` valuation | 22g |
| **Tailoring** | Loom & Haberdashery | `lower-market` | Sera | +2 shift visitors, +8% buyer acceptance | -6% overall valuation, +0.20 price elasticity | 6g |
| **Enchanting** | Arcane Sigil Desk | `high-ward` | Bram | +22% `curios` valuation, +15% rare find chance | +26g daily upkeep, -7% buyer acceptance | 26g |
| **Mining** | Deep Vein Extraction | `south-toll` | Tamsin | -0.10 wholesale ratio, +1 bonus delve loot | -1 shift visitor, +18% delve hazard | 10g |
| **Jeweller** | Facet & Signet Bench | `guild-square` | Doran | +28% `curios` / +6% overall valuation, +15% bond gain | +0.08 wholesale ratio, -1 visitor, +0.25 elasticity | 18g |

## Module API

Import from `src/business/index.mjs`:

- `loadBusinessTracks()` — load and validate the canonical catalog.
- `getBusinessTrack(catalog, trackId)` — fetch a single track by ID.
- `listBusinessTracks(catalog)` — list all 5 tracks.
- `applyTrackModifiers(baseContext, track)` — compute adjusted shop, delve, and audit numbers deterministically with clamped bounds.
- `switchBusinessTrack(state, trackId, catalog, options)` — atomically switch tracks (free for initial selection, fee applies when re-specializing).
- `compareBusinessTracks(catalog)` — return a concise side-by-side summary table.
