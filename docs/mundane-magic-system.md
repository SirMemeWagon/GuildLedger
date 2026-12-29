# Guild Ledger — Mundane Shop Magic & Unpredictable Drift

> **Task:** Magic is mysterious and unpredictable, so it hasn't been stretched far. Primarily mundane magic used in shop. (`dbd79ab1-b3eb-4e8c-83b6-e8ce6fe87567`)  
> **Data Source:** [`data/magic.json`](../data/magic.json) (synced to [`godot/data/magic.json`](../godot/data/magic.json))  
> **Module:** [`src/magic/`](../src/magic/index.mjs) (`catalog.mjs`, `engine.mjs`)  
> **Tests:** [`tests/magic.test.mjs`](../tests/magic.test.mjs)

---

## 1. Philosophy

Magic in Bramblewick is **mysterious, weakly understood, and quietly capricious**. Grand evocations, teleportation, and weather-bending are avoided—not because townspeople lack imagination, but because pushing spells beyond ordinary comfort invites **Vault drift** and unpredictable quirks.

As a result, magic is reserved for **small, mundane shop-counter charms** marked visually by the *Sunlit Ink* mint glow (`#5be0c2`).

---

## 2. Six Mundane Shop Charms

| ID | Charm | Kind | Base Drift | Effect |
|---|---|---|---:|---|
| `warm-cup-cozy` | **Kettle-Breath Coaster** | `shop-comfort` | `5%` | +3% accept bonus |
| `dust-sweep-broom` | **Bristle-Hum Broom** | `shop-upkeep` | `6%` | +2% valuation |
| `scale-whisper` | **Penny-Balance Hush** | `shop-appraisal` | `12%` | +2% accept, +2% valuation |
| `damp-ward-bell` | **Dry-Lintel Chime** | `shop-preservation` | `10%` | +2% valuation |
| `wax-bloom-seal` | **Bloom-Stamp Seal** | `shop-presentation` | `14%` | +1% accept, +1 visitor |
| `blue-wick-lantern` | **Steady Blue-Wick** | `vault-ward` | `18%` | +3% accept (omen-linked) |

---

## 3. Drift Risk & Unpredictable Quirks

Repeating charms in the same day adds **`+8%` drift fatigue per extra cast** (`tidePressure` from the Vault also raises risk), while the **Enchanting** business track reduces drift by **`-4%`**. Total drift is clamped to **`[2%, 85%]`**.

When a cast drifts, it triggers one of the charm's linked **quirks**:
- **Harmless:** *Mint Motes*, *Spiral Dust*, *Reversed Sprig*
- **Minor:** *Sulked Kettle* (-2% accept), *Chattering Scales* (-3% valuation)
- **Omen:** *Vault Flare* (-3% accept, flags `omenTriggered: true`)
