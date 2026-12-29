import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  REQUIRED_BUSINESS_TRACK_IDS,
  loadBusinessTracks,
  listBusinessTracks,
  getBusinessTrack,
  validateBusinessTrackCatalog,
  applyTrackModifiers,
  switchBusinessTrack,
  compareBusinessTracks,
} from '../src/business/index.mjs';
import { loadGoodsCatalog, getGood } from '../src/shop/catalog.mjs';
import {
  createShopState,
  buyStock,
  serveBasket,
  applyDailyBusinessTrackUpkeep,
  getAccountingSummary,
} from '../src/shop/counter.mjs';
import { computeMarketValueCents, evaluateDemand } from '../src/shop/demand.mjs';
import { getFloorAccess, executeDelve } from '../src/dungeon/delve.mjs';
import { createSimulationState, endDay, advanceToNextDay, getCounterCustomerCount } from '../src/sim/calendar.mjs';
import { loadCast } from '../src/bonds/catalog.mjs';
import { addTrust, visitConfidant } from '../src/bonds/track.mjs';

const readJson = (rel) => JSON.parse(readFileSync(new URL('../' + rel, import.meta.url), 'utf8'));

describe('business tracks catalog and parity', () => {
  it('defines all five required tracks and keeps data/ and godot/data/ in sync', () => {
    const rawData = readFileSync(new URL('../data/business-tracks.json', import.meta.url));
    const rawGodot = readFileSync(new URL('../godot/data/business-tracks.json', import.meta.url));
    assert.deepEqual(rawData, rawGodot);

    const catalog = loadBusinessTracks();
    const tracks = listBusinessTracks(catalog);
    assert.equal(tracks.length, 5);
    assert.deepEqual(
      tracks.map((t) => t.id),
      REQUIRED_BUSINESS_TRACK_IDS,
    );
  });

  it('gives every track unique perks, unique drawbacks, and valid Bramblewick cross-references', () => {
    const catalog = loadBusinessTracks();
    const town = readJson('data/town.json');
    const cast = readJson('data/cast.json');
    const goods = readJson('data/goods.json');

    const districtIds = new Set(town.districts.map((d) => d.id));
    const confidantIds = new Set(cast.characters.map((c) => c.id));
    const goodIds = new Set(goods.goods.map((g) => g.id));

    const perkLabels = new Set();
    const drawbackLabels = new Set();

    for (const track of listBusinessTracks(catalog)) {
      assert.ok(districtIds.has(track.districtId), `invalid district ${track.districtId}`);
      assert.ok(confidantIds.has(track.linkedConfidant), `invalid confidant ${track.linkedConfidant}`);
      assert.ok(track.recommendedGoods.length >= 2);
      for (const gid of track.recommendedGoods) {
        assert.ok(goodIds.has(gid), `invalid good ${gid} on track ${track.id}`);
      }
      for (const perk of track.perks) {
        assert.ok(!perkLabels.has(perk.label), `duplicate perk label: ${perk.label}`);
        perkLabels.add(perk.label);
      }
      for (const drawback of track.drawbacks) {
        assert.ok(!drawbackLabels.has(drawback.label), `duplicate drawback label: ${drawback.label}`);
        drawbackLabels.add(drawback.label);
      }
    }
  });

  it('rejects malformed catalogs missing a required track or perks/drawbacks', () => {
    const raw = readJson('data/business-tracks.json');
    const missingOne = { ...raw, tracks: raw.tracks.slice(0, 4) };
    assert.throws(() => validateBusinessTrackCatalog(missingOne), /Missing required business track/);

    const noDrawbacks = structuredClone(raw);
    noDrawbacks.tracks[0].drawbacks = [];
    assert.throws(() => validateBusinessTrackCatalog(noDrawbacks), /at least one drawback/);

    const dupId = structuredClone(raw);
    dupId.tracks[1].id = dupId.tracks[0].id;
    assert.throws(() => validateBusinessTrackCatalog(dupId), /Duplicate business track id/);
  });
});

describe('business track modifier application and atomic switching', () => {
  it('produces distinct perks and drawbacks for each of the five tracks', () => {
    const catalog = loadBusinessTracks();
    const base = {
      wholesaleRatio: 0.82,
      valuationMult: 1.0,
      acceptProb: 0.8,
      priceElasticity: 1.2,
      visitors: 4,
      upkeepPerDayCents: 0,
      auditTargetCents: 100000,
      delveLoot: 1,
      delveHazard: 0.35,
      rareFindChance: 0.15,
      bondGainMult: 1.0,
      stockCap: 20,
    };

    const smith = applyTrackModifiers({ ...base, category: 'smithy' }, getBusinessTrack(catalog, 'smithing'));
    assert.ok(smith.valuationMult > base.valuationMult);
    assert.ok(smith.delveHazard < base.delveHazard);
    assert.ok(smith.upkeepPerDayCents > 0);
    const smithCurios = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'smithing'));
    assert.ok(smithCurios.valuationMult < base.valuationMult);

    const tailor = applyTrackModifiers({ ...base, category: 'apothecary' }, getBusinessTrack(catalog, 'tailoring'));
    assert.ok(tailor.visitors > base.visitors);
    assert.ok(tailor.acceptProb > base.acceptProb);
    assert.ok(tailor.valuationMult < base.valuationMult);
    assert.ok(tailor.priceElasticity > base.priceElasticity);

    const enchant = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'enchanting'));
    assert.ok(enchant.valuationMult > base.valuationMult);
    assert.ok(enchant.rareFindChance > base.rareFindChance);
    assert.ok(enchant.upkeepPerDayCents > smith.upkeepPerDayCents);
    assert.ok(enchant.acceptProb < base.acceptProb);

    const mine = applyTrackModifiers({ ...base, category: 'smithy' }, getBusinessTrack(catalog, 'mining'));
    assert.ok(mine.wholesaleRatio < base.wholesaleRatio);
    assert.ok(mine.delveLoot > base.delveLoot);
    assert.ok(mine.visitors < base.visitors);
    assert.ok(mine.delveHazard > base.delveHazard);

    const jewel = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'jeweller'));
    assert.ok(jewel.valuationMult > enchant.valuationMult);
    assert.ok(jewel.bondGainMult > base.bondGainMult);
    assert.ok(jewel.wholesaleRatio > base.wholesaleRatio);
    assert.ok(jewel.visitors < base.visitors);
    assert.ok(jewel.priceElasticity > base.priceElasticity);

    const comparison = compareBusinessTracks(catalog);
    assert.equal(comparison.length, 5);
  });

  it('switches tracks atomically and enforces re-specialization fee', () => {
    const catalog = loadBusinessTracks();
    const initial = { goldCents: 15000, businessTrackId: null, businessTrackHistory: [] };

    const first = switchBusinessTrack(initial, 'smithing', catalog);
    assert.equal(first.changed, true);
    assert.equal(first.costCents, 0);
    assert.equal(first.state.businessTrackId, 'smithing');
    assert.equal(first.state.goldCents, 15000);
    assert.equal(initial.businessTrackId, null);

    // Switching to the same track is a no-op.
    const same = switchBusinessTrack(first.state, 'smithing', catalog);
    assert.equal(same.changed, false);
    assert.equal(same.costCents, 0);

    // Switching to jeweller (180g fee) fails atomically when player has 150g.
    assert.throws(() => switchBusinessTrack(first.state, 'jeweller', catalog), /Insufficient gold/);
    assert.equal(first.state.businessTrackId, 'smithing');
    assert.equal(first.state.goldCents, 15000);

    // Switching to tailoring (90g fee) succeeds and deducts 90g.
    const second = switchBusinessTrack(first.state, 'tailoring', catalog);
    assert.equal(second.changed, true);
    assert.equal(second.previousTrackId, 'smithing');
    assert.equal(second.costCents, 9000);
    assert.equal(second.state.businessTrackId, 'tailoring');
    assert.equal(second.state.goldCents, 6000);
    assert.deepEqual(second.state.businessTrackHistory, ['smithing', 'tailoring']);

    // Unknown track fails atomically.
    assert.throws(() => switchBusinessTrack(second.state, 'alchemy', catalog), /Unknown business track/);
  });

  it('records ledger-reconciled switch fees and applies track wholesale modifiers in buyStock', () => {
    const businessCatalog = loadBusinessTracks();
    const goodsCatalog = loadGoodsCatalog();

    // Baseline buyStock with no business track active.
    const baseShop = createShopState({ catalog: goodsCatalog, startingGoldCents: 30000 });
    buyStock(baseShop, goodsCatalog, 'herb-tonic', 1);
    const baseCost = 30000 - baseShop.goldCents;
    assert.equal(baseCost, 4510);
    assert.equal(getAccountingSummary(baseShop, goodsCatalog).reconciled, true);

    // Switch smithing (0c) -> tailoring (9000c) and verify exact ledger reconciliation.
    const shop = createShopState({ catalog: goodsCatalog, startingGoldCents: 30000 });
    const toSmith = switchBusinessTrack(shop, 'smithing', businessCatalog);
    assert.equal(toSmith.costCents, 0);
    assert.equal(toSmith.ledgerEntry, null);

    const toTailor = switchBusinessTrack(toSmith.state, 'tailoring', businessCatalog);
    assert.equal(toTailor.costCents, 9000);
    assert.equal(toTailor.state.goldCents, 21000);
    assert.ok(toTailor.ledgerEntry);
    assert.equal(toTailor.ledgerEntry.type, 'BUSINESS_TRACK_SWITCH');
    assert.equal(toTailor.ledgerEntry.totalCents, -9000);

    const afterSwitchSummary = getAccountingSummary(toTailor.state, goodsCatalog);
    assert.equal(afterSwitchSummary.ledgerBalanceCents, 21000);
    assert.equal(afterSwitchSummary.netCashFlowCents, -9000);
    assert.equal(afterSwitchSummary.reconciled, true);

    // Mining (-0.10 wholesaleRatioDelta) buys cheaper than baseline; Jeweller (+0.08) costs more.
    const miningShop = switchBusinessTrack(
      createShopState({ catalog: goodsCatalog, startingGoldCents: 30000 }),
      'mining',
      businessCatalog,
    ).state;
    buyStock(miningShop, goodsCatalog, 'herb-tonic', 1);
    const miningCost = 30000 - miningShop.goldCents;
    assert.equal(miningCost, 3960);
    assert.ok(miningCost < baseCost);
    assert.equal(getAccountingSummary(miningShop, goodsCatalog).reconciled, true);

    const jewellerShop = switchBusinessTrack(
      createShopState({ catalog: goodsCatalog, startingGoldCents: 30000 }),
      'jeweller',
      businessCatalog,
    ).state;
    buyStock(jewellerShop, goodsCatalog, 'herb-tonic', 1);
    const jewellerCost = 30000 - jewellerShop.goldCents;
    assert.equal(jewellerCost, 4950);
    assert.ok(jewellerCost > baseCost);
    assert.equal(getAccountingSummary(jewellerShop, goodsCatalog).reconciled, true);
  });

  it('preserves lower item wholesaleRatio at Bram R1+ before applying track delta (herb-tonic 0.60 regression)', () => {
    const businessCatalog = loadBusinessTracks();
    const baseGoods = loadGoodsCatalog();
    const customCatalog = {
      ...baseGoods,
      goods: baseGoods.goods.map((g) =>
        g.id === 'herb-tonic' ? { ...g, wholesaleRatio: 0.6 } : g
      ),
      goodsById: new Map(
        Array.from(baseGoods.goodsById.entries()).map(([k, v]) =>
          k === 'herb-tonic' ? [k, { ...v, wholesaleRatio: 0.6 }] : [k, v]
        )
      ),
    };

    const runBuy = (trackId, context = {}) => {
      let shop = createShopState({ catalog: customCatalog, startingGoldCents: 30000, bonds: { orin: 0, sera: 0, bram: 1 } });
      if (trackId) {
        shop = switchBusinessTrack(shop, trackId, businessCatalog).state;
      }
      buyStock(shop, customCatalog, 'herb-tonic', 1, context);
      assert.equal(getAccountingSummary(shop, customCatalog).reconciled, true);
      return 30000 - shop.goldCents;
    };

    assert.equal(runBuy(null), 3300); // 5500 * min(0.60, 0.72)
    assert.equal(runBuy('smithing'), 3300); // 5500 * (0.60 + 0.00)
    assert.equal(runBuy('mining'), 2750); // 5500 * (0.60 - 0.10)
    assert.equal(runBuy('mining', { wholesaleRatio: 0.8 }), 4400); // explicit override preserved
  });

  it('wires valuation, acceptance, daily upkeep, and delve hazard/loot perks into gameplay', () => {
    const businessCatalog = loadBusinessTracks();
    const goodsCatalog = loadGoodsCatalog();
    const ironDagger = getGood(goodsCatalog, 'iron-dagger');
    const copperReliquary = getGood(goodsCatalog, 'copper-reliquary');
    const herbTonic = getGood(goodsCatalog, 'herb-tonic');

    const smithTrack = getBusinessTrack(businessCatalog, 'smithing');
    const tailorTrack = getBusinessTrack(businessCatalog, 'tailoring');
    const enchantTrack = getBusinessTrack(businessCatalog, 'enchanting');
    const jewelTrack = getBusinessTrack(businessCatalog, 'jeweller');

    // Valuation perks and drawbacks
    const baseSmithyVal = computeMarketValueCents(ironDagger);
    assert.ok(computeMarketValueCents(ironDagger, { track: smithTrack }) > baseSmithyVal);
    assert.ok(computeMarketValueCents(copperReliquary, { track: smithTrack }) < computeMarketValueCents(copperReliquary));
    assert.ok(computeMarketValueCents(copperReliquary, { track: jewelTrack }) > computeMarketValueCents(copperReliquary, { track: enchantTrack }));

    // Acceptance probability modifiers:
    // At fair pricing (0.95x), tailoring's +8% acceptance perk lifts probability above baseline
    // while enchanting's -7% superstitious-buyer drawback lowers it.
    const fairPrice = Math.round(herbTonic.baseCents * 0.95);
    const baseFair = evaluateDemand(herbTonic, fairPrice);
    const tailorFair = evaluateDemand(herbTonic, fairPrice, { track: tailorTrack });
    const enchantFair = evaluateDemand(herbTonic, fairPrice, { track: enchantTrack });
    assert.ok(tailorFair.acceptProbability > baseFair.acceptProbability);
    assert.ok(enchantFair.acceptProbability < baseFair.acceptProbability);

    // At marked-up pricing (1.15x), tailoring's lower valuation + +0.20 elasticity drawback punishes markups.
    const markupPrice = Math.round(herbTonic.baseCents * 1.15);
    const baseMarkup = evaluateDemand(herbTonic, markupPrice);
    const tailorMarkup = evaluateDemand(herbTonic, markupPrice, { track: tailorTrack });
    assert.ok(tailorMarkup.acceptProbability < baseMarkup.acceptProbability);

    // Daily upkeep charges reconciled ledger entries
    const smithShop = switchBusinessTrack(
      createShopState({ catalog: goodsCatalog, startingGoldCents: 30000 }),
      'smithing',
      businessCatalog,
    ).state;
    const upkeep = applyDailyBusinessTrackUpkeep(smithShop);
    assert.equal(upkeep.upkeepDueCents, 2200);
    assert.equal(upkeep.chargedCents, 2200);
    assert.equal(upkeep.shortfallCents, 0);
    assert.equal(upkeep.ledgerEntry.type, 'BUSINESS_TRACK_UPKEEP');
    assert.equal(smithShop.goldCents, 27800);
    assert.equal(getAccountingSummary(smithShop, goodsCatalog).reconciled, true);

    // Delve hazard and bonus loot modifiers
    const baseFloor = getFloorAccess({ shop: { goldCents: 30000, bonds: { orin: 0 } }, calendar: { day: 1, cycle: 1, dungeonHints: [] } }, 1);
    const smithFloor = getFloorAccess({ shop: { goldCents: 30000, bonds: { orin: 0 }, businessTrackId: 'smithing' }, calendar: { day: 1, cycle: 1, dungeonHints: [] } }, 1);
    const miningFloor = getFloorAccess({ shop: { goldCents: 30000, bonds: { orin: 0 }, businessTrackId: 'mining' }, calendar: { day: 1, cycle: 1, dungeonHints: [] } }, 1);
    assert.ok(smithFloor.hazardChance < baseFloor.hazardChance);
    assert.ok(miningFloor.hazardChance > baseFloor.hazardChance);
    assert.equal(miningFloor.bonusLootItems, baseFloor.bonusLootItems + 1);
  });

  it('applies daily upkeep on endDay, visitorBonus, mining loot at Orin R0, rareFindDelta, jeweller bondGainMult, and serveBasket valuation', () => {
    const businessCatalog = loadBusinessTracks();
    const goodsCatalog = loadGoodsCatalog();
    const castCatalog = loadCast();

    // 1. Daily upkeep charged once on endDay() with reconciled ledger entries.
    const smithSim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 30000 });
    smithSim.shop = switchBusinessTrack(smithSim.shop, 'smithing', businessCatalog).state;
    endDay(smithSim);
    assert.equal(smithSim.calendar.day, 2);
    assert.equal(smithSim.shop.goldCents, 27800);
    assert.equal(getAccountingSummary(smithSim.shop, goodsCatalog).reconciled, true);

    const enchantSim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 30000 });
    enchantSim.shop = switchBusinessTrack(enchantSim.shop, 'enchanting', businessCatalog).state;
    endDay(enchantSim);
    assert.equal(enchantSim.calendar.day, 2);
    assert.equal(enchantSim.shop.goldCents, 27400);
    assert.equal(getAccountingSummary(enchantSim.shop, goodsCatalog).reconciled, true);

    // 2. visitorBonus reflected in getCounterCustomerCount.
    const makeSimWithTrack = (trackId) => {
      const sim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 30000 });
      if (trackId) sim.shop = switchBusinessTrack(sim.shop, trackId, businessCatalog).state;
      return sim;
    };
    assert.equal(getCounterCustomerCount(makeSimWithTrack(null)), 3);
    assert.equal(getCounterCustomerCount(makeSimWithTrack('smithing')), 3);
    assert.equal(getCounterCustomerCount(makeSimWithTrack('tailoring')), 5);
    assert.equal(getCounterCustomerCount(makeSimWithTrack('mining')), 2);
    assert.equal(getCounterCustomerCount(makeSimWithTrack('jeweller')), 2);

    // 3. Mining gets +1 bonus loot at Tier 1 hazard:false Orin R0 independently of Orin R2.
    const baseDelve = executeDelve(makeSimWithTrack(null), goodsCatalog, 1, { hazard: false });
    const miningDelve = executeDelve(makeSimWithTrack('mining'), goodsCatalog, 1, { hazard: false });
    assert.equal(baseDelve.lootGoodIds.length, 3);
    assert.equal(miningDelve.lootGoodIds.length, 4);

    // 4. Enchanting rareFindDelta (+0.15) lifts Tier 2 fight rare roll (0.35 -> 0.50).
    const rollAt40 = () => 0.4;
    const baseRareSim = makeSimWithTrack(null);
    baseRareSim.calendar.day = 4;
    const baseRare = executeDelve(baseRareSim, goodsCatalog, 2, {
      combatMode: 'fight',
      hazard: false,
      rng: rollAt40,
      cast: castCatalog,
    });
    const enchantRareSim = makeSimWithTrack('enchanting');
    enchantRareSim.calendar.day = 4;
    const enchantRare = executeDelve(enchantRareSim, goodsCatalog, 2, {
      combatMode: 'fight',
      hazard: false,
      rng: rollAt40,
      cast: castCatalog,
    });
    assert.equal(baseRare.rareLootObtained, false);
    assert.equal(enchantRare.rareLootObtained, true);
    // 5. Jeweller bondGainMult (1.15x) boosts trust awards.
    const jewelSim = makeSimWithTrack('jeweller');
    const trustRes = addTrust(jewelSim, castCatalog, 'orin', 20);
    assert.equal(trustRes.trustAfter - trustRes.trustBefore, 23);

    // 6. serveBasket records track-adjusted marketValueCents (smithing iron-dagger: 10030c).
    const saleSim = makeSimWithTrack('smithing');
    saleSim.shop.stock['iron-dagger'] = 1;
    serveBasket(saleSim.shop, goodsCatalog, [{ goodId: 'iron-dagger', qty: 1, unitPriceCents: 10000 }]);
    const saleEntry = saleSim.shop.ledger.at(-1);
    assert.equal(saleEntry.type, 'SALE');
    assert.equal(saleEntry.marketValueCents, 10030);
    assert.equal(getAccountingSummary(saleSim.shop, goodsCatalog).reconciled, true);
  });

  it('charges daily upkeep on all 14 closed days including Day 14 before Audit and never double-charges', () => {
    const businessCatalog = loadBusinessTracks();
    const goodsCatalog = loadGoodsCatalog();

    // Normal 14 endDay() calls on smithing (2200c/day -> 14 * 2200 = 30800c -> 69200c).
    const sim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 100000 });
    sim.shop = switchBusinessTrack(sim.shop, 'smithing', businessCatalog).state;
    for (let d = 0; d < 14; d += 1) {
      endDay(sim);
    }
    const upkeepEntries = sim.shop.ledger.filter((e) => e.type === 'BUSINESS_TRACK_UPKEEP');
    assert.equal(upkeepEntries.length, 14);
    assert.equal(sim.shop.goldCents, 69200);
    assert.equal(sim.calendar.phase, 'AUDIT');
    assert.equal(getAccountingSummary(sim.shop, goodsCatalog).reconciled, true);

    // Skip path (allowSkipRemaining) on Day 14 also charges Day 14 once.
    const skipSim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 100000 });
    skipSim.shop = switchBusinessTrack(skipSim.shop, 'smithing', businessCatalog).state;
    for (let d = 0; d < 13; d += 1) {
      endDay(skipSim);
    }
    advanceToNextDay(skipSim, { allowSkipRemaining: true });
    assert.equal(skipSim.shop.ledger.filter((e) => e.type === 'BUSINESS_TRACK_UPKEEP').length, 14);
    assert.equal(skipSim.shop.goldCents, 69200);
    assert.equal(getAccountingSummary(skipSim.shop, goodsCatalog).reconciled, true);
  });

  it('accumulates jeweller fractional bondGainMult across repeated 2-point visits and save/load', () => {
    const businessCatalog = loadBusinessTracks();
    const goodsCatalog = loadGoodsCatalog();
    const castCatalog = loadCast();

    const baseSim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 100000 });
    let jewelSim = createSimulationState({ catalog: goodsCatalog, startingGoldCents: 100000 });
    jewelSim.shop = switchBusinessTrack(jewelSim.shop, 'jeweller', businessCatalog).state;

    for (let d = 0; d < 10; d += 1) {
      visitConfidant(baseSim, castCatalog, goodsCatalog, 'orin', { gift: true, consumeSlot: true });
      endDay(baseSim);

      visitConfidant(jewelSim, castCatalog, goodsCatalog, 'orin', { gift: true, consumeSlot: true });
      endDay(jewelSim);

      // Verify fractional remainder survives JSON save/load cleanly.
      jewelSim = JSON.parse(JSON.stringify(jewelSim));
    }
    assert.equal(baseSim.trust.orin, 20);
    assert.equal(jewelSim.trust.orin, 23);
  });
});
