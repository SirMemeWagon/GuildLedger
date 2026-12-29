import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BondError,
  addTrust,
  computeBondEffects,
  getCharacter,
  getDungeonHints,
  getPendingScenes,
  loadCast,
  playSceneChoice,
  syncBondEffects,
  visitConfidant,
} from '../src/bonds/index.mjs';
import { executeDelve, getFloorAccess, planDelve } from '../src/dungeon/index.mjs';
import {
  ShopError,
  buyStock,
  computeMarketValueCents,
  getAccountingSummary,
  isRareGoodUnlocked,
  listAvailableWholesaleGoods,
  loadGoodsCatalog,
  serveCustomer,
  toCents,
} from '../src/shop/index.mjs';
import {
  ACTION_TYPES,
  AUDIT_GRADES,
  LOCKED_SPEC_PRESET,
  consumeAction,
  createSimulationState,
  getCounterCustomerCount,
  resolveAudit,
} from '../src/sim/index.mjs';

const catalog = loadGoodsCatalog();
const cast = loadCast();

describe('Confidant bond track: threshold scenes & cross-system effects', () => {
  it('raises Orin through Rank 1 and Rank 2, triggering both scenes and updating shop + dungeon systems', () => {
    const state = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingGoldCents: toCents('500.00'),
    });
    // Enable bond-gated rare wholesale stock to assert rare stock access end-to-end.
    state.shop.enforceRareStockGating = true;
    syncBondEffects(state, cast);

    // Baseline (Rank 0): Tier 2 locked on Day 1, T1 fee 60g, no bonus loot, Warded Blade locked.
    const t1Before = getFloorAccess(state, 1, { cast });
    const t2Before = getFloorAccess(state, 2, { cast });
    assert.equal(t1Before.feeCents, 6000);
    assert.equal(t1Before.bonusLootItems, 0);
    assert.equal(t2Before.unlocked, false);
    assert.equal(t2Before.feeCents, 15000);
    assert.equal(isRareGoodUnlocked(state.shop, catalog, 'warded-blade'), false);
    assert.throws(
      () => buyStock(state.shop, catalog, 'warded-blade', 1),
      (err) => err instanceof ShopError && err.code === 'RARE_STOCK_LOCKED'
    );

    // Visit Orin #1 (trust 0 -> 1): micro-boon adds +1 Scrap Tonic + hazard warning hint.
    const v1 = visitConfidant(state, cast, catalog, 'orin', { consumeSlot: true });
    assert.equal(v1.rankBefore, 0);
    assert.equal(v1.rankAfter, 0);
    assert.equal(state.shop.stock['scrap-tonic'], 1);
    assert.equal(v1.triggeredScenes.length, 0);
    assert.ok(getDungeonHints(state, cast).some((h) => h.id === 'orin-micro-delve-warning'));

    // Visit Orin #2 with favorite gift (herb-tonic -> +3 trust? Wait: 1 base + 2 favorite = +3 -> trust 4, Rank 1!).
    const v2 = visitConfidant(state, cast, catalog, 'orin', { giftGoodId: 'herb-tonic' });
    assert.equal(v2.rankBefore, 0);
    assert.equal(v2.rankAfter, 1);
    assert.equal(v2.giftApplied.favorite, true);
    assert.deepEqual(
      v2.triggeredScenes.map((s) => s.sceneId),
      ['orin-scene-01']
    );

    // Check Dungeon system after Rank 1: early Tier 2 unlock, discounted fees, R1 hint.
    const t1AfterR1 = getFloorAccess(state, 1, { cast });
    const t2AfterR1 = getFloorAccess(state, 2, { cast });
    assert.equal(state.calendar.tier2Unlocked, true);
    assert.equal(t1AfterR1.feeCents, 4000);
    assert.equal(t1AfterR1.discountCents, 2000);
    assert.equal(t2AfterR1.unlocked, true);
    assert.equal(t2AfterR1.feeCents, 11000);
    assert.equal(t2AfterR1.discountCents, 4000);
    assert.ok(t2AfterR1.hints.some((h) => h.id === 'orin-r1-survey-gate'));

    // Rare stock still locked until Rank 2.
    assert.equal(isRareGoodUnlocked(state.shop, catalog, 'warded-blade'), false);

    // Play Orin R1 threshold scene ("fair-split" gives +2 trust -> 4+2=6 -> crosses Rank 2!).
    const pendingR1 = getPendingScenes(state, cast, 'orin');
    assert.equal(pendingR1.length, 1);
    const s1 = playSceneChoice(state, cast, catalog, 'orin-scene-01', 'fair-split');
    assert.equal(s1.trustResults[0].rankBefore, 1);
    assert.equal(s1.trustResults[0].rankAfter, 2);
    assert.equal(state.bondTrack.flags.orin_knows_fair_split, true);

    // Scene replay must be blocked.
    assert.throws(
      () => playSceneChoice(state, cast, catalog, 'orin-scene-01', 'fair-split'),
      (err) => err instanceof BondError && err.code === 'SCENE_ALREADY_SEEN'
    );

    // Threshold 2 scene is now pending! Play it too.
    const pendingR2 = getPendingScenes(state, cast, 'orin');
    assert.deepEqual(
      pendingR2.map((p) => p.sceneId),
      ['orin-scene-02']
    );
    const s2 = playSceneChoice(state, cast, catalog, 'orin-scene-02', 'take-surplus-key');
    assert.equal(state.bondTrack.flags.orin_surplus_rack_unlocked, true);
    assert.equal(s2.effects.ranks.orin, 2);

    // Verify DUNGEON system reflects Rank 2: bonus loot item + R2 alcove hint + actual delve loot!
    const t2Plan = planDelve(state, 2, { cast });
    assert.equal(t2Plan.bonusLootItems, 1);
    assert.equal(t2Plan.bonusGoodId, 'copper-reliquary');
    assert.ok(t2Plan.hints.some((h) => h.id === 'orin-r2-salvage-alcove'));
    assert.equal(t2Plan.expectedGoodIds.length, 4); // 3 safe + 1 Orin R2 bonus

    const delve = executeDelve(state, catalog, 2, { cast, consumeSlot: true });
    assert.equal(delve.feeChargedCents, 11000);
    assert.equal(delve.discountCents, 4000);
    assert.equal(delve.lootGoodIds.length, 4);
    assert.ok(delve.lootGoodIds.includes('copper-reliquary'));

    // Verify SHOP system reflects Rank 2: rare wholesale access unlocked for Warded Blade!
    assert.equal(isRareGoodUnlocked(state.shop, catalog, 'warded-blade'), true);
    assert.ok(
      listAvailableWholesaleGoods(state.shop, catalog).some((g) => g.id === 'warded-blade')
    );
    const bought = buyStock(state.shop, catalog, 'warded-blade', 1);
    assert.equal(bought.goodId, 'warded-blade');
    assert.equal(bought.unitCostCents, 15170); // 185g * 0.82 = 151.70g

    // Full ledger reconciliation holds across micro-boons, scenes, delve fee, and wholesale buy.
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('automatically applies Bram wholesale discount & Audit grace token and unlocks rare Moonstone Seal', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('600.00'),
    });
    state.shop.enforceRareStockGating = true;
    syncBondEffects(state, cast);

    // Before Bram R1: standard 82% wholesale.
    const before = buyStock(state.shop, catalog, 'copper-reliquary', 1);
    assert.equal(before.unitCostCents, 9840); // 120 * 0.82

    // Jump Bram directly through R1 (trust 2) and R2 (trust 5) in one call: BOTH scenes queue!
    const jump = addTrust(state, cast, 'bram', 5, { source: 'test' });
    assert.equal(jump.rankAfter, 2);
    assert.deepEqual(
      jump.triggeredScenes.map((s) => s.sceneId),
      ['bram-scene-01', 'bram-scene-02']
    );

    // Shop buyStock automatically picks up state.shop.bonds.bram === 2 (72% discount) with no override!
    const after = buyStock(state.shop, catalog, 'copper-reliquary', 1);
    assert.equal(after.unitCostCents, 8640); // 120 * 0.72

    // Rare Moonstone Seal is now purchasable wholesale!
    assert.equal(isRareGoodUnlocked(state.shop, catalog, 'moonstone-seal'), true);
    const rareBuy = buyStock(state.shop, catalog, 'moonstone-seal', 1);
    assert.equal(rareBuy.unitCostCents, 16560); // 230 * 0.72

    // Audit grace token reported in bond effects.
    const fx = computeBondEffects(state, cast);
    assert.equal(fx.audit.graceTokensAvailable, 1);
    assert.equal(fx.audit.graceFloorFrac, 0.85);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('automatically applies Sera trend preview, +10% valuation, and +1 shift customer', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('200.00'),
      startingStock: { 'herb-tonic': 3 },
      startingPrices: { 'herb-tonic': 6050 }, // 55 * 1.10 (exact fair w/ Sera R2)
    });
    syncBondEffects(state, cast);

    assert.equal(computeBondEffects(state, cast).shop.previewNextTrend, false);
    assert.equal(getCounterCustomerCount(state), 3);

    // Raise Sera to R1 -> trend preview.
    addTrust(state, cast, 'sera', 2);
    assert.equal(computeBondEffects(state, cast).shop.previewNextTrend, true);

    // Raise Sera to R2 -> +10% sale price valuation flows automatically into serveCustomer!
    addTrust(state, cast, 'sera', 3); // total 5 -> R2
    assert.equal(state.shop.bonds.sera, 2);
    assert.equal(computeMarketValueCents(catalog.goodsById.get('herb-tonic'), { seraRank: state.shop.bonds.sera }), 6050);

    const sale = serveCustomer(
      state.shop,
      catalog,
      { id: 'c1', name: 'Regular', maxPayMultiplier: 1.0, items: [{ goodId: 'herb-tonic', qty: 1 }] },
      { trend: { category: 'none', mult: 1.0 } }
    );
    assert.equal(sale.purchased, true);
    assert.equal(sale.revenueCents, 6050); // Would be rejected at 5500 maxPay without Sera R2!

    // Raise Sera to R3 -> +1 customer per shift!
    addTrust(state, cast, 'sera', 4); // total 9 -> R3
    assert.equal(getCounterCustomerCount(state), 4);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('applies Tamsin dungeon hazard mitigation, 50% recovery, and reliable Room 3 Moonstone Seal', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('400.00'),
    });
    // Day 4+ unlocks Tier 2 normally; test Tamsin R1 & R2 independently of Orin.
    state.calendar.day = 4;
    syncBondEffects(state, cast);

    const before = getFloorAccess(state, 2, { cast });
    assert.equal(before.hazardChance, 0.25);
    assert.equal(before.hazardRecoveryRate, 0);

    // R1: halved hazard chance + 50% recovery + hint.
    addTrust(state, cast, 'tamsin', 2);
    const afterR1 = getFloorAccess(state, 2, { cast });
    assert.equal(afterR1.hazardChance, 0.125);
    assert.equal(afterR1.hazardRecoveryRate, 0.5);
    assert.ok(afterR1.hints.some((h) => h.id === 'tamsin-r1-false-hinges'));

    // R2: reliable Room 3 Moonstone Seal pull even on hazard + rare stock access!
    addTrust(state, cast, 'tamsin', 3); // total 5 -> R2
    const afterR2 = getFloorAccess(state, 2, { cast });
    assert.equal(afterR2.pushRoom3BonusReliable, true);
    assert.ok(afterR2.hints.some((h) => h.id === 'tamsin-r2-room-3-lanterns'));

    const delve = executeDelve(state, catalog, 2, { cast, pushRoom3: true, hazard: true });
    assert.ok(delve.lootGoodIds.includes('moonstone-seal'));
    assert.equal(delve.droppedGoodId, 'warded-blade'); // index 1 lost to hazard
    assert.equal(delve.recoveryCents, 9250); // 185g * 50% = 92.50g recovered
    assert.equal(isRareGoodUnlocked(state.shop, catalog, 'moonstone-seal', { requireBondUnlock: true }), true);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('handles Doran consignment swap, odd-lot offer, and stockRemove fallback gold cleanly', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('200.00'),
      startingStock: {}, // No herb-tonic for share-tonic fallback check
    });
    syncBondEffects(state, cast);

    const v1 = visitConfidant(state, cast, catalog, 'doran');
    assert.ok(v1.microBoon.offer);
    assert.equal(v1.microBoon.offer.goodId, 'silver-buckler');
    assert.equal(v1.microBoon.offer.priceCents, 11625);

    const v2 = visitConfidant(state, cast, catalog, 'doran', { gift: true });
    assert.equal(v2.rankAfter, 1);
    const fx = computeBondEffects(state, cast);
    assert.equal(fx.inventory.consignmentSwapsPerCycle, 1);
    assert.equal(fx.inventory.maxItemsPerSwap, 2);
    assert.equal(fx.inventory.swapCreditRate, 0.85);

    // Choose "share-tonic" with 0 herb-tonics in stock -> triggers fallbackGoldDeltaCents (-20g).
    const sceneRes = playSceneChoice(state, cast, catalog, 'doran-scene-01', 'share-tonic');
    assert.equal(sceneRes.usedFallbackGold, true);
    assert.equal(sceneRes.goldDeltaCents, -2000);
    assert.equal(state.bondTrack.flags.doran_mules_fed, true);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('blocks un-unlocked scenes and keeps core Audit relief aligned to Orin/Sera/Bram', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('3900.00'),
    });
    syncBondEffects(state, cast);

    assert.throws(
      () => playSceneChoice(state, cast, catalog, 'orin-scene-02', 'take-surplus-key'),
      (err) => err instanceof BondError && err.code === 'SCENE_NOT_UNLOCKED'
    );

    // Raise expansion cast Tamsin + Doran only — core Audit relief stays strictly locked to core 3.
    addTrust(state, cast, 'tamsin', 5);
    addTrust(state, cast, 'doran', 2);
    const fx = computeBondEffects(state, cast);
    assert.equal(fx.audit.coreBondRanksTotal, 0);
    assert.equal(fx.audit.allBondRanksTotal, 3);

    // Raise Orin R1 + Sera R1 -> 2 core ranks -> 160g relief -> Due = 3,840g -> Clean Pass!
    addTrust(state, cast, 'orin', 2);
    addTrust(state, cast, 'sera', 2);
    state.calendar.phase = 'AUDIT';
    const audit = resolveAudit(state, catalog);
    assert.equal(audit.bondReliefCents, 16000);
    assert.equal(audit.dueCents, 384000);
    assert.equal(audit.grade, AUDIT_GRADES.CLEAN_PASS);
    assert.ok(getCharacter(cast, 'orin').scenes.length >= 2);
  });

  it('stamps expansion NPC Dusk visits with the visited day (not D+1) and enforces same-day limit', () => {
    const state = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingGoldCents: toCents('200.00'),
    });
    syncBondEffects(state, cast);

    // Move Day 1 Daylight -> Dusk.
    consumeAction(state, { type: ACTION_TYPES.REST });
    assert.equal(state.calendar.day, 1);
    assert.equal(state.calendar.slot, 'Dusk');

    // Visit Tamsin on Day 1 Dusk -> auto-advances to Day 2 Daylight, but todayKey MUST be 1:1:tamsin.
    visitConfidant(state, cast, catalog, 'tamsin', { consumeSlot: true });
    assert.equal(state.calendar.day, 2);
    assert.equal(state.calendar.slot, 'Daylight');
    assert.equal(state.bondTrack.microBoons[0].todayKey, '1:1:tamsin');

    // Visiting Tamsin again on Day 2 MUST succeed (not throw DAILY_BOND_LIMIT).
    const d2Tamsin = visitConfidant(state, cast, catalog, 'tamsin', { consumeSlot: true });
    assert.equal(d2Tamsin.rankAfter, 1);
    assert.equal(state.bondTrack.microBoons[1].todayKey, '1:2:tamsin');

    // Visiting Tamsin a second time on Day 2 Dusk MUST throw DAILY_BOND_LIMIT without burning the slot.
    assert.throws(
      () => visitConfidant(state, cast, catalog, 'tamsin', { consumeSlot: true }),
      (err) => err instanceof BondError && err.code === 'DAILY_BOND_LIMIT'
    );
    assert.equal(state.calendar.day, 2);
    assert.equal(state.calendar.slot, 'Dusk');
    assert.equal(state.calendar.actionsRemaining, 1);

    // Also verify Doran odd-lot offer day stamp on Dusk visit matches visited day (Day 2, not Day 3).
    const d2Doran = visitConfidant(state, cast, catalog, 'doran', { consumeSlot: true });
    assert.equal(state.calendar.day, 3);
    assert.equal(d2Doran.microBoon.offer.day, 2);
  });

  it('does not burn a slot or mutate state when gift gold or gift stock is insufficient', () => {
    const state = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingGoldCents: 1000, // 10g < 40g default gift cost
      startingStock: {},
    });
    syncBondEffects(state, cast);

    // Paid gift fails atomically before consuming Daylight slot.
    assert.throws(
      () => visitConfidant(state, cast, catalog, 'orin', { gift: true, consumeSlot: true }),
      (err) => err instanceof BondError && err.code === 'INSUFFICIENT_GOLD'
    );
    assert.equal(state.calendar.day, 1);
    assert.equal(state.calendar.slot, 'Daylight');
    assert.equal(state.calendar.actionsRemaining, 2);
    assert.equal(state.shop.goldCents, 1000);
    assert.equal(state.trust.orin, 0);
    assert.equal(state.shop.ledger.length, 0);

    // Out-of-stock item gift fails atomically before consuming Daylight slot.
    assert.throws(
      () => visitConfidant(state, cast, catalog, 'orin', { giftGoodId: 'herb-tonic', consumeSlot: true }),
      (err) => err instanceof BondError && err.code === 'INSUFFICIENT_STOCK'
    );
    assert.equal(state.calendar.day, 1);
    assert.equal(state.calendar.slot, 'Daylight');
    assert.equal(state.calendar.actionsRemaining, 2);
    assert.equal(state.trust.orin, 0);
    assert.equal(state.shop.ledger.length, 0);

    // Scene choice with missing stock and insufficient fallback gold leaves state untouched.
    addTrust(state, cast, 'doran', 2);
    const ledgerBefore = state.shop.ledger.length;
    assert.throws(
      () => playSceneChoice(state, cast, catalog, 'doran-scene-01', 'share-tonic'),
      (err) => err instanceof BondError && err.code === 'INSUFFICIENT_GOLD'
    );
    assert.equal(state.shop.goldCents, 1000);
    assert.equal(state.shop.ledger.length, ledgerBefore);
    assert.ok(getPendingScenes(state, cast, 'doran').some((p) => p.sceneId === 'doran-scene-01'));
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });
});
