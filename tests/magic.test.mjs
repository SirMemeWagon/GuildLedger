import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { loadGoodsCatalog } from '../src/shop/index.mjs';
import {
  castCharmInShop,
  createShopState,
  resetDailyShopMagic,
  runCounterShift,
} from '../src/shop/counter.mjs';
import {
  ACTION_TYPES,
  LOCKED_SPEC_PRESET,
  consumeAction,
  createSimulationState,
  getCounterCustomerCount,
} from '../src/sim/index.mjs';
import {
  aggregateCharmModifiers,
  castShopCharm,
  computeDriftRisk,
  getCharm,
  listShopCharms,
  loadMagicConfig,
  validateMagicConfig,
} from '../src/magic/index.mjs';

const DATA_MAGIC_PATH = fileURLToPath(new URL('../data/magic.json', import.meta.url));
const GODOT_MAGIC_PATH = fileURLToPath(new URL('../godot/data/magic.json', import.meta.url));

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('mundane shop magic catalog and Godot parity', () => {
  const config = loadMagicConfig();

  it('keeps data/magic.json and godot/data/magic.json in exact SHA-256 parity', () => {
    assert.equal(sha256(DATA_MAGIC_PATH), sha256(GODOT_MAGIC_PATH));
  });

  it('defines 6 mundane shop charms with valid quirk cross-references', () => {
    assert.equal(listShopCharms(config).length, 6);
    assert.equal(config.rules.visualAccentHex, '#5be0c2');
    for (const charm of config.charms) {
      assert.ok(charm.baseDriftRisk <= 0.25, `Charm "${charm.id}" should stay low-risk mundane`);
      for (const qId of charm.quirkIds) {
        assert.ok(config.quirksById.has(qId));
      }
    }
  });

  it('rejects broken quirk references and invalid drift ceilings', () => {
    const raw = JSON.parse(readFileSync(DATA_MAGIC_PATH, 'utf8'));
    assert.throws(
      () =>
        validateMagicConfig({
          ...raw,
          charms: [{ ...raw.charms[0], quirkIds: ['no-such-quirk'] }],
        }),
      /unknown quirk/
    );
    assert.throws(
      () =>
        validateMagicConfig({
          ...raw,
          rules: { ...raw.rules, maxDriftRisk: 1.5 },
        }),
      /maxDriftRisk/
    );
    assert.throws(() => getCharm(config, 'meteor-storm'), /Unknown charm id/);
  });
});

describe('drift risk, deterministic casting, and modifier aggregation', () => {
  const config = loadMagicConfig();

  it('scales drift risk up with repeat casts and tide pressure and down with Enchanting stability', () => {
    const lantern = getCharm(config, 'blue-wick-lantern');
    const base = computeDriftRisk(config, lantern);
    const fatigued = computeDriftRisk(config, lantern, { castsToday: 3, tidePressure: 0.1 });
    const stabilized = computeDriftRisk(config, lantern, { enchantedTrack: true });

    assert.equal(base, 0.18);
    assert.ok(fatigued > base);
    assert.equal(stabilized, 0.14);
  });

  it('produces steady casts and deterministic quirks including Vault Flare omens', () => {
    const steady = castShopCharm(config, 'warm-cup-cozy', { rng: () => 0.9 });
    assert.equal(steady.outcome, 'steady');
    assert.equal(steady.modifiers.acceptBonus, 0.03);
    assert.equal(steady.omenTriggered, false);

    // Roll < 0.18 triggers quirk; second roll 0 selects quirk index 0 (overbright-wick).
    let calls = 0;
    const sequence = [0.01, 0.0];
    const omen = castShopCharm(config, 'blue-wick-lantern', { rng: () => sequence[calls++] });
    assert.equal(omen.outcome, 'quirk');
    assert.equal(omen.quirk.id, 'overbright-wick');
    assert.equal(omen.omenTriggered, true);
    assert.equal(omen.modifiers.acceptBonus, 0);

    const agg = aggregateCharmModifiers([steady, omen]);
    assert.equal(agg.acceptBonus, 0.03);
    assert.equal(agg.quirksCount, 1);
    assert.equal(agg.omenTriggered, true);
  });

  it('uses a varying default RNG so capped drift risk produces quirks in live play', () => {
    let quirkCount = 0;
    for (let i = 0; i < 200; i += 1) {
      const res = castShopCharm(config, 'blue-wick-lantern', { castsToday: 12 });
      if (res.outcome === 'quirk') quirkCount += 1;
    }
    assert.ok(quirkCount > 100 && quirkCount < 200, `Expected ~170 quirks at 0.85 cap, got ${quirkCount}`);
  });

  it('wires steady and quirk charm casts into real shop outcomes and resets casts on new day', () => {
    const catalog = loadGoodsCatalog();
    const customer = {
      id: 'buyer-1',
      name: 'Ada',
      budgetCents: 50000,
      items: [{ goodId: 'herb-tonic', qty: 1, unitPriceCents: 6600, roll: 0.74 }],
    };

    // Baseline without magic: acceptProbability for 1.2x price (~0.75). Test exact steady boost vs quirk dip.
    const steadyShop = createShopState({ catalog, startingStock: { 'herb-tonic': 2 } });
    const steadyCast = castCharmInShop(steadyShop, 'warm-cup-cozy', {
      magicConfig: config,
      rng: () => 0.9,
    });
    assert.equal(steadyCast.outcome, 'steady');
    assert.equal(steadyShop.magic.castsToday, 1);
    assert.equal(steadyShop.magic.activeModifiers.acceptBonus, 0.03);

    const steadyShift = runCounterShift(steadyShop, catalog, [customer]);
    assert.equal(steadyShift.served, 1);
    assert.equal(steadyShift.magicQuirks.length, 0);
    assert.equal(steadyShift.results[0].decisions[0].buys, true);
    const steadyProb = steadyShift.results[0].decisions[0].acceptProbability;

    // Quirk cast with Chattering Scales (-0.03 valuationBonus) lowers marketValueCents & surfaces quirk.
    const quirkShop = createShopState({ catalog, startingStock: { 'herb-tonic': 2 } });
    let idx = 0;
    const seq = [0.01, 0.0]; // drift trigger, quirk index 0 ('chattering-scales')
    const quirkCast = castCharmInShop(quirkShop, 'scale-whisper', {
      magicConfig: config,
      rng: () => seq[idx++],
    });
    assert.equal(quirkCast.outcome, 'quirk');
    assert.equal(quirkCast.quirk.id, 'chattering-scales');
    assert.equal(quirkShop.magic.quirksToday.length, 1);

    const quirkShift = runCounterShift(quirkShop, catalog, [customer]);
    assert.equal(quirkShift.magicQuirks.length, 1);
    assert.equal(quirkShift.magicQuirks[0].quirkId, 'chattering-scales');
    const quirkProb = quirkShift.results[0].decisions[0].acceptProbability;
    assert.ok(quirkProb < steadyProb, `Expected quirk probability (${quirkProb}) < steady (${steadyProb})`);

    // Direct reset clears daily magic state.
    resetDailyShopMagic(quirkShop);
    assert.equal(quirkShop.magic.castsToday, 0);
    assert.equal(quirkShop.magic.quirksToday.length, 0);

    // Calendar day transition automatically resets daily magic state.
    const sim = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });
    castCharmInShop(sim.shop, 'warm-cup-cozy', { magicConfig: config, rng: () => 0.9 });
    assert.equal(sim.shop.magic.castsToday, 1);
    consumeAction(sim, { type: ACTION_TYPES.REST }); // Daylight -> Dusk (same day)
    assert.equal(sim.shop.magic.castsToday, 1);
    consumeAction(sim, { type: ACTION_TYPES.REST }); // Dusk -> Day 2 Dawn (resets!)
    assert.equal(sim.calendar.day, 2);
    assert.equal(sim.shop.magic.castsToday, 0);
    assert.equal(sim.shop.magic.activeCharms.length, 0);
  });

  it('applies wax-bloom-seal visitorDelta in getCounterCustomerCount and resets after Dawn', () => {
    const catalog = loadGoodsCatalog();
    const sim = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });

    assert.equal(getCounterCustomerCount(sim), 3);

    const cast = castCharmInShop(sim.shop, 'wax-bloom-seal', {
      magicConfig: config,
      rng: () => 0.9,
    });
    assert.equal(cast.outcome, 'steady');
    assert.equal(sim.shop.magic.activeModifiers.visitorDelta, 1);
    assert.equal(getCounterCustomerCount(sim), 4);

    consumeAction(sim, { type: ACTION_TYPES.REST }); // Daylight -> Dusk (same day)
    assert.equal(getCounterCustomerCount(sim), 4);

    consumeAction(sim, { type: ACTION_TYPES.REST }); // Dusk -> Day 2 Dawn (resets!)
    assert.equal(sim.calendar.day, 2);
    assert.equal(sim.shop.magic.activeModifiers.visitorDelta, 0);
    assert.equal(getCounterCustomerCount(sim), 3);
  });

  it('records magic-adjusted SALE.marketValueCents matching customer decisions while reconciling cash', () => {
    const catalog = loadGoodsCatalog();
    const buyer = {
      id: 'buyer-scale',
      name: 'Ben',
      budgetCents: 50000,
      items: [{ goodId: 'herb-tonic', qty: 1, unitPriceCents: 6000, roll: 0.05 }],
    };

    // Steady scale-whisper: +0.02 valuationBonus -> 5500 * 1.02 = 5610c
    const steadyShop = createShopState({ catalog, startingStock: { 'herb-tonic': 1 } });
    const startGoldSteady = steadyShop.goldCents;
    castCharmInShop(steadyShop, 'scale-whisper', { magicConfig: config, rng: () => 0.9 });
    const steadyShift = runCounterShift(steadyShop, catalog, [buyer]);
    const steadyDecision = steadyShift.results[0].decisions[0];
    const steadySale = steadyShop.ledger.find((e) => e.type === 'SALE');
    assert.equal(steadyDecision.marketValueCents, 5610);
    assert.equal(steadySale.marketValueCents, 5610);
    assert.equal(steadySale.totalCents, 6000);
    assert.equal(steadyShop.goldCents, startGoldSteady + 6000);

    // Quirk scale-whisper (chattering-scales): +0.02 - 0.03 = -0.01 valuationBonus -> 5500 * 0.99 = 5445c
    const quirkShop = createShopState({ catalog, startingStock: { 'herb-tonic': 1 } });
    const startGoldQuirk = quirkShop.goldCents;
    let i = 0;
    const seq = [0.01, 0.0];
    castCharmInShop(quirkShop, 'scale-whisper', { magicConfig: config, rng: () => seq[i++] });
    const quirkShift = runCounterShift(quirkShop, catalog, [buyer]);
    const quirkDecision = quirkShift.results[0].decisions[0];
    const quirkSale = quirkShop.ledger.find((e) => e.type === 'SALE');
    assert.equal(quirkDecision.marketValueCents, 5445);
    assert.equal(quirkSale.marketValueCents, 5445);
    assert.equal(quirkSale.totalCents, 6000);
    assert.equal(quirkShop.goldCents, startGoldQuirk + 6000);
  });
});
