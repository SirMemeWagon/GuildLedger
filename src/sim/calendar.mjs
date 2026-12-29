// Day, phase, action-budget, and Audit calendar state machine for Guild Ledger.
// Uses plain JSON-serializable state synchronized with src/shop/counter.mjs.

import {
  applyDailyBusinessTrackUpkeep,
  createShopState,
  resetDailyShopMagic,
  resolveActiveBusinessTrack,
} from '../shop/counter.mjs';
import { assertPositiveInt } from '../shop/money.mjs';
import { getBondRank, resolveAudit } from './audit.mjs';
import {
  ACTION_TYPES,
  CYCLE_1_TRENDS,
  NPCS,
  PHASES,
  SIM_CONFIG,
  getDeadlineWarning,
  getTrendForDay,
} from './config.mjs';

export class CalendarError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'CalendarError';
    this.code = code;
    this.details = details;
  }
}

function buildConfig(overrides = {}) {
  const actionsPerDay = overrides.actionsPerDay ?? overrides.slotsPerDay ?? SIM_CONFIG.slotsPerDay;
  assertPositiveInt(actionsPerDay, 'actionsPerDay');

  const cycleDays = overrides.cycleDays ?? SIM_CONFIG.cycleDays;
  assertPositiveInt(cycleDays, 'cycleDays');

  const finalDayActions =
    overrides.finalDayActions ?? (actionsPerDay === 1 ? 1 : Math.max(1, actionsPerDay - 1));
  assertPositiveInt(finalDayActions, 'finalDayActions');
  if (finalDayActions > actionsPerDay) {
    throw new CalendarError(
      'INVALID_CONFIG',
      `finalDayActions (${finalDayActions}) cannot exceed actionsPerDay (${actionsPerDay})`
    );
  }

  const slotNames = Array.isArray(overrides.slotNames) && overrides.slotNames.length > 0
    ? [...overrides.slotNames]
    : actionsPerDay === 1
      ? ['Daylight']
      : actionsPerDay === 2
        ? ['Daylight', 'Dusk']
        : Array.from({ length: actionsPerDay }, (_, i) => `Slot ${i + 1}`);

  return {
    ...SIM_CONFIG,
    ...overrides,
    cycleDays,
    actionsPerDay,
    slotsPerDay: actionsPerDay,
    finalDayActions,
    slotNames,
    auditSlotName: overrides.auditSlotName ?? SIM_CONFIG.auditSlotName,
    trustThresholds: [...(overrides.trustThresholds ?? SIM_CONFIG.trustThresholds)],
  };
}

function getActionsForDay(day, config) {
  return day === config.cycleDays ? config.finalDayActions : config.actionsPerDay;
}

function getSlotName(actionIndex, config) {
  return config.slotNames[actionIndex] ?? `Slot ${actionIndex + 1}`;
}

function syncShopMirror(state) {
  const { calendar, shop } = state;
  shop.day = calendar.day;
  shop.slot = calendar.slot;
  shop.trend = calendar.trend;
  shop.countersToday = calendar.countersToday;
  shop.bonds = {
    orin: getBondRank(state.trust.orin, calendar.config.trustThresholds),
    sera: getBondRank(state.trust.sera, calendar.config.trustThresholds),
    bram: getBondRank(state.trust.bram, calendar.config.trustThresholds),
  };
}

function applyDawnState(state, { recordEvent = true } = {}) {
  const { calendar } = state;
  const { config, day } = calendar;

  calendar.phase = PHASES.DAWN;
  calendar.daysLeft = Math.max(0, config.cycleDays - day);
  calendar.actionsGrantedToday = getActionsForDay(day, config);
  calendar.actionsRemaining = calendar.actionsGrantedToday;
  calendar.actionsTakenToday = 0;
  calendar.slot = getSlotName(0, config);
  calendar.delvedToday = false;
  calendar.countersToday = 0;
  calendar.visitedToday = [];
  resetDailyShopMagic(state.shop);
  calendar.trend = getTrendForDay(day, calendar.trendCalendar);
  calendar.warning = getDeadlineWarning(day, config.cycleDays);

  const orinRank = getBondRank(state.trust.orin, config.trustThresholds);
  calendar.tier2Unlocked = calendar.cycle > 1 || day >= config.tier2UnlockDay || orinRank >= 1;
  syncShopMirror(state);

  if (recordEvent) {
    calendar.events.push({
      type: 'DAWN',
      cycle: calendar.cycle,
      day,
      daysLeft: calendar.daysLeft,
      actionsGranted: calendar.actionsGrantedToday,
      slot: calendar.slot,
      trend: calendar.trend,
      warning: calendar.warning,
    });
  }
}

/**
 * Create a new Guild Ledger simulation state (calendar + shop + bonds + audit tracking).
 *
 * Defaults to Locked Spec v1.0 (`actionsPerDay: 2`, `finalDayActions: 1`, 27 slots across 14 days).
 * Pass `actionsPerDay: 1` (or `...SINGLE_ACTION_PRESET`) for 1-action-per-day pacing.
 *
 * Set `autoBeginAction: true` (default) to start immediately in phase `ACTION` after running Day 1 Dawn,
 * or `autoBeginAction: false` to pause in `DAWN` until `beginDay(state)` is called.
 */
export function createSimulationState({
  catalog,
  startingGoldCents = SIM_CONFIG.startingGoldCents,
  startingStock = SIM_CONFIG.startingStock,
  startingPrices = {},
  startingStockCostBasis = 'zero',
  trust = { orin: 0, sera: 0, bram: 0 },
  trendCalendar = CYCLE_1_TRENDS,
  cycle = 1,
  day = 1,
  autoBeginAction = true,
  ...configOverrides
} = {}) {
  assertPositiveInt(cycle, 'cycle');
  assertPositiveInt(day, 'day');

  const config = buildConfig(configOverrides);
  if (day > config.cycleDays) {
    throw new CalendarError(
      'INVALID_DAY',
      `Initial day (${day}) cannot exceed cycleDays (${config.cycleDays})`
    );
  }

  const shop = createShopState({
    catalog,
    startingGoldCents,
    startingStock,
    startingPrices,
    startingStockCostBasis,
    day,
    slot: getSlotName(0, config),
    trend: null,
    bonds: {
      orin: getBondRank(trust.orin ?? 0, config.trustThresholds),
      sera: getBondRank(trust.sera ?? 0, config.trustThresholds),
      bram: getBondRank(trust.bram ?? 0, config.trustThresholds),
    },
  });

  const state = {
    calendar: {
      cycle,
      day,
      daysLeft: Math.max(0, config.cycleDays - day),
      phase: PHASES.DAWN,
      slot: getSlotName(0, config),
      actionsGrantedToday: 0,
      actionsRemaining: 0,
      actionsTakenToday: 0,
      actionsTakenCycle: 0,
      totalDaysElapsed: 0,
      delvedToday: false,
      countersToday: 0,
      visitedToday: [],
      tier2Unlocked: false,
      trend: null,
      trendCalendar: trendCalendar.map((t) => ({ ...t })),
      warning: null,
      auditTriggered: false,
      auditResolved: false,
      auditCount: 0,
      history: [],
      events: [],
      config,
    },
    shop,
    trust: {
      orin: trust.orin ?? 0,
      sera: trust.sera ?? 0,
      bram: trust.bram ?? 0,
    },
    prestige: 0,
    finalNotice: false,
    surchargeMult: 1.0,
    carriedDebtCents: 0,
    bramGraceUsed: false,
    lastAudit: null,
    auditHistory: [],
  };

  applyDawnState(state, { recordEvent: true });
  if (autoBeginAction) {
    state.calendar.phase = PHASES.ACTION;
  }
  return state;
}

/**
 * Transition from DAWN into ACTION (after any free wholesale restocks / dawn banners).
 */
export function beginDay(state) {
  const { calendar } = state;
  if (calendar.phase === PHASES.ACTION) return calendar;
  if (calendar.phase !== PHASES.DAWN) {
    throw new CalendarError(
      'INVALID_PHASE',
      `Cannot begin day from phase "${calendar.phase}" (expected DAWN)`
    );
  }
  calendar.phase = PHASES.ACTION;
  syncShopMirror(state);
  return calendar;
}

/**
 * Check whether an action descriptor is legal right now without mutating state.
 * Returns `{ allowed: true }` or `{ allowed: false, code, reason }`.
 */
export function canTakeAction(state, action) {
  const { calendar } = state;
  if (calendar.phase !== PHASES.ACTION) {
    return {
      allowed: false,
      code: 'INVALID_PHASE',
      reason: `Cannot act during phase "${calendar.phase}"`,
    };
  }
  if (calendar.actionsRemaining <= 0) {
    return {
      allowed: false,
      code: 'NO_ACTIONS_LEFT',
      reason: `Day ${calendar.day} has no remaining actions`,
    };
  }

  const type = typeof action === 'string' ? action : action?.type;
  if (!Object.values(ACTION_TYPES).includes(type)) {
    return {
      allowed: false,
      code: 'UNKNOWN_ACTION',
      reason: `Unknown action type "${String(type)}"`,
    };
  }

  if (type === ACTION_TYPES.DELVE) {
    if (calendar.delvedToday) {
      return {
        allowed: false,
        code: 'DAILY_DELVE_LIMIT',
        reason: `Day ${calendar.day}: cannot DELVE more than once per day`,
      };
    }
    const tier = action?.tier ?? 1;
    const orinRank = getBondRank(state.trust.orin, calendar.config.trustThresholds);
    const t2Unlocked = calendar.cycle > 1 || calendar.day >= calendar.config.tier2UnlockDay || orinRank >= 1;
    if (tier === 2 && !t2Unlocked) {
      return {
        allowed: false,
        code: 'TIER_LOCKED',
        reason: `Day ${calendar.day}: Tier 2 dungeon is locked until Day ${calendar.config.tier2UnlockDay} or Orin Rank 1`,
      };
    }
  }

  if (type === ACTION_TYPES.BOND) {
    const npc = action?.npc;
    if (!NPCS.includes(npc)) {
      return {
        allowed: false,
        code: 'UNKNOWN_NPC',
        reason: `Unknown Confidant "${String(npc)}"`,
      };
    }
    if (calendar.visitedToday.includes(npc)) {
      return {
        allowed: false,
        code: 'DAILY_BOND_LIMIT',
        reason: `Day ${calendar.day}: already visited ${npc} today`,
      };
    }
  }

  return { allowed: true };
}

/**
 * Consume one action from today's budget, validate daily limits, record it in history,
 * and advance slot / phase (and trigger Audit when the final day's budget is spent).
 *
 * Options:
 * - `autoAdvance`: when true (default), finishing a non-final day immediately runs Night -> next Dawn -> ACTION.
 *   When false, stops at `NIGHT` until `advanceToNextDay(state)` is called.
 * - `autoResolveAudit`: when true (default false), immediately resolves the Audit once Day 14 enters `AUDIT`.
 * - `catalog`: required only if `autoResolveAudit: true` and stock is stored as a shop map.
 */
export function consumeAction(
  state,
  actionInput,
  { autoAdvance = true, autoResolveAudit = false, catalog = null } = {}
) {
  const action = typeof actionInput === 'string' ? { type: actionInput } : { ...actionInput };
  const check = canTakeAction(state, action);
  if (!check.allowed) {
    throw new CalendarError(check.code, check.reason, {
      day: state.calendar.day,
      phase: state.calendar.phase,
      slot: state.calendar.slot,
      action,
    });
  }

  const { calendar } = state;
  const slotUsed = calendar.slot;
  const dayUsed = calendar.day;

  // Apply daily limit flags.
  if (action.type === ACTION_TYPES.DELVE) {
    calendar.delvedToday = true;
  } else if (action.type === ACTION_TYPES.COUNTER) {
    calendar.countersToday += 1;
  } else if (action.type === ACTION_TYPES.BOND) {
    calendar.visitedToday.push(action.npc);
  }

  // Record action & deduct 1 from today's budget.
  calendar.actionsRemaining -= 1;
  calendar.actionsTakenToday += 1;
  calendar.actionsTakenCycle += 1;

  const entry = {
    cycle: calendar.cycle,
    day: dayUsed,
    slot: slotUsed,
    action: action.type,
    meta: action,
    actionsRemainingAfter: calendar.actionsRemaining,
  };
  calendar.history.push(entry);
  calendar.events.push({ type: 'ACTION_SPENT', ...entry });

  let auditResult = null;
  let dayClosed = false;

  if (calendar.actionsRemaining > 0) {
    calendar.slot = getSlotName(calendar.actionsTakenToday, configOf(state));
    syncShopMirror(state);
  } else {
    dayClosed = true;
    calendar.totalDaysElapsed += 1;

    if (dayUsed >= calendar.config.cycleDays) {
      chargeDailyUpkeepOnce(state, calendar.cycle, dayUsed);
      calendar.phase = PHASES.AUDIT;
      calendar.slot = calendar.config.auditSlotName;
      calendar.auditTriggered = true;
      calendar.events.push({
        type: 'AUDIT_TRIGGERED',
        cycle: calendar.cycle,
        day: calendar.day,
        slot: calendar.slot,
      });
      syncShopMirror(state);

      if (autoResolveAudit) {
        auditResult = resolveAudit(state, catalog);
      }
    } else {
      calendar.phase = PHASES.NIGHT;
      calendar.events.push({
        type: 'NIGHT',
        cycle: calendar.cycle,
        day: calendar.day,
      });
      syncShopMirror(state);

      if (autoAdvance) {
        advanceToNextDay(state, { autoBeginAction: true });
      }
    }
  }

  return {
    entry,
    dayClosed,
    phase: calendar.phase,
    day: calendar.day,
    slot: calendar.slot,
    actionsRemaining: calendar.actionsRemaining,
    auditTriggered: calendar.auditTriggered,
    auditResult,
  };
}

function configOf(state) {
  return state.calendar.config;
}

function chargeDailyUpkeepOnce(state, cycle, day) {
  if (!state.shop || !state.shop.businessTrackId || !Array.isArray(state.shop.ledger)) return;
  if (!state.calendar.upkeepChargedDays) state.calendar.upkeepChargedDays = {};
  const key = `${cycle}:${day}`;
  if (state.calendar.upkeepChargedDays[key]) return;
  state.calendar.upkeepChargedDays[key] = true;
  const upkeep = applyDailyBusinessTrackUpkeep(state.shop);
  if (upkeep.chargedCents > 0) {
    state.calendar.events.push({
      type: 'BUSINESS_TRACK_UPKEEP',
      cycle,
      day,
      trackId: upkeep.trackId,
      chargedCents: upkeep.chargedCents,
      shortfallCents: upkeep.shortfallCents,
    });
  }
}

/**
 * Advance from NIGHT to the next day's DAWN (and optionally into ACTION).
 * Also allows skipping remaining actions if explicitly called with `allowSkipRemaining: true`.
 */
export function advanceToNextDay(
  state,
  { autoBeginAction = true, allowSkipRemaining = false } = {}
) {
  const { calendar } = state;
  if (calendar.phase === PHASES.ACTION && allowSkipRemaining) {
    calendar.actionsRemaining = 0;
    calendar.totalDaysElapsed += 1;
    if (calendar.day >= calendar.config.cycleDays) {
      chargeDailyUpkeepOnce(state, calendar.cycle, calendar.day);
      calendar.phase = PHASES.AUDIT;
      calendar.slot = calendar.config.auditSlotName;
      calendar.auditTriggered = true;
      calendar.events.push({
        type: 'AUDIT_TRIGGERED',
        cycle: calendar.cycle,
        day: calendar.day,
        slot: calendar.slot,
      });
      syncShopMirror(state);
      return calendar;
    }
    calendar.phase = PHASES.NIGHT;
    calendar.events.push({ type: 'NIGHT', cycle: calendar.cycle, day: calendar.day });
  }

  if (calendar.phase !== PHASES.NIGHT) {
    throw new CalendarError(
      'INVALID_PHASE',
      `Cannot advance to next day from phase "${calendar.phase}" (expected NIGHT)`
    );
  }

  chargeDailyUpkeepOnce(state, calendar.cycle, calendar.day);

  calendar.day += 1;
  applyDawnState(state, { recordEvent: true });
  if (autoBeginAction) {
    calendar.phase = PHASES.ACTION;
  }
  return calendar;
}

/**
 * Advance the simulation past the current day by consuming REST for any unused actions
 * and stepping cleanly into the next day (or Audit on Day 14).
 */
export function endDay(state, options = {}) {
  const { calendar } = state;
  if (calendar.phase === PHASES.DAWN) {
    beginDay(state);
  }
  if (calendar.phase === PHASES.NIGHT) {
    advanceToNextDay(state, { autoBeginAction: options.autoBeginAction ?? true });
    return calendar;
  }
  if (calendar.phase !== PHASES.ACTION) {
    throw new CalendarError(
      'INVALID_PHASE',
      `Cannot end day from phase "${calendar.phase}"`
    );
  }
  const targetDay = calendar.day;
  while (
    calendar.day === targetDay &&
    calendar.phase === PHASES.ACTION &&
    calendar.actionsRemaining > 0
  ) {
    consumeAction(state, { type: ACTION_TYPES.REST }, options);
  }
  return calendar;
}

/**
 * Start the next 14-day cycle after a passing or probationary Audit resolution.
 * Preserves gold, stock, bonds, prestige, surcharge, carried debt, and Final Notice flag.
 */
export function startNextCycle(state, { trendCalendar = null, autoBeginAction = true } = {}) {
  const { calendar } = state;
  if (calendar.phase !== PHASES.CYCLE_COMPLETE) {
    throw new CalendarError(
      'INVALID_PHASE',
      `Cannot start next cycle from phase "${calendar.phase}" (expected CYCLE_COMPLETE)`
    );
  }

  calendar.cycle += 1;
  calendar.day = 1;
  calendar.actionsTakenCycle = 0;
  calendar.auditTriggered = false;
  calendar.auditResolved = false;
  if (Array.isArray(trendCalendar) && trendCalendar.length > 0) {
    calendar.trendCalendar = trendCalendar.map((t) => ({ ...t }));
  }

  applyDawnState(state, { recordEvent: true });
  if (autoBeginAction) {
    calendar.phase = PHASES.ACTION;
  }
  return calendar;
}

/**
 * Compute base customers for the upcoming COUNTER shift today (Locked Spec v1.0).
 * 3 on the first shift, 2 on a subsequent shift (foot-traffic lull), +1 with Sera Rank 3.
 */
export function getCounterCustomerCount(state) {
  const seraRank = getBondRank(state.trust.sera, state.calendar.config.trustThresholds);
  const base = state.calendar.countersToday === 0 ? 3 : 2;
  const withSera = base + (seraRank >= 3 ? 1 : 0);
  const activeTrack = state.shop ? resolveActiveBusinessTrack(state.shop) : null;
  const visitorBonus = activeTrack ? (activeTrack.modifiers.visitorBonus ?? 0) : 0;
  const magicVisitorDelta = state.shop?.magic?.activeModifiers?.visitorDelta ?? 0;
  return Math.max(1, withSera + visitorBonus + magicVisitorDelta);
}

/**
 * Return a concise snapshot of calendar state suitable for UI HUDs and assertions.
 */
export function getCalendarSnapshot(state) {
  const { calendar, shop } = state;
  return {
    cycle: calendar.cycle,
    day: calendar.day,
    cycleDays: calendar.config.cycleDays,
    daysLeft: calendar.daysLeft,
    phase: calendar.phase,
    slot: calendar.slot,
    actionsPerDay: calendar.config.actionsPerDay,
    actionsGrantedToday: calendar.actionsGrantedToday,
    actionsRemaining: calendar.actionsRemaining,
    actionsTakenToday: calendar.actionsTakenToday,
    actionsTakenCycle: calendar.actionsTakenCycle,
    totalDaysElapsed: calendar.totalDaysElapsed,
    delvedToday: calendar.delvedToday,
    countersToday: calendar.countersToday,
    visitedToday: [...calendar.visitedToday],
    tier2Unlocked: calendar.tier2Unlocked,
    trend: calendar.trend,
    warning: calendar.warning,
    auditTriggered: calendar.auditTriggered,
    auditResolved: calendar.auditResolved,
    goldCents: shop.goldCents,
    finalNotice: state.finalNotice,
    surchargeMult: state.surchargeMult,
    carriedDebtCents: state.carriedDebtCents,
  };
}
