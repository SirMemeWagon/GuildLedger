// Demand curve evaluation and deterministic customer purchase resolution.

import { applyMultiplierCents, assertPositiveInt } from './money.mjs';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Mirrors Guild Ledger's Cycle 1 market trend rules:
 * - category === 'all': multiplier applies to every good
 * - category === 'none': multiplier applies only if it is a negative glut (< 1.0)
 * - otherwise: multiplier applies when good.category matches trend.category
 */
export function effectiveTrendMultiplier(good, trend) {
  if (!trend || typeof trend !== 'object') return 1.0;
  const mult = typeof trend.mult === 'number' && Number.isFinite(trend.mult) ? trend.mult : 1.0;
  if (trend.category === 'all') return mult;
  if (trend.category === 'none') return mult < 1 ? mult : 1.0;
  return good.category === trend.category ? mult : 1.0;
}

/**
 * Compute fair market value in exact integer cents for a good given current trend and Sera bond rank.
 * Sera R2+ grants a +10% valuation/reputation boost.
 */
export function computeMarketValueCents(
  good,
  { trend = null, seraRank = 0, track = null, magic = null } = {}
) {
  const trendMult = effectiveTrendMultiplier(good, trend);
  const seraMult = seraRank >= 2 ? 1.1 : 1.0;
  let trackMult = 1.0;
  if (track && typeof track === 'object' && track.modifiers) {
    const m = track.modifiers;
    const catMult =
      m.categoryValuationMult && Object.hasOwn(m.categoryValuationMult, good.category)
        ? m.categoryValuationMult[good.category]
        : 1.0;
    trackMult = (m.valuationMult ?? 1.0) * catMult;
  }
  const magicMult =
    magic && typeof magic.valuationBonus === 'number' && magic.valuationBonus !== 0
      ? Math.max(0.5, 1 + magic.valuationBonus)
      : 1.0;
  const withTrend = applyMultiplierCents(good.baseCents, trendMult);
  const withSera = applyMultiplierCents(withTrend, seraMult);
  const withTrack = trackMult === 1.0 ? withSera : applyMultiplierCents(withSera, trackMult);
  return magicMult === 1.0 ? withTrack : applyMultiplierCents(withTrack, magicMult);
}

/**
 * Compute raw acceptance probability from a good's demand curve configuration.
 */
export function curveAcceptance(priceRatio, demand) {
  const {
    curve = 'linear',
    fairRatio = 1.0,
    fairAccept = 0.97,
    elasticity = 1.2,
    maxPriceRatio = 1.65,
    minAccept = 0.0,
    maxAccept = 1.0,
  } = demand;

  if (!Number.isFinite(priceRatio) || priceRatio <= 0) return 0;
  if (priceRatio > maxPriceRatio) return 0;

  let prob;
  if (priceRatio <= fairRatio) {
    // Below or at fair value: gently rises toward maxAccept as discounts deepen.
    const discount = fairRatio - priceRatio;
    prob = fairAccept + (maxAccept - fairAccept) * clamp(discount / Math.max(fairRatio * 0.5, 0.01), 0, 1);
  } else if (curve === 'power') {
    const normalized = (priceRatio - fairRatio) / Math.max(maxPriceRatio - fairRatio, 0.001);
    prob = fairAccept * (1 - Math.pow(clamp(normalized, 0, 1), elasticity));
  } else if (curve === 'logistic') {
    const midpoint = fairRatio + (maxPriceRatio - fairRatio) * 0.55;
    const k = Math.max(elasticity * 6, 1);
    prob = fairAccept / (1 + Math.exp(k * (priceRatio - midpoint)));
  } else {
    // Default linear slope with elasticity multiplier.
    const excess = priceRatio - fairRatio;
    prob = fairAccept - excess * elasticity;
  }

  return Number(clamp(prob, minAccept, maxAccept).toFixed(6));
}

function classifyVerdict(priceRatio, maxPriceRatio) {
  if (priceRatio > maxPriceRatio) return 'gouge';
  if (priceRatio <= 0.9) return 'steal';
  if (priceRatio <= 1.08) return 'fair';
  if (priceRatio <= 1.25) return 'standard';
  if (priceRatio <= 1.45) return 'bold';
  return 'gouge';
}

/**
 * Evaluate customer demand for a good at a specific shelf price (in cents).
 */
export function evaluateDemand(
  good,
  priceCents,
  { trend = null, seraRank = 0, customer = null, track = null, magic = null } = {}
) {
  assertPositiveInt(priceCents, 'priceCents');
  const marketValueCents = computeMarketValueCents(good, { trend, seraRank, track, magic });

  const tolerance = customer?.priceTolerance ?? 1.0;
  const favoriteBonus =
    customer?.favoriteCategory && customer.favoriteCategory === good.category
      ? customer.favoritePriceBonus ?? 1.1
      : 1.0;
  const effectiveMaxPriceRatio = Number((good.demand.maxPriceRatio * tolerance * favoriteBonus).toFixed(6));
  const rawPriceRatio = priceCents / marketValueCents;
  const adjustedPriceRatio = rawPriceRatio / (tolerance * favoriteBonus);

  let acceptProbability;
  if (rawPriceRatio > effectiveMaxPriceRatio) {
    acceptProbability = 0;
  } else {
    const demandCfg =
      track && track.modifiers && track.modifiers.priceElasticityDelta
        ? {
            ...good.demand,
            elasticity: Math.max(0.1, (good.demand.elasticity ?? 1.2) + track.modifiers.priceElasticityDelta),
          }
        : good.demand;
    acceptProbability = curveAcceptance(adjustedPriceRatio, demandCfg);
    // Sera R2+ steadies customer patience on marked-up prices (+10% accept, capped at maxAccept).
    if (seraRank >= 2 && rawPriceRatio > 1.05 && acceptProbability > 0) {
      acceptProbability = clamp(acceptProbability + 0.1, good.demand.minAccept, good.demand.maxAccept);
    }
    if (track && track.modifiers && track.modifiers.acceptProbDelta && acceptProbability > 0) {
      acceptProbability = clamp(
        acceptProbability + track.modifiers.acceptProbDelta,
        good.demand.minAccept,
        good.demand.maxAccept
      );
    }
    if (magic && typeof magic.acceptBonus === 'number' && magic.acceptBonus !== 0 && acceptProbability > 0) {
      acceptProbability = clamp(
        acceptProbability + magic.acceptBonus,
        good.demand.minAccept,
        good.demand.maxAccept
      );
    }
  }

  acceptProbability = Number(clamp(acceptProbability, 0, 1).toFixed(6));
  const maxWillingCents = applyMultiplierCents(marketValueCents, effectiveMaxPriceRatio);
  const verdict = classifyVerdict(rawPriceRatio, effectiveMaxPriceRatio);

  return {
    goodId: good.id,
    marketValueCents,
    priceCents,
    priceRatio: Number(rawPriceRatio.toFixed(6)),
    effectiveMaxPriceRatio,
    maxWillingCents,
    acceptProbability,
    verdict,
  };
}

/**
 * Decide whether a customer purchases a line item.
 * Modes:
 * - If `customer.maxPayMultiplier` (or line `maxPayMultiplier`) is set and no `roll` is given,
 *   the customer buys deterministically when `priceCents <= marketValueCents * maxPayMultiplier * favoriteBonus`.
 * - Else if `roll` (number in [0, 1)) is provided, the customer buys iff `roll < acceptProbability`.
 * - Else buys deterministically iff `acceptProbability >= 0.5`.
 */
export function decideCustomerPurchase(
  good,
  priceCents,
  desiredQty,
  customer = {},
  { trend = null, seraRank = 0, roll, track = null, magic = null } = {}
) {
  assertPositiveInt(desiredQty, 'desiredQty');
  const evaluation = evaluateDemand(good, priceCents, { trend, seraRank, customer, track, magic });

  const favoriteBonus =
    customer?.favoriteCategory && customer.favoriteCategory === good.category
      ? customer.favoritePriceBonus ?? 1.1
      : 1.0;

  let buys;
  let reason;
  if (evaluation.acceptProbability <= 0 || priceCents > evaluation.maxWillingCents) {
    buys = false;
    reason = 'overpriced';
  } else if (typeof roll === 'number') {
    if (!Number.isFinite(roll) || roll < 0 || roll >= 1) {
      throw new RangeError(`roll must be in [0, 1), got ${roll}`);
    }
    buys = roll < evaluation.acceptProbability;
    reason = buys ? 'accepted' : 'walked_away';
  } else if (typeof customer?.maxPayMultiplier === 'number') {
    const capCents = applyMultiplierCents(evaluation.marketValueCents, customer.maxPayMultiplier * favoriteBonus);
    buys = priceCents <= capCents;
    reason = buys ? 'accepted' : 'overpriced';
  } else {
    buys = evaluation.acceptProbability >= 0.5;
    reason = buys ? 'accepted' : 'walked_away';
  }

  const counterOfferCents = buys ? null : Math.min(evaluation.maxWillingCents, Math.max(1, evaluation.marketValueCents));

  return {
    ...evaluation,
    desiredQty,
    buys,
    quantity: buys ? desiredQty : 0,
    totalCents: buys ? priceCents * desiredQty : 0,
    reason,
    counterOfferCents,
  };
}
