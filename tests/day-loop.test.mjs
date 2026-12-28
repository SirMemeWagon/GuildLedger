import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { buyStock, getAccountingSummary, loadGoodsCatalog, toCents } from '../src/shop/index.mjs';
import {
  ACTION_TYPES,
  AUDIT_GRADES,
  CalendarError,
  LOCKED_SPEC_PRESET,
  PHASES,
  SINGLE_ACTION_PRESET,
  advanceToNextDay,
  beginDay,
  canTakeAction,
  computeAudit,
  computeGrossTargetCents,
  consumeAction,
  createSimulationState,
  endDay,
  getBondRank,
  getCalendarSnapshot,
  getCounterCustomerCount,
  resolveAudit,
  startNextCycle,
} from '../src/sim/index.mjs';

const catalog = loadGoodsCatalog();

describe('day counter and action budget (single-action-per-day mode)', () => {
  it('grants exactly 1 action per day, advances days 1..14, and triggers Audit on Day 14', () => {
    const state = createSimulationState({
      catalog,
      ...SINGLE_ACTION_PRESET,
      startingGoldCents: toCents('4000.00'),
      autoBeginAction: false,
    });

    for (let day = 1; day <= 14; day++) {
      assert.equal(state.calendar.phase, PHASES.DAWN);
      assert.equal(state.calendar.day, day);
      assert.equal(state.calendar.daysLeft, 14 - day);
      assert.equal(state.calendar.actionsRemaining, 1);
      assert.equal(state.calendar.auditTriggered, false);

      beginDay(state);
      assert.equal(state.calendar.phase, PHASES.ACTION);

      // Cannot advance to next day while still in ACTION without allowSkipRemaining.
      assert.throws(
        () => advanceToNextDay(state),
        (err) => err instanceof CalendarError && err.code === 'INVALID_PHASE'
      );

      const res = consumeAction(state, { type: ACTION_TYPES.REST }, { autoAdvance: false });
      assert.equal(res.dayClosed, true);
      assert.equal(res.actionsRemaining, 0);

      // Action budget is spent; attempting a second action fails.
      assert.equal(canTakeAction(state, { type: ACTION_TYPES.COUNTER }).allowed, false);
      assert.throws(
        () => consumeAction(state, { type: ACTION_TYPES.COUNTER }),
        (err) => err instanceof CalendarError && err.code === 'INVALID_PHASE'
      );

      if (day < 14) {
        assert.equal(state.calendar.phase, PHASES.NIGHT);
        advanceToNextDay(state, { autoBeginAction: false });
      } else {
        assert.equal(state.calendar.phase, PHASES.AUDIT);
        assert.equal(state.calendar.auditTriggered, true);
        assert.equal(state.calendar.day, 14);
        assert.equal(state.calendar.slot, 'Dusk');
      }
    }

    assert.equal(state.calendar.actionsTakenCycle, 14);
    assert.equal(state.calendar.totalDaysElapsed, 14);

    const audit = resolveAudit(state, catalog);
    assert.equal(audit.day, 14);
    assert.equal(audit.dueCents, 400000);
    assert.equal(audit.grade, AUDIT_GRADES.CLEAN_PASS);
    assert.equal(audit.goldRemainingCents, 0);
    assert.equal(state.calendar.phase, PHASES.CYCLE_COMPLETE);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });
});

describe('day counter and phase loop (Locked Spec v1.0: 2 slots/day, 27 slots/cycle)', () => {
  it('advances Daylight -> Dusk -> next Dawn and triggers Audit at Day 14 Dusk after 27 actions', () => {
    const state = createSimulationState({
      catalog,
      ...LOCKED_SPEC_PRESET,
      startingGoldCents: toCents('3680.00'),
      trust: { orin: 5, sera: 5, bram: 2 },
    });

    const day11Warnings = [];
    while (!state.calendar.auditTriggered) {
      const snap = getCalendarSnapshot(state);
      if (snap.warning) day11Warnings.push(`${snap.day}:${snap.warning.level}`);
      consumeAction(state, { type: ACTION_TYPES.COUNTER });
    }

    assert.equal(state.calendar.day, 14);
    assert.equal(state.calendar.slot, 'Dusk');
    assert.equal(state.calendar.phase, PHASES.AUDIT);
    assert.equal(state.calendar.actionsTakenCycle, 27);
    assert.equal(state.calendar.totalDaysElapsed, 14);
    assert.ok(day11Warnings.includes('11:amber'));
    assert.ok(day11Warnings.includes('13:crimson'));
    assert.ok(day11Warnings.includes('14:seal'));

    const audit = resolveAudit(state, catalog);
    assert.equal(audit.grade, AUDIT_GRADES.CLEAN_PASS);
    assert.equal(audit.dueCents, 360000);
    assert.equal(audit.goldRemainingCents, 8000);
  });

  it('enforces daily limits for DELVE, BOND, Tier 2 unlock, and COUNTER lull', () => {
    const state = createSimulationState({ catalog });

    // Tier 2 locked on Day 1 without Orin R1.
    assert.throws(
      () => consumeAction(state, { type: ACTION_TYPES.DELVE, tier: 2 }),
      (err) => err instanceof CalendarError && err.code === 'TIER_LOCKED'
    );

    // DELVE allowed once per day, blocked on second slot.
    consumeAction(state, { type: ACTION_TYPES.DELVE, tier: 1 });
    assert.equal(state.calendar.slot, 'Dusk');
    assert.equal(state.calendar.delvedToday, true);
    assert.throws(
      () => consumeAction(state, { type: ACTION_TYPES.DELVE, tier: 1 }),
      (err) => err instanceof CalendarError && err.code === 'DAILY_DELVE_LIMIT'
    );

    // End Day 1 with BOND Orin -> resets daily flags on Day 2.
    consumeAction(state, { type: ACTION_TYPES.BOND, npc: 'orin' });
    assert.equal(state.calendar.day, 2);
    assert.equal(state.calendar.delvedToday, false);
    assert.deepEqual(state.calendar.visitedToday, []);

    // Cannot visit same Confidant twice in one day.
    consumeAction(state, { type: ACTION_TYPES.BOND, npc: 'orin' });
    assert.throws(
      () => consumeAction(state, { type: ACTION_TYPES.BOND, npc: 'orin' }),
      (err) => err instanceof CalendarError && err.code === 'DAILY_BOND_LIMIT'
    );
    // Visiting a different Confidant on Dusk IS allowed.
    consumeAction(state, { type: ACTION_TYPES.BOND, npc: 'sera' });
    assert.equal(state.calendar.day, 3);

    // COUNTER lull reduces 2nd shift base customers from 3 -> 2.
    assert.equal(getCounterCustomerCount(state), 3);
    consumeAction(state, { type: ACTION_TYPES.COUNTER });
    assert.equal(getCounterCustomerCount(state), 2);
    consumeAction(state, { type: ACTION_TYPES.COUNTER });
    assert.equal(state.calendar.day, 4);

    // Day 4 unlocks Tier 2 automatically at Dawn.
    assert.equal(state.calendar.tier2Unlocked, true);
  });

  it('allows free wholesale restocks during Dawn without consuming an action', () => {
    const state = createSimulationState({
      catalog,
      startingGoldCents: toCents('300.00'),
      autoBeginAction: false,
    });
    assert.equal(state.calendar.phase, PHASES.DAWN);
    assert.equal(state.calendar.actionsRemaining, 2);
    assert.equal(state.shop.day, 1);

    buyStock(state.shop, catalog, 'herb-tonic', 2);
    assert.equal(state.calendar.actionsRemaining, 2);
    assert.equal(state.shop.goldCents, 30000 - 9020);

    beginDay(state);
    assert.equal(state.calendar.actionsRemaining, 2);
  });

  it('mirrors day, slot, trend, countersToday, and bond ranks into shop state', () => {
    const state = createSimulationState({
      catalog,
      trust: { orin: 2, sera: 5, bram: 9 },
    });
    assert.deepEqual(state.shop.bonds, { orin: 1, sera: 2, bram: 3 });
    assert.equal(state.calendar.tier2Unlocked, true); // Orin R1 unlocks T2 on Day 1
    assert.equal(state.shop.day, 1);
    assert.equal(state.shop.slot, 'Daylight');
    assert.equal(state.shop.trend.day, 1);

    endDay(state);
    assert.equal(state.shop.day, 2);
    assert.equal(state.shop.trend.category, 'apothecary');
    assert.equal(state.shop.trend.mult, 1.25);
    assert.equal(state.shop.countersToday, 0);
  });
});

describe('Guild Audit formulas, grades, and multi-cycle transitions', () => {
  it('matches escalation table for Cycles 1–4 (1.90x tuned) and relief cap', () => {
    assert.equal(computeGrossTargetCents(1), 400000);
    assert.equal(computeGrossTargetCents(2), 760000);
    assert.equal(computeGrossTargetCents(3), 1445000);
    assert.equal(computeGrossTargetCents(4), 2745000);

    assert.equal(computeAudit({ cycle: 1, totalBondRanks: 20 }).bondReliefCents, 60000);
    assert.equal(computeAudit({ cycle: 4, totalBondRanks: 100 }).bondReliefCents, 411700);
    assert.equal(getBondRank(0), 0);
    assert.equal(getBondRank(2), 1);
    assert.equal(getBondRank(5), 2);
    assert.equal(getBondRank(9), 3);
  });

  it('evaluates exact boundary thresholds for all five Audit grades', () => {
    assert.equal(computeAudit({ cycle: 1, liquidGoldCents: 450000, totalBondRanks: 5 }).grade, AUDIT_GRADES.HONORARY_PASS);
    assert.equal(computeAudit({ cycle: 1, liquidGoldCents: 449999, totalBondRanks: 5 }).grade, AUDIT_GRADES.CLEAN_PASS);
    assert.equal(computeAudit({ cycle: 1, liquidGoldCents: 360000, totalBondRanks: 5 }).grade, AUDIT_GRADES.CLEAN_PASS);
    assert.equal(computeAudit({ cycle: 1, liquidGoldCents: 359999, totalBondRanks: 5 }).grade, AUDIT_GRADES.FAIL);
    assert.equal(
      computeAudit({ cycle: 1, liquidGoldCents: 340000, stock: [{ baseCents: 40000 }], totalBondRanks: 5 }).grade,
      AUDIT_GRADES.PROBATION_PAWN
    );
    assert.equal(
      computeAudit({ cycle: 1, liquidGoldCents: 306000, totalBondRanks: 5, hasBramGrace: true }).grade,
      AUDIT_GRADES.PROBATION_GRACE
    );
    assert.equal(
      computeAudit({ cycle: 1, liquidGoldCents: 305999, totalBondRanks: 5, hasBramGrace: true }).grade,
      AUDIT_GRADES.FAIL
    );
    // Final Notice forbids consecutive shortfalls.
    assert.equal(
      computeAudit({
        cycle: 1,
        liquidGoldCents: 340000,
        stock: [{ baseCents: 40000 }],
        totalBondRanks: 5,
        finalNotice: true,
      }).grade,
      AUDIT_GRADES.FAIL
    );
  });

  it('resolves PROBATION (PAWN) with reconciled ledger, +5% surcharge, 110g stipend, and Final Notice', () => {
    const state = createSimulationState({
      catalog,
      ...SINGLE_ACTION_PRESET,
      startingGoldCents: toCents('3900.00'),
      startingStock: { 'herb-tonic': 4, 'iron-dagger': 2 }, // Pawn = 4*27.50 + 2*42.50 = 195g
    });
    for (let i = 0; i < 14; i++) {
      consumeAction(state, { type: ACTION_TYPES.REST });
    }
    assert.equal(state.calendar.phase, PHASES.AUDIT);

    const audit = resolveAudit(state, catalog);
    assert.equal(audit.grade, AUDIT_GRADES.PROBATION_PAWN);
    assert.equal(audit.pawnedTotalCents, 11000); // 4x Herb Tonic @ 27.50g covers 100g shortfall
    assert.equal(audit.goldRemainingCents, 12000); // 3900 + 110 - 4000 + 110 stipend = 120g
    assert.equal(state.shop.stock['herb-tonic'], 0);
    assert.equal(state.shop.stock['iron-dagger'], 2);
    assert.equal(state.finalNotice, true);
    assert.equal(state.surchargeMult, 1.05);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);

    // Start Cycle 2 and confirm surcharge + Final Notice carry over.
    startNextCycle(state);
    assert.equal(state.calendar.cycle, 2);
    assert.equal(state.finalNotice, true);
    assert.equal(state.surchargeMult, 1.05);
  });

  it('resolves PROBATION (GRACE) consuming Bram R2 token and rolling 1.20x debt', () => {
    const state = createSimulationState({
      catalog,
      ...SINGLE_ACTION_PRESET,
      startingGoldCents: toCents('3100.00'), // vs 3600g due -> 86.1% (>= 85%)
      startingStock: {},
      trust: { orin: 5, sera: 2, bram: 5 }, // O2 / S1 / B2 = 5 ranks -> 3600g due
    });
    for (let i = 0; i < 14; i++) {
      consumeAction(state, { type: ACTION_TYPES.REST });
    }

    const audit = resolveAudit(state, catalog);
    assert.equal(audit.grade, AUDIT_GRADES.PROBATION_GRACE);
    assert.equal(audit.shortfallCents, 50000);
    assert.equal(state.bramGraceUsed, true);
    assert.equal(state.carriedDebtCents, 60000); // 500g * 1.20 = 600g
    assert.equal(state.finalNotice, true);
    assert.equal(state.shop.goldCents, 0);
    assert.equal(getAccountingSummary(state.shop, catalog).reconciled, true);
  });

  it('transitions to GAME_OVER on FAIL and blocks next cycle', () => {
    const state = createSimulationState({
      catalog,
      ...SINGLE_ACTION_PRESET,
      startingGoldCents: toCents('100.00'),
      startingStock: {},
    });
    for (let i = 0; i < 14; i++) {
      consumeAction(state, { type: ACTION_TYPES.REST });
    }

    const audit = resolveAudit(state, catalog);
    assert.equal(audit.grade, AUDIT_GRADES.FAIL);
    assert.equal(state.calendar.phase, PHASES.GAME_OVER);
    assert.throws(
      () => startNextCycle(state),
      (err) => err instanceof CalendarError && err.code === 'INVALID_PHASE'
    );
  });
});
