// Live COUNTER/DELVE RNG execution and Monte Carlo balance harness for Guild Ledger.
// Mirrors docs/day-loop-and-audit-calendar.md (Locked Spec v1.0) using the real
// src/sim/, src/shop/, and src/dungeon/ modules with integer-cent reconciliation.

import { executeDelve } from '../dungeon/delve.mjs';
import { addLootStock, getAccountingSummary, serveBasket } from '../shop/counter.mjs';
import { effectiveTrendMultiplier } from '../shop/demand.mjs';
import { getBondRank, getBondRanks, resolveAudit } from './audit.mjs';
import {
  consumeAction,
  createSimulationState,
  getCounterCustomerCount,
  startNextCycle,
} from './calendar.mjs';
import { ACTION_TYPES, AUDIT_GRADES, PHASES, SIM_CONFIG } from './config.mjs';
import { createSeededRng, mean, percentile } from './rng.mjs';

const GIFT_COST_CENTS = 4000; // 40.00g
const BRAM_REFERRAL_CENTS = 2500; // 25.00g

function appendSimLedger(shop, { type, amountCents, customerId, note }) {
  if (!amountCents) return null;
  const goldBeforeCents = shop.goldCents;
  shop.goldCents += amountCents;
  const seq = shop.ledger.length + 1;
  const entry = {
    id: `tx-${String(seq).padStart(4, '0')}`,
    seq,
    day: shop.day,
    slot: shop.slot,
    type,
    goodId: null,
    qty: 0,
    unitPriceCents: 0,
    totalCents: amountCents,
    cogsCents: 0,
    profitCents: 0,
    goldBeforeCents,
    goldAfterCents: shop.goldCents,
    customerId,
    note,
  };
  shop.ledger.push(entry);
  return entry;
}

/**
 * Resolve one live COUNTER shift per Locked Spec v1.0 Section 4.1:
 * - Each customer arrives individually and rolls `rng() < acceptRate`
 * - A rejected customer keeps the item on the shelf and consumes 1 customer slot
 * - Accepted purchases settle through `serveBasket` for exact integer-cent accounting
 */
export function runSpecCounterShiftRng(
  state,
  catalog,
  {
    stance = 'standard',
    rng = null,
    customersOverride = null,
    naiveOrder = false,
    consumeSlot = true,
  } = {}
) {
  const stanceSpec = catalog.pricingStances[stance];
  if (!stanceSpec) {
    throw new Error(`Unknown pricing stance: "${stance}"`);
  }

  const seraRank = getBondRank(state.trust.sera, state.calendar.config.trustThresholds);
  const customers = customersOverride ?? getCounterCustomerCount(state);
  const trend = state.calendar.trend;

  const acceptRate =
    seraRank >= 2 && stanceSpec.seraR2Accept !== undefined
      ? stanceSpec.seraR2Accept
      : stanceSpec.baseAccept;
  const seraMult = seraRank >= 2 ? 1.1 : 1.0;

  // Build priority list of stocked goods (highest trend-adjusted base value first).
  const getDisplayCandidate = () => {
    const stocked = catalog.goods.filter((g) => (state.shop.stock[g.id] ?? 0) > 0);
    if (stocked.length === 0) return null;
    if (naiveOrder) return stocked[0];
    stocked.sort((a, b) => {
      const av = a.baseCents * effectiveTrendMultiplier(a, trend);
      const bv = b.baseCents * effectiveTrendMultiplier(b, trend);
      if (bv !== av) return bv - av;
      return a.id.localeCompare(b.id);
    });
    return stocked[0];
  };

  let sales = 0;
  let balks = 0;
  let revenueCents = 0;
  const outcomes = [];

  for (let i = 0; i < customers; i++) {
    const item = getDisplayCandidate();
    if (!item) {
      outcomes.push({ customerIndex: i, status: 'empty_shelf' });
      continue;
    }

    const tMult = effectiveTrendMultiplier(item, trend);
    // Match Locked Spec v1.0 whole-gold rounding: round(base * trend * stance * seraBonus).
    const unitPriceCents =
      Math.round((item.baseCents / 100) * tMult * stanceSpec.mult * seraMult) * 100;
    const roll = typeof rng === 'function' ? rng() : 0;
    const accepted = roll < acceptRate;

    if (!accepted) {
      balks += 1;
      state.shop.metrics.customersWalkedAway += 1;
      outcomes.push({
        customerIndex: i,
        status: 'balked',
        goodId: item.id,
        unitPriceCents,
        roll,
        acceptRate,
      });
      continue;
    }

    const receipt = serveBasket(
      state.shop,
      catalog,
      [{ goodId: item.id, qty: 1, unitPriceCents }],
      {
        customerId: `shift-cust-${i + 1}`,
        trend,
        seraRank,
        note: `Counter (${stance}) sale: ${item.name}`,
      }
    );
    sales += 1;
    revenueCents += receipt.revenueCents;
    outcomes.push({
      customerIndex: i,
      status: 'sold',
      goodId: item.id,
      unitPriceCents,
      roll,
      acceptRate,
    });
  }

  if (consumeSlot) {
    consumeAction(state, { type: ACTION_TYPES.COUNTER, stance });
  }

  return {
    customers,
    sales,
    balks,
    revenueCents,
    acceptRate,
    stance,
    outcomes,
  };
}

/**
 * Execute one BOND slot using Locked Spec v1.0 rules (micro-boons + optional 40g gift).
 */
export function runSpecBondAction(state, catalog, npc, { gift = false, consumeSlot = true } = {}) {
  let giftPaidCents = 0;
  let trustGain = 1;
  if (gift && state.shop.goldCents >= GIFT_COST_CENTS) {
    giftPaidCents = GIFT_COST_CENTS;
    trustGain = 2;
    appendSimLedger(state.shop, {
      type: 'BOND_GIFT',
      amountCents: -giftPaidCents,
      customerId: npc,
      note: `Gift for ${npc}`,
    });
  }

  if (npc === 'orin') {
    addLootStock(state.shop, catalog, [{ goodId: 'scrap-tonic', qty: 1, unitCostCents: 0 }], {
      source: 'bond:orin',
      note: 'Orin micro-boon: Scrap Tonic',
    });
  } else if (npc === 'bram') {
    appendSimLedger(state.shop, {
      type: 'BOND_REFERRAL',
      amountCents: BRAM_REFERRAL_CENTS,
      customerId: 'bram',
      note: 'Bram micro-boon: referral fee',
    });
  }

  const prevRank = getBondRank(state.trust[npc] ?? 0, state.calendar.config.trustThresholds);
  if (consumeSlot) {
    consumeAction(state, { type: ACTION_TYPES.BOND, npc, trustGain });
  }
  state.trust[npc] = (state.trust[npc] ?? 0) + trustGain;
  const newRank = getBondRank(state.trust[npc] ?? 0, state.calendar.config.trustThresholds);
  if (state.shop?.bonds) {
    state.shop.bonds[npc] = newRank;
  }
  if (npc === 'orin' && newRank >= 1) {
    state.calendar.tier2Unlocked = true;
  }

  return {
    npc,
    giftPaidCents,
    trustGain,
    prevRank,
    newRank,
    rankedUp: newRank > prevRank,
  };
}

// Canonical 14-day Sample Player plan from docs/day-loop-and-audit-calendar.md Section 7.
export const SAMPLE_PLAYER_CYCLE_1_PLAN = [
  // D01: Calm Opening
  [{ type: 'DELVE', tier: 1 }, { type: 'COUNTER', stance: 'standard' }],
  // D02: Tonic Surge (+25% Apothecary)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'orin' }],
  // D03: Patrol Requisition (+25% Smithy)
  [{ type: 'DELVE', tier: 1 }, { type: 'BOND', npc: 'orin' }],
  // D04: Quiet Market (T2 opens)
  [{ type: 'DELVE', tier: 2 }, { type: 'BOND', npc: 'sera' }],
  // D05: Noble Auction (+30% Curios)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera' }],
  // D06: Fever Scare (+25% Apothecary)
  [{ type: 'DELVE', tier: 2 }, { type: 'COUNTER', stance: 'standard' }],
  // D07: Supply Glut (-15% All) — bond instead of selling cheap
  [{ type: 'BOND', npc: 'bram' }, { type: 'BOND', npc: 'orin' }],
  // D08: Border Muster (+25% Smithy)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }],
  // D09: Scholar Visit (+30% Curios)
  [{ type: 'DELVE', tier: 2 }, { type: 'BOND', npc: 'bram' }],
  // D10: Guild Run (+25% Apothecary)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera' }],
  // D11: Audit Warning (3 days left)
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'orin', gift: true }],
  // D12: Caravan Guard (+30% Smithy)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2 }],
  // D13: Eve Festival (+35% Curios)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'COUNTER', stance: 'fair' }],
  // D14: Audit Rush (+15% All; Dusk = AUDIT)
  [{ type: 'COUNTER', stance: 'fair' }],
];

// Realistic Cycle 2 plan continuing from Cycle 1 carryover (O2/S2/B1, T2 open from Day 1).
// Finishes Sera R3 (+1 customer/shift) and pushes T2 Room 3 to meet the 7,600g gross target.
export const SAMPLE_PLAYER_CYCLE_2_PLAN = [
  // D01: Calm Opening — push T2 with Orin R2 already active!
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'sera', gift: true }],
  // D02: Tonic Surge
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }], // Sera -> R3 (+1 cust!)
  // D03: Patrol Requisition
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'COUNTER', stance: 'standard' }],
  // D04: Quiet Market
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'COUNTER', stance: 'standard' }],
  // D05: Noble Auction (+30% Curios)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D06: Fever Scare (+25% Apothecary)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D07: Supply Glut (-15% All) — delve & bond instead of selling cheap
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'bram', gift: true }],
  // D08: Border Muster (+25% Smithy)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D09: Scholar Visit (+30% Curios)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'bram', gift: true }], // Bram -> R2 (Grace!)
  // D10: Guild Run (+25% Apothecary)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D11: Audit Warning (3 days left)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D12: Caravan Guard (+30% Smithy)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2, pushRoom3: true }],
  // D13: Eve Festival (+35% Curios)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'COUNTER', stance: 'fair' }],
  // D14: Audit Rush (+15% All; Dusk = AUDIT)
  [{ type: 'COUNTER', stance: 'fair' }],
];

function executePlan(state, catalog, plan, rng) {
  let delveCount = 0;
  let hazardCount = 0;
  let emergencyScavenges = 0;
  let counterShifts = 0;
  let totalSales = 0;
  let totalBalks = 0;

  for (let day = 1; day <= SIM_CONFIG.cycleDays; day++) {
    const daySlots = plan[day - 1];
    for (const action of daySlots) {
      if (state.calendar.phase !== PHASES.ACTION) break;
      if (action.type === 'REST') {
        consumeAction(state, { type: ACTION_TYPES.REST });
      } else if (action.type === 'DELVE') {
        const res = executeDelve(state, catalog, action.tier ?? 1, {
          pushRoom3: Boolean(action.pushRoom3),
          rng,
          consumeSlot: true,
        });
        delveCount += 1;
        if (res.hazard) hazardCount += 1;
        if (res.emergencyScavenge) emergencyScavenges += 1;
      } else if (action.type === 'BOND') {
        runSpecBondAction(state, catalog, action.npc, { gift: Boolean(action.gift), consumeSlot: true });
      } else if (action.type === 'COUNTER') {
        const res = runSpecCounterShiftRng(state, catalog, {
          stance: action.stance ?? 'standard',
          rng,
          naiveOrder: Boolean(action.naiveOrder),
          consumeSlot: true,
        });
        counterShifts += 1;
        totalSales += res.sales;
        totalBalks += res.balks;
      }
    }
  }

  return {
    delveCount,
    hazardCount,
    emergencyScavenges,
    counterShifts,
    totalSales,
    totalBalks,
  };
}

/**
 * Run a single seeded Cycle 1 simulation through Audit resolution.
 */
export function simulateCycle1Run(
  seed,
  { catalog, plan = SAMPLE_PLAYER_CYCLE_1_PLAN } = {}
) {
  const rng = createSeededRng(seed);
  const state = createSimulationState({ catalog });
  const telemetry = executePlan(state, catalog, plan, rng);
  const audit = resolveAudit(state, catalog);
  const summary = getAccountingSummary(state.shop, catalog);

  return {
    seed,
    state,
    audit,
    telemetry,
    summary,
    reconciled: summary.reconciled,
    rngCalls: rng.getCalls(),
  };
}

/**
 * Run a single seeded two-cycle simulation (Cycle 1 -> real carryover -> Cycle 2 at 6,600g gross target).
 */
export function simulateTwoCycleRun(
  seed,
  {
    catalog,
    plan1 = SAMPLE_PLAYER_CYCLE_1_PLAN,
    plan2 = SAMPLE_PLAYER_CYCLE_2_PLAN,
  } = {}
) {
  const rng = createSeededRng(seed);
  const state = createSimulationState({ catalog });

  const c1Telemetry = executePlan(state, catalog, plan1, rng);
  const c1Audit = resolveAudit(state, catalog);
  const c1Summary = getAccountingSummary(state.shop, catalog);

  if (state.calendar.phase === PHASES.GAME_OVER) {
    return {
      seed,
      cycle1: { audit: c1Audit, telemetry: c1Telemetry, summary: c1Summary },
      cycle2: null,
      carryover: null,
      reconciled: c1Summary.reconciled,
    };
  }

  // Snapshot real carryover entering Cycle 2 before calling startNextCycle.
  const carryover = {
    goldCents: state.shop.goldCents,
    stockBaseCents: c1Audit.stockBaseCents,
    stockUnits: c1Summary.totalUnitsInStock,
    ranks: getBondRanks(state.trust, state.calendar.config.trustThresholds),
    finalNotice: state.finalNotice,
    surchargeMult: state.surchargeMult,
    carriedDebtCents: state.carriedDebtCents,
  };

  startNextCycle(state);
  const c2Telemetry = executePlan(state, catalog, plan2, rng);
  const c2Audit = resolveAudit(state, catalog);
  const c2Summary = getAccountingSummary(state.shop, catalog);

  return {
    seed,
    cycle1: { audit: c1Audit, telemetry: c1Telemetry, summary: c1Summary },
    cycle2: { audit: c2Audit, telemetry: c2Telemetry, summary: c2Summary },
    carryover,
    reconciled: c1Summary.reconciled && c2Summary.reconciled,
  };
}

function summarizeAudits(records) {
  const grades = {
    [AUDIT_GRADES.HONORARY_PASS]: 0,
    [AUDIT_GRADES.CLEAN_PASS]: 0,
    [AUDIT_GRADES.PROBATION_PAWN]: 0,
    [AUDIT_GRADES.PROBATION_GRACE]: 0,
    [AUDIT_GRADES.FAIL]: 0,
  };

  const golds = [];
  const dues = [];
  const ratios = [];
  const hazards = [];
  const sales = [];
  const balks = [];
  let emergencyScavenges = 0;

  for (const r of records) {
    grades[r.audit.grade] = (grades[r.audit.grade] ?? 0) + 1;
    golds.push(r.audit.liquidGoldCents);
    dues.push(r.audit.dueCents);
    ratios.push(r.audit.ratio);
    hazards.push(r.telemetry.hazardCount);
    sales.push(r.telemetry.totalSales);
    balks.push(r.telemetry.totalBalks);
    emergencyScavenges += r.telemetry.emergencyScavenges;
  }

  const n = records.length || 1;
  const cleanCount = grades[AUDIT_GRADES.HONORARY_PASS] + grades[AUDIT_GRADES.CLEAN_PASS];
  const probationCount =
    grades[AUDIT_GRADES.PROBATION_PAWN] + grades[AUDIT_GRADES.PROBATION_GRACE];
  const failCount = grades[AUDIT_GRADES.FAIL];

  return {
    count: records.length,
    grades,
    cleanCount,
    probationCount,
    failCount,
    cleanRate: cleanCount / n,
    probationRate: probationCount / n,
    survivalRate: (cleanCount + probationCount) / n,
    failRate: failCount / n,
    goldCents: {
      mean: Math.round(mean(golds)),
      p10: Math.round(percentile(golds, 0.1)),
      p50: Math.round(percentile(golds, 0.5)),
      p90: Math.round(percentile(golds, 0.9)),
    },
    dueCents: {
      mean: Math.round(mean(dues)),
      p50: Math.round(percentile(dues, 0.5)),
    },
    ratio: {
      mean: Number(mean(ratios).toFixed(2)),
      p10: Number(percentile(ratios, 0.1).toFixed(2)),
      p50: Number(percentile(ratios, 0.5).toFixed(2)),
      p90: Number(percentile(ratios, 0.9).toFixed(2)),
    },
    avgHazards: Number(mean(hazards).toFixed(2)),
    avgSales: Number(mean(sales).toFixed(2)),
    avgBalks: Number(mean(balks).toFixed(2)),
    emergencyScavenges,
  };
}

/**
 * Run N seeded two-cycle Monte Carlo simulations and aggregate pass rates & percentiles.
 */
export function runMonteCarlo({
  seeds = 1000,
  startSeed = 1,
  catalog,
  plan1 = SAMPLE_PLAYER_CYCLE_1_PLAN,
  plan2 = SAMPLE_PLAYER_CYCLE_2_PLAN,
} = {}) {
  const c1Records = [];
  const c2Records = [];
  const carryoverGolds = [];
  const carryoverStocks = [];
  const carryoverRankTotals = [];
  let reconciledCount = 0;

  for (let i = 0; i < seeds; i++) {
    const res = simulateTwoCycleRun(startSeed + i, { catalog, plan1, plan2 });
    c1Records.push(res.cycle1);
    if (res.cycle2) {
      c2Records.push(res.cycle2);
      carryoverGolds.push(res.carryover.goldCents);
      carryoverStocks.push(res.carryover.stockBaseCents);
      carryoverRankTotals.push(res.carryover.ranks.total);
    }
    if (res.reconciled) reconciledCount += 1;
  }

  return {
    seeds,
    startSeed,
    reconciledCount,
    allReconciled: reconciledCount === seeds,
    cycle1: summarizeAudits(c1Records),
    cycle2: {
      ...summarizeAudits(c2Records),
      enteredRate: c2Records.length / (seeds || 1),
      overallSurvivalRate:
        (c2Records.filter((r) => !r.audit.foreclosed).length) / (seeds || 1),
      overallCleanRate:
        (c2Records.filter((r) => r.audit.passed).length) / (seeds || 1),
      carryover: {
        avgGoldCents: Math.round(mean(carryoverGolds)),
        avgStockBaseCents: Math.round(mean(carryoverStocks)),
        avgBondRanks: Number(mean(carryoverRankTotals).toFixed(2)),
      },
    },
  };
}
