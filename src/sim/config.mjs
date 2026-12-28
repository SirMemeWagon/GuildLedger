// Locked simulation constants and presets for Guild Ledger.
// Source of truth: docs/day-loop-and-audit-calendar.md (Locked Spec v1.0)

export const SIM_CONFIG = Object.freeze({
  cycleDays: 14,
  slotsPerDay: 2,
  finalDayActions: 1, // Day 14 Dusk is reserved for the Guild Audit
  startingGoldCents: 30000, // 300.00g
  startingStock: Object.freeze({
    'herb-tonic': 2,
    'iron-dagger': 2,
    'copper-reliquary': 1,
  }),
  grossTargetBaseCents: 400000, // 4,000.00g
  escalationFactor: 1.90, // Tuned from 1.65 to counter O2+S3 Cycle 2 snowball (C2 = 7,600g)
  targetRoundStepCents: 5000, // Round gross target to nearest 50g
  bondReliefPerRankCents: 8000, // 80.00g per total Confidant rank
  bondReliefCapFrac: 0.15, // Hard cap: 15% of GrossTarget
  pawnRate: 0.50,
  honoraryMult: 1.25,
  graceFloorFrac: 0.85,
  graceInterestMult: 1.20,
  probationPawnSurchargeMult: 1.05, // Softened from 1.10 so Probation stays recoverable
  probationPawnStipendCents: 11000, // 110.00g working-capital seed (1x discounted T2 fee)
  wholesaleRatio: 0.82,
  bramR1WholesaleRatio: 0.72,
  tier2UnlockDay: 4,
  trustThresholds: Object.freeze([0, 2, 5, 9]), // Cumulative trust for R0, R1, R2, R3
  slotNames: Object.freeze(['Daylight', 'Dusk']),
  auditSlotName: 'Dusk',
});

// Preset for single-action-per-day pacing (14 total actions per 14-day cycle).
export const SINGLE_ACTION_PRESET = Object.freeze({
  actionsPerDay: 1,
  finalDayActions: 1,
  slotNames: Object.freeze(['Daylight']),
  auditSlotName: 'Dusk',
});

// Preset matching Locked Spec v1.0 (27 total player slots per 14-day cycle).
export const LOCKED_SPEC_PRESET = Object.freeze({
  actionsPerDay: 2,
  finalDayActions: 1,
  slotNames: Object.freeze(['Daylight', 'Dusk']),
  auditSlotName: 'Dusk',
});

export const PHASES = Object.freeze({
  DAWN: 'DAWN',
  ACTION: 'ACTION',
  NIGHT: 'NIGHT',
  AUDIT: 'AUDIT',
  CYCLE_COMPLETE: 'CYCLE_COMPLETE',
  GAME_OVER: 'GAME_OVER',
});

export const ACTION_TYPES = Object.freeze({
  COUNTER: 'COUNTER',
  DELVE: 'DELVE',
  BOND: 'BOND',
  REST: 'REST',
});

export const AUDIT_GRADES = Object.freeze({
  HONORARY_PASS: 'HONORARY PASS',
  CLEAN_PASS: 'CLEAN PASS',
  PROBATION_PAWN: 'PROBATION (PAWN)',
  PROBATION_GRACE: 'PROBATION (GRACE)',
  FAIL: 'FAIL',
});

export const NPCS = Object.freeze(['orin', 'sera', 'bram']);

// Canonical 14-day Cycle 1 Market Trend calendar from Locked Spec v1.0.
export const CYCLE_1_TRENDS = Object.freeze([
  Object.freeze({ day: 1, category: 'none', mult: 1.0, label: 'Calm Opening' }),
  Object.freeze({ day: 2, category: 'apothecary', mult: 1.25, label: 'Tonic Surge (+25% Apothecary)' }),
  Object.freeze({ day: 3, category: 'smithy', mult: 1.25, label: 'Patrol Requisition (+25% Smithy)' }),
  Object.freeze({ day: 4, category: 'none', mult: 1.0, label: 'Quiet Market (Tier 2 Vault Opens)' }),
  Object.freeze({ day: 5, category: 'curios', mult: 1.30, label: 'Noble Auction (+30% Curios)' }),
  Object.freeze({ day: 6, category: 'apothecary', mult: 1.25, label: 'Fever Scare (+25% Apothecary)' }),
  Object.freeze({ day: 7, category: 'none', mult: 0.85, label: 'Supply Glut (-15% All)' }),
  Object.freeze({ day: 8, category: 'smithy', mult: 1.25, label: 'Border Muster (+25% Smithy)' }),
  Object.freeze({ day: 9, category: 'curios', mult: 1.30, label: 'Scholar Visit (+30% Curios)' }),
  Object.freeze({ day: 10, category: 'apothecary', mult: 1.25, label: 'Guild Run (+25% Apothecary)' }),
  Object.freeze({ day: 11, category: 'none', mult: 1.0, label: 'Audit Warning: 3 Days Left' }),
  Object.freeze({ day: 12, category: 'smithy', mult: 1.30, label: 'Caravan Guard (+30% Smithy)' }),
  Object.freeze({ day: 13, category: 'curios', mult: 1.35, label: 'Eve Festival (+35% Curios)' }),
  Object.freeze({ day: 14, category: 'all', mult: 1.15, label: 'Audit Rush (+15% All; Dusk = Audit)' }),
]);

// Look up the trend entry for a given day (wraps cleanly across multi-cycle calendars).
export function getTrendForDay(day, trendCalendar = CYCLE_1_TRENDS) {
  if (!Array.isArray(trendCalendar) || trendCalendar.length === 0) {
    return { day, category: 'none', mult: 1.0, label: 'Calm Market' };
  }
  const index = (day - 1) % trendCalendar.length;
  const entry = trendCalendar[index];
  return { ...entry, day };
}

// Compute UI deadline warning banner for a given day in the cycle.
export function getDeadlineWarning(day, cycleDays = SIM_CONFIG.cycleDays) {
  const daysLeft = cycleDays - day;
  if (daysLeft <= 0) {
    return {
      level: 'seal',
      daysLeft: 0,
      message: 'Audit Tonight at Dusk.',
    };
  }
  if (daysLeft === 1) {
    return {
      level: 'crimson',
      daysLeft: 1,
      message: 'Final full day before Audit.',
    };
  }
  if (daysLeft === 3) {
    return {
      level: 'amber',
      daysLeft: 3,
      message: 'Audit in 3 days.',
    };
  }
  return null;
}
