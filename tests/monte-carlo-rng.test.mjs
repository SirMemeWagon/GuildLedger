import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { executeDelve } from '../src/dungeon/delve.mjs';
import { loadGoodsCatalog } from '../src/shop/index.mjs';
import { computeGrossTargetCents, createSimulationState } from '../src/sim/index.mjs';
import {
  SAMPLE_PLAYER_CYCLE_1_PLAN,
  runMonteCarlo,
  runSpecCounterShiftRng,
  simulateCycle1Run,
  simulateTwoCycleRun,
} from '../src/sim/monte-carlo.mjs';
import { createSeededRng, percentile } from '../src/sim/rng.mjs';

const catalog = loadGoodsCatalog();

describe('seeded PRNG and live COUNTER/DELVE RNG hooks', () => {
  it('produces reproducible floats in [0, 1) and computes percentiles', () => {
    const a = createSeededRng(12345);
    const b = createSeededRng(12345);
    for (let i = 0; i < 20; i++) {
      const va = a();
      const vb = b();
      assert.equal(va, vb);
      assert.ok(va >= 0 && va < 1);
    }
    assert.equal(percentile([10, 20, 30, 40, 50], 0.5), 30);
    assert.equal(percentile([10, 20], 0.25), 12.5);
  });

  it('rolls delve hazards fairly across safe loot with peaceful pushRoom3 extra risk and rare roll', () => {
    const sFixed = createSimulationState({ catalog, day: 4, startingGoldCents: 20000 });
    const forced = executeDelve(sFixed, catalog, 2, { hazard: true, consumeSlot: false });
    assert.equal(forced.hazard, true);
    assert.equal(forced.hazardRolled, false);

    let hazards = 0;
    let rares = 0;
    const dropped = new Set();
    const rng = createSeededRng(777);
    for (let i = 0; i < 400; i++) {
      const s = createSimulationState({ catalog, day: 4, startingGoldCents: 20000 });
      const res = executeDelve(s, catalog, 2, { pushRoom3: true, rng, consumeSlot: false });
      assert.equal(res.hazardRolled, true);
      assert.equal(res.hazardChance, 0.4);
      if (res.hazard) {
        hazards += 1;
        dropped.add(res.droppedGoodId);
      }
      if (res.rareLootObtained) {
        rares += 1;
        assert.ok(res.lootGoodIds.includes('moonstone-seal'));
      }
    }
    const rate = hazards / 400;
    assert.ok(rate >= 0.32 && rate <= 0.48, `Expected peaceful push T2 hazard rate near 0.40, got ${rate}`);
    assert.ok(rares > 0 && rares < 400, `Expected non-guaranteed rare roll under peaceful push, got ${rares}/400`);
    assert.ok(dropped.size >= 2, `Expected randomized safe-item hazard drops, got ${[...dropped]}`);
  });

  it('keeps rejected item on shelf when a customer balks during COUNTER shift', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: 0,
      startingStock: { 'herb-tonic': 1 },
    });

    const shift = runSpecCounterShiftRng(state, catalog, {
      stance: 'standard',
      rng: () => 0.99,
      consumeSlot: false,
    });
    assert.equal(shift.customers, 3);
    assert.equal(shift.sales, 0);
    assert.equal(shift.balks, 3);
    assert.equal(state.shop.stock['herb-tonic'], 1);
    assert.equal(state.shop.goldCents, 0);
  });
});

describe('1,000-seed Monte Carlo check and Cycle 2 carryover', () => {
  it('reproduces seeded runs bit-for-bit, reconciles 100%, and clears all C1 & C2 gates', () => {
    const a = simulateCycle1Run(42, { catalog });
    const b = simulateCycle1Run(42, { catalog });
    assert.equal(a.audit.liquidGoldCents, b.audit.liquidGoldCents);
    assert.equal(a.audit.grade, b.audit.grade);
    assert.equal(a.rngCalls, b.rngCalls);
    assert.equal(a.reconciled, true);

    const mc = runMonteCarlo({ seeds: 1000, startSeed: 1, catalog });
    assert.equal(mc.seeds, 1000);
    assert.equal(mc.allReconciled, true);
    assert.equal(computeGrossTargetCents(1), 400000);
    assert.equal(computeGrossTargetCents(2), 760000);

    // Post-tuning gates updated for unified peaceful-push risk/roll (avoid + pushRoom3: 0.40 hazard, 0.50 rare roll).
    assert.ok(mc.cycle1.cleanRate >= 0.45, `Expected C1 clean >= 0.45, got ${mc.cycle1.cleanRate}`);
    assert.ok(
      mc.cycle1.survivalRate >= 0.60,
      `Expected C1 survival >= 0.60, got ${mc.cycle1.survivalRate}`
    );
    assert.ok(mc.cycle2.count >= 600);
    assert.ok(mc.cycle2.cleanRate >= 0.40, `Expected C2 clean >= 0.40, got ${mc.cycle2.cleanRate}`);
    assert.ok(mc.cycle2.survivalRate >= 0.60);
    assert.ok(mc.cycle2.emergencyScavenges < 150);
  });

  it('proves 3-push Cycle 1 strategy scales higher than canonical 1-push', () => {
    const baseMc = runMonteCarlo({ seeds: 1000, startSeed: 1, catalog });
    const planPush3 = SAMPLE_PLAYER_CYCLE_1_PLAN.map((d, i) =>
      i === 8 || i === 11
        ? d.map((a) => (a.type === 'DELVE' ? { ...a, pushRoom3: true } : a))
        : d
    );
    const mc = runMonteCarlo({ seeds: 1000, startSeed: 1, catalog, plan1: planPush3 });
    assert.ok(mc.allReconciled);
    assert.ok(mc.cycle1.cleanRate >= baseMc.cycle1.cleanRate, `Expected 3-push clean (${mc.cycle1.cleanRate}) >= 1-push (${baseMc.cycle1.cleanRate})`);
    assert.ok(mc.cycle1.survivalRate >= baseMc.cycle1.survivalRate, `Expected 3-push survival (${mc.cycle1.survivalRate}) >= 1-push (${baseMc.cycle1.survivalRate})`);
  });

  it('carries over real gold, stock, bond ranks, and probation flags into Cycle 2', () => {
    let found = null;
    for (let seed = 1; seed <= 50; seed++) {
      const r = simulateTwoCycleRun(seed, { catalog });
      if (r.cycle2) {
        found = r;
        break;
      }
    }
    assert.ok(found, 'Expected at least one seed in 1..50 to enter Cycle 2');
    assert.equal(found.reconciled, true);
    assert.equal(found.carryover.goldCents, found.cycle1.audit.goldRemainingCents);
    assert.equal(found.carryover.ranks.total, found.cycle1.audit.ranks.total);
    assert.equal(found.cycle2.audit.baseGrossTargetCents, 760000);
  });
});
