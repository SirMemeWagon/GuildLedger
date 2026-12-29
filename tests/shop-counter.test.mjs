import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ShopError,
  addLootStock,
  applyMultiplierCents,
  buyStock,
  computeMarketValueCents,
  computeWholesaleUnitCents,
  createShopState,
  decideCustomerPurchase,
  evaluateDemand,
  formatGold,
  fromCents,
  getAccountingSummary,
  getGood,
  listGoods,
  loadGoodsCatalog,
  runCounterShift,
  serveBasket,
  serveCustomer,
  setPrice,
  setPriceFromMultiplier,
  setPriceStance,
  toCents,
  validateCatalog,
} from '../src/shop/index.mjs';

const catalog = loadGoodsCatalog();

describe('money helpers (exact integer-cent accounting)', () => {
  it('converts gold strings and numbers to exact cents without float drift', () => {
    assert.equal(toCents(19.99), 1999);
    assert.equal(toCents('63.99g'), 6399);
    assert.equal(toCents('0.10') + toCents('0.20'), 30);
    assert.equal(fromCents(55638), 556.38);
    assert.equal(formatGold(55638), '556.38g');
    assert.equal(formatGold(-450), '-4.50g');
    assert.equal(formatGold(0), '0.00g');
    assert.equal(applyMultiplierCents(100, 1.005), 101);
  });

  it('rejects sub-cent precision unless allowRounding is enabled', () => {
    assert.throws(() => toCents(1.234), RangeError);
    assert.throws(() => toCents('1.235g'), RangeError);
    assert.equal(toCents('1.235g', { allowRounding: true }), 124);
  });
});

describe('goods catalog loading and validation', () => {
  it('loads data/goods.json aligned with Locked Spec v1.0 values', () => {
    assert.equal(catalog.categories.length, 3);
    assert.equal(catalog.defaultWholesaleRatio, 0.82);
    assert.equal(catalog.bramR1WholesaleRatio, 0.72);
    assert.equal(listGoods(catalog, { tag: 'vs-core' }).length, 7);
    assert.ok(listGoods(catalog, { category: 'apothecary' }).length >= 3);
    assert.ok(listGoods(catalog, { category: 'smithy' }).length >= 3);
    assert.ok(listGoods(catalog, { category: 'curios' }).length >= 3);

    assert.equal(getGood(catalog, 'scrap-tonic').baseCents, 3000);
    assert.equal(getGood(catalog, 'herb-tonic').baseCents, 5500);
    assert.equal(getGood(catalog, 'sunbloom-elixir').baseCents, 11500);
    assert.equal(getGood(catalog, 'iron-dagger').baseCents, 8500);
    assert.equal(getGood(catalog, 'warded-blade').baseCents, 18500);
    assert.equal(getGood(catalog, 'copper-reliquary').baseCents, 12000);
    assert.equal(getGood(catalog, 'moonstone-seal').baseCents, 23000);
  });

  it('computes wholesale cost with Locked Spec 0.82 ratio and Bram R1 0.72 discount', () => {
    const reliquary = getGood(catalog, 'copper-reliquary'); // 120.00g
    assert.equal(computeWholesaleUnitCents(reliquary, catalog), 9840);
    assert.equal(computeWholesaleUnitCents(reliquary, catalog, { bramRank: 1 }), 8640);
    assert.equal(computeWholesaleUnitCents(reliquary, catalog, { wholesaleRatio: 0.5 }), 6000);
  });

  it('rejects malformed catalogs', () => {
    assert.throws(
      () => validateCatalog({ categories: [], goods: [] }),
      /non-empty categories/
    );
    assert.throws(
      () =>
        validateCatalog({
          categories: [{ id: 'apothecary', name: 'Apothecary' }],
          goods: [
            { id: 'dup', name: 'A', category: 'apothecary', baseCents: 100 },
            { id: 'dup', name: 'B', category: 'apothecary', baseCents: 100 },
          ],
        }),
      /Duplicate good id/
    );
    assert.throws(
      () =>
        validateCatalog({
          categories: [{ id: 'apothecary', name: 'Apothecary' }],
          goods: [{ id: 'bad', name: 'Bad', category: 'unknown', baseCents: 100 }],
        }),
      /unknown category/
    );
  });
});

describe('exact-cent basket settlement (headline accounting test)', () => {
  it('buys wholesale stock, sets prices, sells a known basket, and matches expected gold to the cent', () => {
    const state = createShopState({
      catalog,
      startingGoldCents: toCents('500.00'),
    });

    // 1. Buy wholesale stock (0.82 standard, 0.72 Bram R1 — including fractional gold cents!)
    const buy1 = buyStock(state, catalog, 'herb-tonic', 3); // 3 * 45.10 = 135.30g
    assert.equal(buy1.unitCostCents, 4510);
    assert.equal(buy1.totalCostCents, 13530);

    const buy2 = buyStock(state, catalog, 'iron-dagger', 2); // 2 * 69.70 = 139.40g
    assert.equal(buy2.unitCostCents, 6970);
    assert.equal(buy2.totalCostCents, 13940);

    const buy3 = buyStock(state, catalog, 'copper-reliquary', 1, { bramRank: 1 }); // 1 * 86.40 = 86.40g
    assert.equal(buy3.unitCostCents, 8640);
    assert.equal(buy3.totalCostCents, 8640);

    assert.equal(state.goldCents, 13890); // 500.00 - 361.10 = 138.90g

    // 2. Set shelf prices with odd cents
    setPrice(state, catalog, 'herb-tonic', toCents('63.99'));
    setPrice(state, catalog, 'iron-dagger', toCents('114.25'));
    setPrice(state, catalog, 'copper-reliquary', toCents('175.50'));

    // 3. Sell known basket
    const receipt = serveBasket(
      state,
      catalog,
      [
        { goodId: 'herb-tonic', qty: 2 }, // 2 * 63.99 = 127.98g
        { goodId: 'iron-dagger', qty: 1, discountCents: 25 }, // 114.25 - 0.25 = 114.00g
        { goodId: 'copper-reliquary', qty: 1 }, // 175.50g
      ],
      { customerId: 'test-buyer' }
    );

    assert.equal(receipt.unitsSold, 4);
    assert.equal(receipt.revenueCents, 41748); // 417.48g
    assert.equal(receipt.cogsCents, 24630); // 90.20 + 69.70 + 86.40 = 246.30g
    assert.equal(receipt.profitCents, 17118); // 171.18g

    // 4. Verify gold and full accounting summary to the exact cent
    assert.equal(state.goldCents, 55638); // 138.90 + 417.48 = 556.38g
    assert.equal(fromCents(state.goldCents), 556.38);
    assert.equal(formatGold(state.goldCents), '556.38g');

    assert.deepEqual(
      {
        herbTonic: state.stock['herb-tonic'],
        ironDagger: state.stock['iron-dagger'],
        copperReliquary: state.stock['copper-reliquary'],
      },
      { herbTonic: 1, ironDagger: 1, copperReliquary: 0 }
    );

    const summary = getAccountingSummary(state, catalog);
    assert.equal(summary.reconciled, true);
    assert.equal(summary.goldCents, 55638);
    assert.equal(summary.ledgerBalanceCents, 55638);
    assert.equal(summary.wholesaleSpendCents, 36110);
    assert.equal(summary.grossRevenueCents, 41748);
    assert.equal(summary.totalCogsCents, 24630);
    assert.equal(summary.grossProfitCents, 17118);
    assert.equal(summary.netCashFlowCents, 5638);
    assert.equal(summary.inventoryBaseCents, 14000);
    assert.equal(summary.inventoryCostCents, 11480);
    assert.equal(summary.pawnValueCents, 7000);
    assert.equal(summary.unitsBought, 6);
    assert.equal(summary.unitsSold, 4);
    assert.equal(summary.customersServed, 1);
  });

  it('tracks weighted-average cost basis accurately across mixed wholesale lots and dungeon loot', () => {
    const state = createShopState({ catalog, startingGoldCents: 30000 });

    // Buy 1x Herb Tonic @ 45.10g (4510 cents)
    buyStock(state, catalog, 'herb-tonic', 1);
    // Add 1x Herb Tonic from dungeon loot @ 0.00g cost basis
    addLootStock(state, catalog, [{ goodId: 'herb-tonic', qty: 1 }], { source: 'delve-t1' });

    setPrice(state, catalog, 'herb-tonic', 7500); // 75.00g

    // Sell both one by one: total COGS must equal exactly 4510 cents, total profit 10490 cents.
    const r1 = serveBasket(state, catalog, [{ goodId: 'herb-tonic', qty: 1 }]);
    const r2 = serveBasket(state, catalog, [{ goodId: 'herb-tonic', qty: 1 }]);

    assert.equal(r1.cogsCents + r2.cogsCents, 4510);
    assert.equal(r1.profitCents + r2.profitCents, 10490);
    assert.equal(state.goldCents, 30000 - 4510 + 15000); // 40490 cents = 404.90g

    const summary = getAccountingSummary(state, catalog);
    assert.equal(summary.reconciled, true);
    assert.equal(summary.inventoryCostCents, 0);
  });
});

describe('demand curves and customer behavior', () => {
  it('decreases acceptance monotonically as price increases and rejects gouging', () => {
    const tonic = getGood(catalog, 'herb-tonic');
    const prices = [4400, 5500, 6050, 6600, 7700, 8800, 11000];
    const probs = prices.map((p) => evaluateDemand(tonic, p).acceptProbability);

    for (let i = 1; i < probs.length; i++) {
      assert.ok(
        probs[i] <= probs[i - 1],
        `Expected probability at ${prices[i]} (${probs[i]}) <= at ${prices[i - 1]} (${probs[i - 1]})`
      );
    }
    assert.equal(evaluateDemand(tonic, 11000).acceptProbability, 0);
    assert.equal(evaluateDemand(tonic, 11000).verdict, 'gouge');
  });

  it('applies category market trends, gluts, and Sera R2 bonus accurately', () => {
    const tonic = getGood(catalog, 'herb-tonic'); // apothecary, 5500
    const dagger = getGood(catalog, 'iron-dagger'); // smithy, 8500

    const tonicSurge = { day: 2, category: 'apothecary', mult: 1.25 };
    assert.equal(computeMarketValueCents(tonic, { trend: tonicSurge }), 6875);
    assert.equal(computeMarketValueCents(dagger, { trend: tonicSurge }), 8500);

    const glut = { day: 7, category: 'none', mult: 0.85 };
    assert.equal(computeMarketValueCents(tonic, { trend: glut }), 4675);
    assert.equal(computeMarketValueCents(dagger, { trend: glut }), 7225);

    // Sera R2 adds +10% market valuation and +0.10 acceptance patience on marked-up prices
    assert.equal(computeMarketValueCents(tonic, { seraRank: 2 }), 6050);
    const baseAtBold = evaluateDemand(tonic, 7700).acceptProbability;
    const seraAtBold = evaluateDemand(tonic, 7700, { seraRank: 2 }).acceptProbability;
    assert.ok(seraAtBold > baseAtBold);
  });

  it('supports favorite category bonuses and deterministic purchase rolls', () => {
    const reliquary = getGood(catalog, 'copper-reliquary'); // curios, 12000
    const scholar = { id: 'scholar', favoriteCategory: 'curios', favoritePriceBonus: 1.15 };

    const plainDemand = evaluateDemand(reliquary, 15000);
    const scholarDemand = evaluateDemand(reliquary, 15000, { customer: scholar });
    assert.ok(scholarDemand.acceptProbability > plainDemand.acceptProbability);

    const accepted = decideCustomerPurchase(reliquary, 15000, 1, scholar, { roll: 0.1 });
    assert.equal(accepted.buys, true);
    assert.equal(accepted.reason, 'accepted');

    const rejected = decideCustomerPurchase(reliquary, 15000, 1, scholar, { roll: 0.99 });
    assert.equal(rejected.buys, false);
    assert.equal(rejected.reason, 'walked_away');
    assert.ok(rejected.counterOfferCents > 0);
  });

  it('runs a full counter shift with mixed accepts, walk-aways, budget caps, and duplicate lines', () => {
    const state = createShopState({
      catalog,
      startingGoldCents: 20000,
      startingStock: { 'herb-tonic': 3, 'iron-dagger': 1, 'copper-reliquary': 1 },
      day: 2,
      trend: { day: 2, category: 'apothecary', mult: 1.25 }, // Herb Tonic market = 68.75g
    });

    setPriceStance(state, catalog, 'herb-tonic', 'standard'); // 6875 * 1.2 = 8250 cents (82.50g)
    setPrice(state, catalog, 'iron-dagger', 17000); // Overpriced gouge (2.0x)
    setPriceFromMultiplier(state, catalog, 'copper-reliquary', 1.05); // 12000 * 1.05 = 12600 cents

    const shift = runCounterShift(state, catalog, [
      {
        id: 'c1',
        name: 'Mina',
        budgetCents: 20000,
        items: [
          { goodId: 'herb-tonic', qty: 2, roll: 0.1 }, // Wants 2 @ 82.50 = 165.00g (fits budget)
          { goodId: 'herb-tonic', qty: 2, roll: 0.1 }, // Only 1 stock left & 35.00g budget left -> insufficient_budget
        ],
      },
      {
        id: 'c2',
        name: 'Pickier Knight',
        items: [{ goodId: 'iron-dagger', qty: 1, roll: 0.0 }], // Gouge -> always walks away
      },
      {
        id: 'c3',
        name: 'Collector',
        maxPayMultiplier: 1.1,
        items: [{ goodId: 'copper-reliquary', qty: 1 }], // 126.00 <= 120 * 1.10 (132.00) -> buys
      },
    ]);

    assert.equal(shift.shiftNumber, 1);
    assert.equal(shift.served, 2);
    assert.equal(shift.walkedAway, 1);
    assert.equal(shift.unitsSold, 3);
    assert.equal(shift.revenueCents, 16500 + 12600); // 29100 cents = 291.00g
    assert.equal(state.goldCents, 20000 + 29100); // 49100 cents = 491.00g
    assert.equal(state.stock['herb-tonic'], 1);
    assert.equal(state.stock['iron-dagger'], 1);
    assert.equal(state.stock['copper-reliquary'], 0);
    assert.equal(shift.results[0].decisions[1].reason, 'insufficient_budget');

    // JSON round-trip preserves shared state cleanly for Ivo's day loop
    const reloaded = JSON.parse(JSON.stringify(state));
    const summary = getAccountingSummary(reloaded, catalog);
    assert.equal(summary.reconciled, true);
    assert.equal(summary.goldCents, 49100);
  });

  it('prevents overselling duplicate good lines in serveCustomer even with unlimited budget', () => {
    const state = createShopState({
      catalog,
      startingGoldCents: 0,
      startingStock: { 'herb-tonic': 3 },
    });
    setPrice(state, catalog, 'herb-tonic', 5500);

    const res = serveCustomer(state, catalog, {
      id: 'c-dup',
      name: 'Hoarder',
      items: [
        { goodId: 'herb-tonic', qty: 2, roll: 0.0 },
        { goodId: 'herb-tonic', qty: 2, roll: 0.0 },
      ],
    });

    assert.equal(res.purchased, true);
    assert.equal(res.unitsSold, 3);
    assert.equal(res.revenueCents, 16500);
    assert.equal(state.stock['herb-tonic'], 0);
    assert.equal(res.decisions[1].soldQty, 1);
    assert.equal(res.decisions[1].reason, 'accepted_partial');
  });
});

describe('atomicity and error handling', () => {
  it('never mutates state when buying without enough gold or selling out of stock', () => {
    const state = createShopState({ catalog, startingGoldCents: 1000 });

    assert.throws(
      () => buyStock(state, catalog, 'warded-blade', 1),
      (err) => err instanceof ShopError && err.code === 'INSUFFICIENT_GOLD'
    );
    assert.equal(state.goldCents, 1000);
    assert.equal(state.stock['warded-blade'], 0);
    assert.equal(state.ledger.length, 0);

    addLootStock(state, catalog, [{ goodId: 'herb-tonic', qty: 1 }]);
    const ledgerBefore = state.ledger.length;
    assert.throws(
      () =>
        serveBasket(state, catalog, [
          { goodId: 'herb-tonic', qty: 1 },
          { goodId: 'herb-tonic', qty: 1 },
        ]),
      (err) => err instanceof ShopError && err.code === 'OUT_OF_STOCK'
    );
    assert.equal(state.stock['herb-tonic'], 1);
    assert.equal(state.goldCents, 1000);
    assert.equal(state.ledger.length, ledgerBefore);
  });

  it('does not double-scale maxPriceRatio for power or logistic curves with tolerance bonuses', () => {
    const baseDemand = {
      curve: 'power',
      fairRatio: 1.0,
      fairAccept: 0.95,
      elasticity: 1.5,
      maxPriceRatio: 1.6,
      minAccept: 0.0,
      maxAccept: 1.0,
    };
    const powerGood = {
      id: 'power-relic',
      category: 'curios',
      baseCents: 10000,
      demand: baseDemand,
    };
    const customer = { priceTolerance: 1.25 };
    // At rawPriceRatio === effectiveMaxPriceRatio (1.6 * 1.25 = 2.0), adjustedPriceRatio === 1.6,
    // so power curve acceptance must hit exactly 0 (not remain positive due to double-scaling).
    const atCeiling = evaluateDemand(powerGood, 20000, { customer });
    assert.equal(atCeiling.effectiveMaxPriceRatio, 2.0);
    assert.equal(atCeiling.acceptProbability, 0);

    // Same invariance check for logistic curve: scaling price by tolerance keeps acceptance equal.
    const logisticGood = {
      ...powerGood,
      demand: { ...baseDemand, curve: 'logistic' },
    };
    const baseAtFair = evaluateDemand(logisticGood, 12000);
    const scaledAtEquivalent = evaluateDemand(logisticGood, 15000, { customer });
    assert.equal(scaledAtEquivalent.acceptProbability, baseAtFair.acceptProbability);
  });

  it('rejects unknown goods, invalid prices, and excessive discounts atomically across multi-line baskets', () => {
    const state = createShopState({
      catalog,
      startingGoldCents: 10000,
      startingStock: { 'herb-tonic': 1, 'iron-dagger': 1 },
    });

    assert.throws(() => setPrice(state, catalog, 'missing-item', 500), /Unknown good/);
    assert.throws(() => setPrice(state, catalog, 'herb-tonic', 0), TypeError);
    assert.throws(() => setPrice(state, catalog, 'herb-tonic', 12.5), TypeError);

    // Multi-line regression test: invalid discount on line 2 must NOT mutate line 1.
    assert.throws(
      () =>
        serveBasket(state, catalog, [
          { goodId: 'herb-tonic', qty: 1, unitPriceCents: 5500 },
          { goodId: 'iron-dagger', qty: 1, unitPriceCents: 8500, discountCents: 9000 },
        ]),
      (err) => err instanceof ShopError && err.code === 'INVALID_DISCOUNT'
    );
    assert.equal(state.goldCents, 10000);
    assert.equal(state.stock['herb-tonic'], 1);
    assert.equal(state.stock['iron-dagger'], 1);
    assert.equal(state.ledger.length, 0);
    assert.equal(state.metrics.unitsSold, 0);
    assert.equal(state.metrics.grossRevenueCents, 0);
    assert.equal(state.metrics.grossProfitCents, 0);
    assert.equal(state.metrics.customersServed, 0);
  });
});
