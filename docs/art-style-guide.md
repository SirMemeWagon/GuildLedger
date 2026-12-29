# Sunlit Ink

The Brass Ledger crest is Bramblewick’s visual reference. Its brass sprig becomes a two-leaf pin on the shopkeeper’s cap. Its open book folds down to a cream envelope on the satchel. The same spot of crimson seals both. Use one of these shapes to connect new trade objects to the guild. Keep mint light for the Vault and enchanted goods.

![Brass Ledger crest](../godot/assets/brass_ledger_crest.png)

## Drawing for the game

- Paint streets in warm gouache with visible washes in the shadows. Group detail around doorways and leave a clear path between venues. The overhead town view crops the sky. In wider landscapes, use cerulean and tall cloud shapes to frame the ruins.
- Give characters expressive eyes, angular hair and a silhouette that reads against busy cobbles. Use dark brown ink, two planes of cel shading and one warm edge. At map scale, simplify gear to a few large shapes.
- Keep prop contours clear against charcoal. Check each atlas cell at HUD size. Paint blank scrolls and ledgers so Godot can supply live labels.

![Shopkeeper](../godot/assets/shopkeeper.svg)

## Core palette

| Token | Hex | Usage |
|---|---|---|
| `sunlitSkin` | `#ffdbad` | Shopkeeper face in daylight |
| `inkOutline` | `#231c1a` | Crisp warm dark-brown ink linework across characters, props, and icons |
| `ceruleanSky` | `#3f8cd6` | Open sky gradients, arcane highlights, cool balance |
| `cumulusCream` | `#f7f3e8` | Towering fluffy clouds, cel highlights |
| `emeraldHill` | `#4d8a4b` | Lush hills, pine canopies, mossy ruin overgrowth |
| `sunlitMeadow` | `#8fb858` | Sun-dappled foliage and grass edges |
| `ancientStone` | `#9a9586` | Shrine walls, dungeon arches, flagstones |
| `warmCobble` | `#d6be96` | Guild Square paving, winding market paths |
| `terracottaRoof` | `#c86544` | Bramblewick cottages, market awnings |
| `goldenHour` | `#f2b857` | Dappled sunlight, lantern glow, rim lighting |
| `brassAccent` | `#c9973e` | Scales, shop bells, satchel buckles, crests |
| `parchmentCream` | `#f3e6c8` | Ledgers, scrolls, warm UI surfaces |
| `waxCrimson` | `#a83333` | Audit wax seals, ribbons, heart bonds |
| `floraGlowTeal` | `#5be0c2` | Magical shrine flora, potion accents, enchanted steel |
| `coolShadow` | `#344462` | Cel shadow bands, distant ridges, slate accents |
| `cutoutBackdrop` | `#181a20` | Flat uniform backdrop for icons, emblems, and portrait cutouts |


## Producing art

[The style file](../data/aesthetic.json) contains the palette and recipes. Generate a prompt with the appropriate recipe and a subject. For example, in PowerShell run

```powershell
$prompt = node scripts/art-prompt.mjs iconOrEmblem "A brass till key with a folded receipt tied to its handle"
node "C:/Users/cga-t/AppData/Local/Programs/RFabStation/src/draw-cli.js" --prompt $prompt --out "$PWD/till-key.png"
```

Use `environment` for locations and `character` for portraits. Inspect the result before adding it to [the manifest](../godot/assets/manifest.json). Check for stray lettering, clipped silhouettes and changes to venue positions. Sync style changes with `npm run sync:godot-data` and run `npm test`.

## Art in the build

- [Bramblewick](../godot/assets/bramblewick_map.png) uses amber windows, terracotta roofs and a circular plaza echoing the crest. Preserve the twelve venue anchors when repainting.
- The crest and [eight prop icons](../godot/assets/ui_icon_sheet.png) are painted on charcoal. Sample the background before extracting alpha. The 4 × 2 grid leaves one spare pixel row.
- The shopkeeper uses the palette directly in the SVG. Review at 48 × 48 on the map. The cap, seal and satchel should remain distinct.
