// Scripted 14-day verification runner for the Guild Ledger day/phase state machine.
// Run: node scripts/verify-day-loop.mjs
//
// Exercises BOTH pacing modes supported by src/sim:
//   1. Single-action-per-day mode (actionsPerDay: 1 -> 14 actions, Audit on Day 14)
//   2. Locked Spec v1.0 mode (actionsPerDay: 2, finalDayActions: 1 -> 27 slots, Audit on Day 14 Dusk)

import assert from 'node:assert/strict';
import { getAccountingSummary, loadGoodsCatalog, toCents } from '../src/shop/index.mjs';
import {
  ACTION_TYPES,
  AUDIT_GRADES,
  CalendarError,
  LOCKED_SPEC_PRESET,
  PHASES,
  SINGLE_ACTION_PRESET,
  advanceToNextDay,
  beginDay,
  computeGrossTargetCents,
  consumeAction,
  createSimulationState,
  getCalendarSnapshot,
  resolveAudit,
  startNextCycle,
} from '../src/sim/index.mjs';

const catalog = loadGoodsCatalog();
const results = [];

function check(label, fn) {
  try {
    fn();
    results.push({ label, ok: true });
    console.log(`PASS - ${label}`);
  } catch (err) {
    results.push({ label, ok: false, err });
    console.error(`FAIL - ${label}\n       ${err.message}`);
  }
}

console.log('=== GUILD LEDGER — DAY LOOP & AUDIT STATE MACHINE VERIFICATION ===\n');

// ---------------------------------------------------------------------------
// 1. 14-Day Single-Action-Per-Day Scripted Run (actionsPerDay: 1)
// ---------------------------------------------------------------------------
console.log('--- Run 1: Single-Action-Per-Day (1 action/day, Audit on Day 14) ---');
const singleState = createSimulationState({
  catalog,
  ...SINGLE_ACTION_PRESET,
  startingGoldCents: toCents('3600.00'),
  trust: { orin: 5, sera: 5, bram: 2 }, // O2 / S2 / B1 = 5 ranks -> 400g relief -> 3600g due
  autoBeginAction: false,
});

const singleDaysSeen = [];
for (let expectedDay = 1; expectedDay <= 14; expectedDay++) {
  assert.equal(singleState.calendar.phase, PHASES.DAWN, `Expected DAWN on day ${expectedDay}`);
  assert.equal(singleState.calendar.day, expectedDay);
  assert.equal(singleState.calendar.daysLeft, 14 - expectedDay);
  assert.equal(singleState.calendar.actionsGrantedToday, 1);
  assert.equal(singleState.calendar.actionsRemaining, 1);
  assert.equal(singleState.calendar.auditTriggered, false, `Audit fired too early on day ${expectedDay}`);

  beginDay(singleState);
  assert.equal(singleState.calendar.phase, PHASES.ACTION);

  const action = expectedDay % 3 === 1
    ? { type: ACTION_TYPES.DELVE, tier: 1 }
    : expectedDay % 3 === 2
      ? { type: ACTION_TYPES.COUNTER }
      : { type: ACTION_TYPES.BOND, npc: 'orin' };

  const step = consumeAction(singleState, action, { autoAdvance: false });
  singleDaysSeen.push(expectedDay);

  assert.equal(step.dayClosed, true);
  assert.equal(step.actionsRemaining, 0);

  // Confirm a second action on the same day is strictly rejected.
  assert.throws(
    () => consumeAction(singleState, { type: ACTION_TYPES.REST }),
    (err) => err instanceof CalendarError && err.code === 'INVALID_PHASE'
  );

  if (expectedDay < 14) {
    assert.equal(singleState.calendar.phase, PHASES.NIGHT);
    assert.equal(singleState.calendar.auditTriggered, false);
    advanceToNextDay(singleState, { autoBeginAction: false });
  } else {
    assert.equal(singleState.calendar.phase, PHASES.AUDIT);
    assert.equal(singleState.calendar.day, 14);
    assert.equal(singleState.calendar.slot, 'Dusk');
    assert.equal(singleState.calendar.auditTriggered, true);
  }
}

const singleAudit = resolveAudit(singleState, catalog);
console.log(
  `Single-action summary: Days=${singleDaysSeen.length} | Actions=${singleState.calendar.actionsTakenCycle} | AuditDay=${singleAudit.day} ${singleAudit.slot} | Due=${singleAudit.dueCents / 100}g | Paid=${singleAudit.goldPaidCents / 100}g | Remaining=${singleAudit.goldRemainingCents / 100}g | Grade=${singleAudit.grade}\n`
);

check('Single-action run advances exactly Days 1..14 with 14 total actions', () => {
  assert.equal(singleDaysSeen.length, 14);
  assert.equal(singleState.calendar.actionsTakenCycle, 14);
  assert.equal(singleState.calendar.totalDaysElapsed, 14);
});
check('Single-action run triggers Audit on Day 14 Dusk with exact CLEAN PASS state', () => {
  assert.equal(singleAudit.day, 14);
  assert.equal(singleAudit.slot, 'Dusk');
  assert.equal(singleAudit.dueCents, 360000);
  assert.equal(singleAudit.bondReliefCents, 40000);
  assert.equal(singleAudit.goldPaidCents, 360000);
  assert.equal(singleAudit.goldRemainingCents, 0);
  assert.equal(singleAudit.grade, AUDIT_GRADES.CLEAN_PASS);
  assert.equal(singleState.calendar.phase, PHASES.CYCLE_COMPLETE);
  assert.equal(singleState.calendar.auditResolved, true);
  assert.equal(getAccountingSummary(singleState.shop, catalog).reconciled, true);
});
check('Single-action run blocks further actions after Audit resolution', () => {
  assert.throws(
    () => consumeAction(singleState, { type: ACTION_TYPES.COUNTER }),
    (err) => err instanceof CalendarError && err.code === 'INVALID_PHASE'
  );
});

// ---------------------------------------------------------------------------
// 2. 14-Day Locked Spec v1.0 Scripted Run (2 slots Days 1..13, 1 slot Day 14)
// ---------------------------------------------------------------------------
console.log('\n--- Run 2: Locked Spec v1.0 (2 slots D1-D13, 1 slot D14, Audit on D14 Dusk) ---');
const lockedState = createSimulationState({
  catalog,
  ...LOCKED_SPEC_PRESET,
  startingGoldCents: toCents('4500.00'),
  trust: { orin: 5, sera: 5, bram: 2 }, // Due = 3600g, Honorary = 4500g
});

const warnings = {};
while (!lockedState.calendar.auditTriggered) {
  const snap = getCalendarSnapshot(lockedState);
  if (snap.warning) warnings[snap.day] = snap.warning.level;

  if (snap.slot === 'Daylight') {
    consumeAction(lockedState, { type: ACTION_TYPES.DELVE, tier: snap.tier2Unlocked ? 2 : 1 });
  } else {
    consumeAction(lockedState, { type: ACTION_TYPES.COUNTER });
  }
}

const lockedAudit = resolveAudit(lockedState, catalog);
console.log(
  `Locked Spec summary: Days=${lockedState.calendar.totalDaysElapsed} | Actions=${lockedState.calendar.actionsTakenCycle} | AuditDay=${lockedAudit.day} ${lockedAudit.slot} | Due=${lockedAudit.dueCents / 100}g | Remaining=${lockedAudit.goldRemainingCents / 100}g | Prestige=${lockedState.prestige} | Grade=${lockedAudit.grade}\n`
);

check('Locked Spec run grants exactly 27 player slots across 14 days', () => {
  assert.equal(lockedState.calendar.totalDaysElapsed, 14);
  assert.equal(lockedState.calendar.actionsTakenCycle, 27);
  assert.equal(lockedState.calendar.history.length, 27);
  assert.equal(lockedState.calendar.history.at(-1).day, 14);
  assert.equal(lockedState.calendar.history.at(-1).slot, 'Daylight');
});
check('Locked Spec emits D11 amber, D13 crimson, and D14 seal warnings', () => {
  assert.equal(warnings[11], 'amber');
  assert.equal(warnings[13], 'crimson');
  assert.equal(warnings[14], 'seal');
});
check('Locked Spec triggers Honorary Pass at Day 14 Dusk and reconciles ledger', () => {
  assert.equal(lockedAudit.day, 14);
  assert.equal(lockedAudit.slot, 'Dusk');
  assert.equal(lockedAudit.grade, AUDIT_GRADES.HONORARY_PASS);
  assert.equal(lockedAudit.goldRemainingCents, 90000);
  assert.equal(lockedState.prestige, 1);
  assert.equal(getAccountingSummary(lockedState.shop, catalog).reconciled, true);
});
check('Starting Cycle 2 resets day to 1 and escalates gross target to 7,600g', () => {
  startNextCycle(lockedState);
  assert.equal(lockedState.calendar.cycle, 2);
  assert.equal(lockedState.calendar.day, 1);
  assert.equal(lockedState.calendar.daysLeft, 13);
  assert.equal(lockedState.calendar.auditTriggered, false);
  assert.equal(lockedState.calendar.actionsRemaining, 2);
  assert.equal(lockedState.shop.goldCents, 90000);
  assert.equal(computeGrossTargetCents(2), 760000);
});
check('Full simulation state survives JSON round-trip cleanly', () => {
  const reloaded = JSON.parse(JSON.stringify(lockedState));
  assert.equal(reloaded.calendar.cycle, 2);
  assert.equal(reloaded.calendar.day, 1);
  assert.equal(reloaded.prestige, 1);
  assert.equal(getAccountingSummary(reloaded.shop, catalog).reconciled, true);
});

const failed = results.filter((r) => !r.ok).length;
console.log(`\n=== RESULT: ${results.length - failed}/${results.length} CHECKS PASSED ===`);
process.exit(failed ? 1 : 0);
