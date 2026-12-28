import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getGood, loadGoodsCatalog } from '../src/shop/index.mjs';
import { SIM_CONFIG } from '../src/sim/config.mjs';

const catalog = loadGoodsCatalog();
const castPath = fileURLToPath(new URL('../data/cast.json', import.meta.url));
const auditPath = fileURLToPath(new URL('../data/audit-cycle-1.json', import.meta.url));

const cast = JSON.parse(readFileSync(castPath, 'utf8'));
const auditSpec = JSON.parse(readFileSync(auditPath, 'utf8'));

describe('town cast roster and bond scenes', () => {
  it('defines exactly five characters with 2 adventurers, 2 merchants, and 1 noble', () => {
    assert.equal(cast.characters.length, 5);
    const counts = cast.characters.reduce((acc, c) => {
      acc[c.archetype] = (acc[c.archetype] ?? 0) + 1;
      return acc;
    }, {});
    assert.deepEqual(counts, { adventurer: 2, merchant: 2, noble: 1 });
  });

  it('gives every character a name, want, distinct economic hook, bond payoff, and playable scene', () => {
    const seenIds = new Set();
    const seenHooks = new Set();

    for (const c of cast.characters) {
      assert.ok(c.id && !seenIds.has(c.id), `duplicate or missing character id: ${c.id}`);
      seenIds.add(c.id);

      assert.ok(typeof c.name === 'string' && c.name.trim().length > 0);
      assert.ok(typeof c.want === 'string' && c.want.trim().length >= 15);
      assert.ok(c.economicHook && typeof c.economicHook.id === 'string');
      assert.ok(
        !seenHooks.has(c.economicHook.id),
        `economic hook must be distinct, duplicate: ${c.economicHook.id}`
      );
      seenHooks.add(c.economicHook.id);

      assert.ok(c.bondPayoff && typeof c.bondPayoff.name === 'string');
      assert.ok(typeof c.bondPayoff.description === 'string' && c.bondPayoff.description.length > 0);
      assert.ok(Array.isArray(c.scenes) && c.scenes.length >= 1, `${c.id} needs >= 1 scene`);

      for (const scene of c.scenes) {
        assert.ok(scene.id && scene.title && scene.openingPrompt);
        assert.ok(Array.isArray(scene.choices) && scene.choices.length >= 2);
        for (const choice of scene.choices) {
          assert.ok(choice.id && choice.label && choice.effects);
          assert.ok(Number.isSafeInteger(choice.effects.goldDeltaCents));
          if (choice.effects.fallbackGoldDeltaCents !== undefined) {
            assert.ok(Number.isSafeInteger(choice.effects.fallbackGoldDeltaCents));
          }
          for (const item of choice.effects.stockAdd || []) {
            getGood(catalog, item.goodId);
            assert.ok(item.qty > 0);
          }
          for (const item of choice.effects.stockRemove || []) {
            getGood(catalog, item.goodId);
            assert.ok(item.qty > 0);
          }
          if (choice.effects.oddLotOffer) {
            getGood(catalog, choice.effects.oddLotOffer.goodId);
            assert.ok(Number.isSafeInteger(choice.effects.oddLotOffer.priceCents));
            assert.ok(choice.effects.oddLotOffer.priceCents > 0);
          }
        }
      }

      for (const goodId of c.favoriteGiftGoods || []) {
        getGood(catalog, goodId);
      }
      if (c.microBoon?.goodId) getGood(catalog, c.microBoon.goodId);
      if (c.microBoon?.featuredGoodId) getGood(catalog, c.microBoon.featuredGoodId);
    }

    // Ensure the three locked VS Confidants stay aligned with SIM_CONFIG
    const coreIds = cast.characters
      .filter((c) => c.simStatus === 'locked-vs-core')
      .map((c) => c.id)
      .sort();
    assert.deepEqual(coreIds, ['bram', 'orin', 'sera']);
  });
});

describe('first Audit stock requirement', () => {
  it('matches Locked Spec v1.0 financial constants and sums the recommended bundle accurately', () => {
    assert.equal(auditSpec.cycle, 1);
    assert.equal(auditSpec.auditDay, SIM_CONFIG.cycleDays);
    assert.equal(auditSpec.auditSlot, SIM_CONFIG.auditSlotName);

    assert.equal(auditSpec.financialTarget.grossTargetBaseCents, SIM_CONFIG.grossTargetBaseCents);
    assert.equal(auditSpec.financialTarget.bondReliefPerRankCents, SIM_CONFIG.bondReliefPerRankCents);
    assert.equal(auditSpec.financialTarget.bondReliefCapFrac, SIM_CONFIG.bondReliefCapFrac);
    assert.equal(auditSpec.financialTarget.pawnRate, SIM_CONFIG.pawnRate);
    assert.equal(auditSpec.financialTarget.honoraryMult, SIM_CONFIG.honoraryMult);
    assert.equal(auditSpec.financialTarget.graceFloorFrac, SIM_CONFIG.graceFloorFrac);

    const req = auditSpec.stockRequirement;
    assert.deepEqual(
      [...req.requiredCategories].sort(),
      catalog.categories.map((c) => c.id).sort()
    );

    const bundleCategories = new Set();
    let totalBaseCents = 0;
    let totalQty = 0;

    for (const line of req.recommendedBundle) {
      const good = getGood(catalog, line.goodId);
      assert.equal(good.category, line.category);
      assert.equal(good.baseCents, line.baseCents);
      bundleCategories.add(good.category);
      totalBaseCents += good.baseCents * line.qty;
      totalQty += line.qty;
    }

    assert.equal(bundleCategories.size, 3);
    assert.equal(totalQty, req.minTotalUnits);
    assert.equal(totalBaseCents, req.minBaseValueCents);
    assert.equal(totalBaseCents, 26000); // 55.00g + 85.00g + 120.00g = 260.00g
    assert.equal(req.outcomes.unbalancedLedgerWarning.forcesImmediateForeclosure, false);
    assert.equal(req.outcomes.fullDisplayBonus.rebateCents, 10000);
  });
});
