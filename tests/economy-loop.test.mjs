import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { addTrust, loadCast, syncBondEffects } from '../src/bonds/index.mjs';
import {
  advanceEconomyDay,
  buildVisitorCustomers,
  computeNpcContributions,
  getEconomySnapshot,
  getMoodTier,
  getTownCondition,
  initEconomyState,
  loadEconomyConfig,
  validateEconomyConfig,
} from '../src/economy/index.mjs';
import {
  getAccountingSummary,
  loadGoodsCatalog,
  runCounterShift,
  serveBasket,
} from '../src/shop/index.mjs';
import { LOCKED_SPEC_PRESET, createSimulationState } from '../src/sim/index.mjs';
import { createSeededRng } from '../src/sim/rng.mjs';
import { loadTown } from '../src/town/index.mjs';

const catalog = loadGoodsCatalog();
const cast = loadCast();
const town = loadTown(undefined, { cast });
const ecoConfig = loadEconomyConfig();

describe('economy config and mutual NPC contribution graph', () => {
  it('loads data/economy.json covering all 25 town NPCs with mutual links', () => {
    assert.equal(ecoConfig.conditions.length, 5);
    assert.equal(ecoConfig.visitorArchetypes.length, 3);
    assert.equal(ecoConfig.contributions.length, town.npcs.length);

    for (const npc of town.npcs) {
      const contrib = ecoConfig.contributionsByNpc.get(npc.id);
      assert.ok(contrib, `Town NPC "${npc.id}" must have an economic contribution entry`);
      assert.ok(contrib.linkedNpcIds.length >= 2, `${npc.id} should link to >= 2 other NPCs`);
      for (const target of contrib.linkedNpcIds) {
        assert.ok(town.npcsById.has(target), `Unknown linkedNpcId "${target}" on ${npc.id}`);
      }
    }

    assert.throws(() => validateEconomyConfig({}), /non-empty conditions/);
  });

  it('scales Confidant contributions and visitor draw with bond rank', () => {
    const state = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });
    syncBondEffects(state, cast);
    const before = computeNpcContributions(state, ecoConfig, { town });

    addTrust(state, cast, 'doran', 5); // R2
    addTrust(state, cast, 'orin', 5); // R2
    addTrust(state, cast, 'sera', 5); // R2
    const after = computeNpcContributions(state, ecoConfig, { town });

    assert.ok(after.totalCirculationCents > before.totalCirculationCents);
    assert.ok(after.totalProsperityDelta > before.totalProsperityDelta);
    assert.ok(
      after.drawByArchetype['caravan-merchant'] > before.drawByArchetype['caravan-merchant']
    );
    assert.ok(
      after.drawByArchetype['guild-mercenary'] > before.drawByArchetype['guild-mercenary']
    );
  });
});

describe('living economy correlation: prosperity, moods, visitors, and cash flow', () => {
  it('correlates strong trade + bonds with thriving condition, upbeat moods, more visitors, and higher influx', () => {
    const boomingState = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingStock: { 'herb-tonic': 3, 'iron-dagger': 3, 'copper-reliquary': 3 },
      startingGoldCents: 30000,
    });
    syncBondEffects(boomingState, cast);
    initEconomyState(boomingState, ecoConfig);

    // Raise bonds and generate brisk multi-category sales.
    addTrust(boomingState, cast, 'orin', 5);
    addTrust(boomingState, cast, 'sera', 5);
    addTrust(boomingState, cast, 'doran', 5);
    addTrust(boomingState, cast, 'bram', 5);
    serveBasket(boomingState.shop, catalog, [
      { goodId: 'herb-tonic', qty: 2 },
      { goodId: 'iron-dagger', qty: 2 },
      { goodId: 'copper-reliquary', qty: 1 },
    ]);

    const day1 = advanceEconomyDay(boomingState, ecoConfig, {
      town,
      catalog,
      rng: createSeededRng(101),
    });
    const day2 = advanceEconomyDay(boomingState, ecoConfig, {
      town,
      catalog,
      rng: createSeededRng(102),
    });

    assert.ok(day2.prosperity > ecoConfig.startingProsperity);
    assert.ok(['thriving', 'booming'].includes(day2.condition));
    assert.ok(day2.demandMult > 1.0);
    assert.ok(day2.visitorInfluxCents > 0);
    assert.ok(day2.treasuryCents > ecoConfig.startingTreasuryCents);

    const snap = getEconomySnapshot(boomingState, ecoConfig, { town });
    assert.ok(['optimistic', 'jubilant'].includes(snap.avgMood));
    assert.ok(snap.topContributor);
    assert.equal(boomingState.shop.economyDemandMult, day2.demandMult);
    assert.equal(day1.visitorCount >= 3, true);
  });

  it('drops prosperity, worsens moods, and shrinks demand during glut + stagnant sales', () => {
    const slumpState = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingStock: {},
    });
    slumpState.calendar.trend = { day: 7, category: 'none', mult: 0.85, label: 'Supply Glut' };
    slumpState.shop.metrics.customersWalkedAway = 4;
    initEconomyState(slumpState, ecoConfig);

    for (let i = 0; i < 4; i++) {
      advanceEconomyDay(slumpState, ecoConfig, {
        town,
        catalog,
        rng: createSeededRng(200 + i),
      });
    }

    const snap = getEconomySnapshot(slumpState, ecoConfig, { town });
    assert.ok(snap.prosperity < ecoConfig.startingProsperity);
    assert.ok(['tight', 'struggling'].includes(snap.condition));
    assert.ok(snap.demandMult < 1.0);
    assert.ok(['wary', 'anxious'].includes(snap.avgMood));
    assert.equal(getTownCondition(10, ecoConfig).id, 'struggling');
    assert.equal(getMoodTier(90, ecoConfig).id, 'jubilant');
  });

  it('converts attracted passing merchants and mercenaries into real counter sales with reconciled ledger', () => {
    const state = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingStock: { 'herb-tonic': 2, 'iron-dagger': 2, 'copper-reliquary': 2 },
      startingGoldCents: 25000,
    });
    syncBondEffects(state, cast);
    advanceEconomyDay(state, ecoConfig, {
      town,
      catalog,
      rng: createSeededRng(303),
    });

    const customers = buildVisitorCustomers(state, catalog, {
      maxCustomers: 3,
      rng: () => 0.05,
    });
    assert.ok(customers.length >= 1);

    const goldBefore = state.shop.goldCents;
    const shift = runCounterShift(state.shop, catalog, customers);
    assert.ok(shift.revenueCents > 0);
    assert.equal(state.shop.goldCents, goldBefore + shift.revenueCents);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);

    // JSON round-trip preserves living economy state cleanly.
    const reloaded = JSON.parse(JSON.stringify(state));
    assert.equal(reloaded.economy.prosperity, state.economy.prosperity);
    assert.equal(reloaded.economy.activeVisitors.length, state.economy.activeVisitors.length);
    assert.equal(reloaded.economy.treasuryCents, state.economy.treasuryCents);
  });
});

it('keeps daily base circulation at 58g and trade links reciprocal', () => {
  assert.equal(ecoConfig.contributions.reduce((sum, c) => sum + c.baseCirculationCents, 0), 5800);
  for (const c of ecoConfig.contributions) {
    for (const other of c.linkedNpcIds) {
      assert.ok(ecoConfig.contributionsByNpc.get(other).linkedNpcIds.includes(c.npcId),
        `Missing trade link from ${other} to ${c.npcId}`);
    }
  }
});
