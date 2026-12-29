// Guild Audit calculation & resolution using exact integer-cent accounting.
// Mirrors docs/day-loop-and-audit-calendar.md Section 6.

import {
  CENTS_PER_GOLD,
  applyMultiplierCents,
  assertNonNegativeInt,
  assertPositiveInt,
} from '../shop/money.mjs';
import { AUDIT_GRADES, PHASES, SIM_CONFIG } from './config.mjs';

/**
 * Convert cumulative Confidant trust into Rank (0..trustThresholds.length - 1).
 */
export function getBondRank(trust, thresholds = SIM_CONFIG.trustThresholds) {
  assertNonNegativeInt(trust, 'trust');
  let rank = 0;
  for (let i = 1; i < thresholds.length; i++) {
    if (trust >= thresholds[i]) rank = i;
  }
  return rank;
}

/**
 * Compute individual ranks and total rank sum across all Confidants.
 */
export function getBondRanks(trustMap = {}, thresholds = SIM_CONFIG.trustThresholds) {
  const orin = getBondRank(trustMap.orin ?? 0, thresholds);
  const sera = getBondRank(trustMap.sera ?? 0, thresholds);
  const bram = getBondRank(trustMap.bram ?? 0, thresholds);
  return { orin, sera, bram, total: orin + sera + bram };
}

/**
 * Compute escalated gross Audit target in exact integer cents, rounded to nearest 50g.
 * Applies optional cycle surcharge (e.g. 1.10 after PROBATION (PAWN)).
 */
export function computeGrossTargetCents(
  cycle,
  {
    grossTargetBaseCents = SIM_CONFIG.grossTargetBaseCents,
    escalationFactor = SIM_CONFIG.escalationFactor,
    roundStepCents = SIM_CONFIG.targetRoundStepCents,
    surchargeMult = 1.0,
  } = {}
) {
  assertPositiveInt(cycle, 'cycle');
  const rawCents = grossTargetBaseCents * Math.pow(escalationFactor, cycle - 1);
  const baseTargetCents = Math.round(rawCents / roundStepCents) * roundStepCents;
  if (surchargeMult === 1.0) return baseTargetCents;
  return applyMultiplierCents(baseTargetCents, surchargeMult);
}

/**
 * Compute pawn value of current inventory in integer cents.
 * Supports either:
 * - shop stock map (`{ [goodId]: qty }`) with a validated `catalog`, OR
 * - item array (`[{ baseCents }]` or `[{ base }]`).
 */
export function computeStockPawnValue(stock, catalog = null, pawnRate = SIM_CONFIG.pawnRate) {
  let stockBaseCents = 0;
  let pawnValueCents = 0;

  if (Array.isArray(stock)) {
    for (const item of stock) {
      const baseCents =
        item.baseCents !== undefined
          ? assertNonNegativeInt(item.baseCents, 'item.baseCents')
          : Math.round((item.base ?? 0) * CENTS_PER_GOLD);
      stockBaseCents += baseCents;
      pawnValueCents += Math.floor(baseCents * pawnRate);
    }
    return { stockBaseCents, pawnValueCents };
  }

  if (stock && typeof stock === 'object' && catalog && catalog.goods) {
    for (const good of catalog.goods) {
      const qty = stock[good.id] ?? 0;
      if (qty <= 0) continue;
      stockBaseCents += good.baseCents * qty;
      pawnValueCents += Math.floor(good.baseCents * pawnRate) * qty;
    }
    return { stockBaseCents, pawnValueCents };
  }

  return { stockBaseCents: 0, pawnValueCents: 0 };
}

function ceilPercentCents(cents, multiplier) {
  const basisPoints = Math.round(multiplier * 100);
  return Math.ceil((cents * basisPoints) / 100);
}

/**
 * Pure Audit evaluation (does not mutate state).
 */
export function computeAudit({
  cycle = 1,
  liquidGoldCents = 0,
  stock = {},
  catalog = null,
  totalBondRanks = 0,
  hasBramGrace = false,
  finalNotice = false,
  surchargeMult = 1.0,
  carriedDebtCents = 0,
  config = SIM_CONFIG,
} = {}) {
  assertPositiveInt(cycle, 'cycle');
  assertNonNegativeInt(liquidGoldCents, 'liquidGoldCents');
  assertNonNegativeInt(totalBondRanks, 'totalBondRanks');
  assertNonNegativeInt(carriedDebtCents, 'carriedDebtCents');

  const baseGrossTargetCents = computeGrossTargetCents(cycle, {
    grossTargetBaseCents: config.grossTargetBaseCents,
    escalationFactor: config.escalationFactor,
    roundStepCents: config.targetRoundStepCents,
    surchargeMult: 1.0,
  });
  const grossTargetCents =
    surchargeMult === 1.0
      ? baseGrossTargetCents
      : applyMultiplierCents(baseGrossTargetCents, surchargeMult);

  // Match Locked Spec v1.0 floor in whole gold for cap (e.g. C4 at 1.90x: floor(27450 * 0.15) = 4117g).
  const capPct = Math.round(config.bondReliefCapFrac * 100);
  const maxReliefCents = Math.floor((Math.floor(grossTargetCents / CENTS_PER_GOLD) * capPct) / 100) * CENTS_PER_GOLD;
  const bondReliefCents = Math.min(totalBondRanks * config.bondReliefPerRankCents, maxReliefCents);
  const baseDueCents = Math.max(0, grossTargetCents - bondReliefCents);
  const dueCents = baseDueCents + carriedDebtCents;

  const { stockBaseCents, pawnValueCents } = computeStockPawnValue(stock, catalog, config.pawnRate);
  const honoraryThresholdCents = ceilPercentCents(dueCents, config.honoraryMult);
  const graceFloorCents = ceilPercentCents(dueCents, config.graceFloorFrac);

  let grade = AUDIT_GRADES.FAIL;
  if (liquidGoldCents >= honoraryThresholdCents) {
    grade = AUDIT_GRADES.HONORARY_PASS;
  } else if (liquidGoldCents >= dueCents) {
    grade = AUDIT_GRADES.CLEAN_PASS;
  } else if (!finalNotice && liquidGoldCents + pawnValueCents >= dueCents) {
    grade = AUDIT_GRADES.PROBATION_PAWN;
  } else if (!finalNotice && hasBramGrace && liquidGoldCents >= graceFloorCents) {
    grade = AUDIT_GRADES.PROBATION_GRACE;
  }

  return {
    cycle,
    baseGrossTargetCents,
    surchargeMult,
    grossTargetCents,
    maxReliefCents,
    bondReliefCents,
    totalBondRanks,
    carriedDebtCents,
    dueCents,
    liquidGoldCents,
    stockBaseCents,
    pawnValueCents,
    honoraryThresholdCents,
    graceFloorCents,
    shortfallCents: Math.max(0, dueCents - liquidGoldCents),
    surplusCents: liquidGoldCents - dueCents,
    ratio: dueCents > 0 ? Number((liquidGoldCents / dueCents).toFixed(2)) : 0,
    hadFinalNotice: finalNotice,
    hasBramGrace,
    grade,
    passed: grade === AUDIT_GRADES.HONORARY_PASS || grade === AUDIT_GRADES.CLEAN_PASS,
    probation: grade === AUDIT_GRADES.PROBATION_PAWN || grade === AUDIT_GRADES.PROBATION_GRACE,
    foreclosed: grade === AUDIT_GRADES.FAIL,
  };
}

function appendAuditLedgerEntry(shop, entry) {
  const seq = shop.ledger.length + 1;
  const record = {
    id: `tx-${String(seq).padStart(4, '0')}`,
    seq,
    day: shop.day,
    slot: shop.slot,
    ...entry,
  };
  shop.ledger.push(record);
  return record;
}

function pawnStockForShortfall(shop, catalog, shortfallCents, pawnRate) {
  if (!catalog || !catalog.goods || shortfallCents <= 0) {
    return { pawnedItems: [], pawnedTotalCents: 0 };
  }

  // Deterministic order: pawn lowest base-value items first to spare flagship loot.
  const candidates = [...catalog.goods].sort((a, b) => {
    if (a.baseCents !== b.baseCents) return a.baseCents - b.baseCents;
    return a.id.localeCompare(b.id);
  });

  let remaining = shortfallCents;
  let pawnedTotalCents = 0;
  const pawnedItems = [];

  for (const good of candidates) {
    if (remaining <= 0) break;
    const available = shop.stock[good.id] ?? 0;
    if (available <= 0) continue;

    const unitPawnCents = Math.floor(good.baseCents * pawnRate);
    if (unitPawnCents <= 0) continue;

    const neededQty = Math.ceil(remaining / unitPawnCents);
    const qtyToPawn = Math.min(available, neededQty);
    const totalPawnCents = unitPawnCents * qtyToPawn;

    const basis = shop.costBasis[good.id] || { totalCostCents: 0, qty: 0 };
    let cogsCents = 0;
    if (basis.qty > 0 && basis.totalCostCents > 0) {
      cogsCents = qtyToPawn === basis.qty
        ? basis.totalCostCents
        : Math.round((basis.totalCostCents * qtyToPawn) / basis.qty);
      basis.totalCostCents = Math.max(0, basis.totalCostCents - cogsCents);
      basis.qty = Math.max(0, basis.qty - qtyToPawn);
    } else {
      basis.qty = Math.max(0, basis.qty - qtyToPawn);
    }
    shop.costBasis[good.id] = basis;
    shop.stock[good.id] = available - qtyToPawn;

    const goldBeforeCents = shop.goldCents;
    shop.goldCents += totalPawnCents;
    pawnedTotalCents += totalPawnCents;
    remaining -= totalPawnCents;

    appendAuditLedgerEntry(shop, {
      type: 'AUDIT_PAWN',
      goodId: good.id,
      qty: -qtyToPawn,
      unitPriceCents: unitPawnCents,
      totalCents: totalPawnCents,
      cogsCents,
      profitCents: totalPawnCents - cogsCents,
      goldBeforeCents,
      goldAfterCents: shop.goldCents,
      customerId: 'guild-auditor',
      note: `Emergency Audit pawn: ${qtyToPawn}x ${good.name} @ ${Math.round(pawnRate * 100)}% base`,
    });

    pawnedItems.push({ goodId: good.id, name: good.name, qty: qtyToPawn, unitPawnCents, totalPawnCents });
  }

  return { pawnedItems, pawnedTotalCents };
}

/**
 * Resolve the pending Guild Audit on a simulation state, updating gold, stock,
 * ledger entries, prestige, probation flags, and transitioning phase to
 * CYCLE_COMPLETE or GAME_OVER.
 */
export function resolveAudit(state, catalog = null) {
  const { calendar, shop } = state;
  if (calendar.phase !== PHASES.AUDIT) {
    const err = new Error(`Cannot resolve Audit while in phase "${calendar.phase}"`);
    err.code = 'AUDIT_NOT_DUE';
    throw err;
  }

  const ranks = getBondRanks(state.trust, calendar.config.trustThresholds);
  const hasBramGrace = ranks.bram >= 2 && !state.bramGraceUsed;

  const evaluation = computeAudit({
    cycle: calendar.cycle,
    liquidGoldCents: shop.goldCents,
    stock: shop.stock,
    catalog,
    totalBondRanks: ranks.total,
    hasBramGrace,
    finalNotice: state.finalNotice,
    surchargeMult: state.surchargeMult,
    carriedDebtCents: state.carriedDebtCents,
    config: calendar.config,
  });

  let goldPaidCents = 0;
  let pawnedItems = [];
  let pawnedTotalCents = 0;
  let nextSurchargeMult = 1.0;
  let nextCarriedDebtCents = 0;
  let nextFinalNotice = false;

  if (
    evaluation.grade === AUDIT_GRADES.HONORARY_PASS ||
    evaluation.grade === AUDIT_GRADES.CLEAN_PASS
  ) {
    const goldBeforeCents = shop.goldCents;
    shop.goldCents -= evaluation.dueCents;
    goldPaidCents = evaluation.dueCents;
    appendAuditLedgerEntry(shop, {
      type: 'AUDIT_PAYMENT',
      goodId: null,
      qty: 0,
      unitPriceCents: 0,
      totalCents: -goldPaidCents,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents,
      goldAfterCents: shop.goldCents,
      customerId: 'guild-auditor',
      note: `Cycle ${calendar.cycle} Guild Audit (${evaluation.grade})`,
    });
    if (evaluation.grade === AUDIT_GRADES.HONORARY_PASS) {
      state.prestige += 1;
    }
  } else if (evaluation.grade === AUDIT_GRADES.PROBATION_PAWN) {
    const pawnResult = pawnStockForShortfall(
      shop,
      catalog,
      evaluation.shortfallCents,
      calendar.config.pawnRate
    );
    pawnedItems = pawnResult.pawnedItems;
    pawnedTotalCents = pawnResult.pawnedTotalCents;

    const goldBeforeCents = shop.goldCents;
    goldPaidCents = evaluation.dueCents;
    shop.goldCents -= goldPaidCents;
    appendAuditLedgerEntry(shop, {
      type: 'AUDIT_PAYMENT',
      goodId: null,
      qty: 0,
      unitPriceCents: 0,
      totalCents: -goldPaidCents,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents,
      goldAfterCents: shop.goldCents,
      customerId: 'guild-auditor',
      note: `Cycle ${calendar.cycle} Guild Audit (${evaluation.grade})`,
    });
    const stipendCents = calendar.config.probationPawnStipendCents ?? 0;
    if (stipendCents > 0) {
      const stipendBeforeCents = shop.goldCents;
      shop.goldCents += stipendCents;
      appendAuditLedgerEntry(shop, {
        type: 'PROBATION_STIPEND',
        goodId: null,
        qty: 0,
        unitPriceCents: 0,
        totalCents: stipendCents,
        cogsCents: 0,
        profitCents: 0,
        goldBeforeCents: stipendBeforeCents,
        goldAfterCents: shop.goldCents,
        customerId: 'guild-auditor',
        note: `Working-capital stipend after ${evaluation.grade}`,
      });
    }
    nextSurchargeMult = calendar.config.probationPawnSurchargeMult;
    nextFinalNotice = true;
  } else if (evaluation.grade === AUDIT_GRADES.PROBATION_GRACE) {
    const goldBeforeCents = shop.goldCents;
    goldPaidCents = shop.goldCents;
    shop.goldCents = 0;
    appendAuditLedgerEntry(shop, {
      type: 'AUDIT_PAYMENT',
      goodId: null,
      qty: 0,
      unitPriceCents: 0,
      totalCents: -goldPaidCents,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents,
      goldAfterCents: 0,
      customerId: 'guild-auditor',
      note: `Cycle ${calendar.cycle} Guild Audit (${evaluation.grade}; Bram R2 Grace consumed)`,
    });
    state.bramGraceUsed = true;
    nextCarriedDebtCents = ceilPercentCents(
      evaluation.shortfallCents,
      calendar.config.graceInterestMult
    );
    nextFinalNotice = true;
  }

  state.surchargeMult = nextSurchargeMult;
  state.carriedDebtCents = nextCarriedDebtCents;
  state.finalNotice = nextFinalNotice;

  const result = {
    ...evaluation,
    day: calendar.day,
    slot: calendar.slot,
    ranks,
    goldPaidCents,
    goldRemainingCents: shop.goldCents,
    pawnedItems,
    pawnedTotalCents,
    nextSurchargeMult,
    nextCarriedDebtCents,
    nextFinalNotice,
    prestigeAfter: state.prestige,
  };

  calendar.auditResolved = true;
  calendar.auditCount += 1;
  state.lastAudit = result;
  state.auditHistory.push(result);
  calendar.phase = evaluation.foreclosed ? PHASES.GAME_OVER : PHASES.CYCLE_COMPLETE;
  calendar.events.push({
    type: 'AUDIT_RESOLVED',
    cycle: calendar.cycle,
    day: calendar.day,
    slot: calendar.slot,
    grade: result.grade,
    dueCents: result.dueCents,
    goldPaidCents,
    goldRemainingCents: shop.goldCents,
  });

  return result;
}
