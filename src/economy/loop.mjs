// Living town economy loop for Guild Ledger:
// - Prosperity (0..100) & Town Condition tiers correlated with trade health
// - Townsfolk & Confidant moods reacting to economy and domain health
// - Passing merchants, mercenaries, and collectors bringing cash influxes
// - Mutual NPC/Confidant economic contribution links across Bramblewick

import { getBondRank } from '../sim/audit.mjs';
import { createSeededRng } from '../sim/rng.mjs';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function getEffectiveRank(state, npcId) {
  const thresholds = state?.calendar?.config?.trustThresholds;
  if (state?.trust && state.trust[npcId] !== undefined) {
    return getBondRank(state.trust[npcId], thresholds);
  }
  return state?.shop?.bonds?.[npcId] ?? 0;
}

/**
 * Resolve Town Condition tier from an integer prosperity score (0..100).
 */
export function getTownCondition(prosperity, config) {
  const p = clamp(Math.round(prosperity), config.prosperityBounds.min, config.prosperityBounds.max);
  for (let i = config.conditions.length - 1; i >= 0; i--) {
    if (p >= config.conditions[i].minProsperity) {
      return config.conditions[i];
    }
  }
  return config.conditions[0];
}

/**
 * Resolve Mood descriptor from a 0..100 mood score.
 */
export function getMoodTier(score, config) {
  const s = clamp(Math.round(score), 0, 100);
  for (let i = config.moods.length - 1; i >= 0; i--) {
    if (s >= config.moods[i].minScore) {
      return config.moods[i];
    }
  }
  return config.moods[0];
}

/**
 * Ensure `state.economy` exists as plain JSON-serializable state.
 */
export function initEconomyState(state, config) {
  if (!state.economy) {
    const startCond = getTownCondition(config.startingProsperity, config);
    state.economy = {
      prosperity: config.startingProsperity,
      condition: startCond.id,
      demandMult: startCond.demandMult,
      treasuryCents: config.startingTreasuryCents,
      dailyVisitorInfluxCents: 0,
      dailyNpcContributionCents: 0,
      totalVisitorInfluxCents: 0,
      totalNpcContributionCents: 0,
      lastRevenueSnapshotCents: state.shop?.metrics?.grossRevenueCents ?? 0,
      lastWalkAwaySnapshot: state.shop?.metrics?.customersWalkedAway ?? 0,
      activeVisitors: [],
      moods: {},
      contributions: [],
      history: [],
    };
  }
  return state.economy;
}

/**
 * Compute daily economic contributions from every Confidant and ambient resident NPC.
 * Builds a mutual link graph so town health and NPC bonuses reinforce each other.
 */
export function computeNpcContributions(state, config, { town = null } = {}) {
  const entries = [];
  let totalCirculationCents = 0;
  let totalProsperityDelta = 0;
  const drawByArchetype = Object.fromEntries(config.visitorArchetypes.map((v) => [v.id, 0]));

  for (const c of config.contributions) {
    const rank = c.kind === 'confidant' ? getEffectiveRank(state, c.npcId) : 0;
    const circulationCents = c.baseCirculationCents + c.perRankCirculationCents * rank;
    const prosperityDelta = c.baseProsperityDelta + c.perRankProsperityDelta * rank;
    const drawBonus = {};

    for (const arch of config.visitorArchetypes) {
      const val =
        (c.visitorDraw[arch.id] ?? 0) + (c.perRankVisitorDraw[arch.id] ?? 0) * rank;
      if (val > 0) {
        drawBonus[arch.id] = Number(val.toFixed(2));
        drawByArchetype[arch.id] = Number((drawByArchetype[arch.id] + val).toFixed(2));
      }
    }

    totalCirculationCents += circulationCents;
    totalProsperityDelta += prosperityDelta;

    const npcName = town?.npcsById?.get(c.npcId)?.name ?? c.npcId;
    entries.push({
      npcId: c.npcId,
      name: npcName,
      kind: c.kind,
      rank,
      sector: c.sector,
      moodDomain: c.moodDomain,
      circulationCents,
      prosperityDelta,
      drawBonus,
      linkedNpcIds: [...c.linkedNpcIds],
      summary: c.summary,
    });
  }

  return {
    entries,
    totalCirculationCents,
    totalProsperityDelta,
    drawByArchetype,
  };
}

/**
 * Deterministically generate passing merchants, mercenaries, and relic collectors
 * attracted by town prosperity, trend, and NPC/Confidant economic links.
 */
export function generatePassingVisitors(state, config, { contributions = null, rng = null } = {}) {
  const eco = initEconomyState(state, config);
  const condition = getTownCondition(eco.prosperity, config);
  const contrib = contributions ?? computeNpcContributions(state, config);

  const cycle = state.calendar?.cycle ?? 1;
  const day = state.calendar?.day ?? state.shop?.day ?? 1;
  const trend = state.calendar?.trend ?? state.shop?.trend ?? { category: 'none', mult: 1.0 };
  const rand = typeof rng === 'function' ? rng : createSeededRng(cycle * 1009 + day * 97);

  // Base passing traffic grows with Town Condition and total draw score.
  const totalDraw = Object.values(contrib.drawByArchetype).reduce((s, v) => s + v, 0);
  const baseCount = 2 + condition.visitorCountMod + (totalDraw >= 5 ? 1 : 0);
  const visitorCount = clamp(baseCount, 1, 6);

  const weighted = config.visitorArchetypes.map((arch) => {
    let w = arch.baseWeight + (contrib.drawByArchetype[arch.id] ?? 0) * 0.35;
    if (trend.mult > 1 && (trend.category === 'all' || trend.category === arch.favoriteCategory)) {
      w += 0.6;
    }
    if (eco.prosperity >= 60 && arch.id === 'relic-collector') {
      w += 0.8;
    }
    return { arch, weight: Math.max(0.1, w) };
  });
  const totalWeight = weighted.reduce((s, x) => s + x.weight, 0);

  const visitors = [];
  let totalInfluxCents = 0;

  for (let i = 0; i < visitorCount; i++) {
    let roll = rand() * totalWeight;
    let chosen = weighted[0].arch;
    for (const w of weighted) {
      roll -= w.weight;
      if (roll <= 0) {
        chosen = w.arch;
        break;
      }
    }

    const name = chosen.names[Math.floor(rand() * chosen.names.length)];
    const [minBudget, maxBudget] = chosen.budgetRangeCents;
    const [minInflux, maxInflux] = chosen.townInfluxRangeCents;
    const prosperityBoost = 0.85 + (eco.prosperity / 100) * 0.4;
    const budgetCents = Math.round(
      (minBudget + (maxBudget - minBudget) * rand()) * prosperityBoost
    );
    const townInfluxCents = Math.round(
      (minInflux + (maxInflux - minInflux) * rand()) * prosperityBoost
    );
    totalInfluxCents += townInfluxCents;

    const seraRank = getEffectiveRank(state, 'sera');
    visitors.push({
      id: `visitor-c${cycle}-d${day}-${i + 1}`,
      archetypeId: chosen.id,
      archetypeLabel: chosen.label,
      name,
      entryDistrictId: chosen.entryDistrictId,
      favoriteCategory: chosen.favoriteCategory,
      favoritePriceBonus: chosen.favoritePriceBonus,
      priceTolerance: Number((chosen.basePriceTolerance + seraRank * 0.02).toFixed(3)),
      budgetCents,
      townInfluxCents,
      arrivedDay: day,
    });
  }

  return { visitors, totalInfluxCents };
}

/**
 * Compute mood scores and states for every town NPC based on economy, domain health, and trade.
 */
export function updateTownMoods(state, config, { town = null, recentSalesDeltaCents = 0, recentWalkAways = 0 } = {}) {
  const eco = initEconomyState(state, config);
  const trend = state.calendar?.trend ?? state.shop?.trend ?? { category: 'none', mult: 1.0 };
  const moods = {};

  for (const c of config.contributions) {
    let score = eco.prosperity;
    const reasons = [];

    if (trend.mult > 1.0) {
      score += c.moodDomain === 'merchant' ? 8 : 3;
      reasons.push('strong market trend');
    } else if (trend.mult < 1.0) {
      score -= c.moodDomain === 'merchant' ? 10 : 5;
      reasons.push('supply glut');
    }

    if (recentSalesDeltaCents >= 15000) {
      score += 8;
      reasons.push('brisk shop trade');
    } else if (recentSalesDeltaCents === 0 && (state.calendar?.day ?? 1) > 1) {
      score -= 6;
      reasons.push('slow counter sales');
    }

    if (recentWalkAways >= 3) {
      score -= 5;
      reasons.push('customers balking at prices');
    }

    if (c.kind === 'confidant') {
      const rank = getEffectiveRank(state, c.npcId);
      score += rank * 4;
      if (rank > 0) reasons.push(`bond rank ${rank}`);
    }

    if (c.moodDomain === 'adventurer' && state.calendar?.tier2Unlocked) {
      score += 5;
      reasons.push('Tier 2 vault open');
    }

    const finalScore = clamp(Math.round(score), 0, 100);
    const tier = getMoodTier(finalScore, config);
    moods[c.npcId] = {
      npcId: c.npcId,
      name: town?.npcsById?.get(c.npcId)?.name ?? c.npcId,
      domain: c.moodDomain,
      score: finalScore,
      mood: tier.id,
      label: tier.label,
      reason: reasons.length > 0 ? reasons.join(', ') : `town is ${eco.condition}`,
    };
  }

  eco.moods = moods;
  return moods;
}

/**
 * Advance the living town economy by one day tick:
 * 1. Measures recent player shop sales, stock variety, and walk-aways
 * 2. Aggregates Confidant & resident NPC economic contributions
 * 3. Adjusts town prosperity (0..100) and condition tier
 * 4. Attracts passing merchants/mercenaries/collectors and updates treasury influx
 * 5. Updates every townsfolk & Confidant mood
 */
export function advanceEconomyDay(
  state,
  config,
  { town = null, catalog = null, rng = null, activityBonus = 0 } = {}
) {
  const eco = initEconomyState(state, config);
  const currentRev = state.shop?.metrics?.grossRevenueCents ?? 0;
  const currentWalkAways = state.shop?.metrics?.customersWalkedAway ?? 0;
  const recentSalesDeltaCents = Math.max(0, currentRev - eco.lastRevenueSnapshotCents);
  const recentWalkAways = Math.max(0, currentWalkAways - eco.lastWalkAwaySnapshot);

  // Measure stocked category diversity (0..3 categories).
  let stockedCategories = 0;
  if (catalog?.categories && state.shop?.stock) {
    const present = new Set();
    for (const good of catalog.goods) {
      if ((state.shop.stock[good.id] ?? 0) > 0) present.add(good.category);
    }
    stockedCategories = present.size;
  }

  const contrib = computeNpcContributions(state, config, { town });
  const trend = state.calendar?.trend ?? state.shop?.trend ?? { category: 'none', mult: 1.0 };

  // Compute prosperity delta from trade activity, stock variety, trend, walk-aways, and NPCs.
  let delta = activityBonus;
  if (recentSalesDeltaCents >= 40000) delta += 6;
  else if (recentSalesDeltaCents >= 20000) delta += 4;
  else if (recentSalesDeltaCents >= 5000) delta += 2;
  else delta -= 3;

  if (stockedCategories >= 3) delta += 2;
  else if (stockedCategories === 0) delta -= 3;

  if (trend.mult > 1.0) delta += 2;
  else if (trend.mult < 1.0) delta -= 4;

  if (recentWalkAways >= 3) delta -= 2;

  // Dampened NPC baseline contribution keeps mutual links meaningful without trivializing booms.
  delta += Math.min(6, Math.floor(contrib.totalProsperityDelta / 3));

  // Bram bond cushions negative dips slightly.
  const bramRank = getEffectiveRank(state, 'bram');
  if (delta < 0 && bramRank > 0) {
    delta = Math.min(0, delta + bramRank);
  }

  eco.prosperity = clamp(eco.prosperity + delta, config.prosperityBounds.min, config.prosperityBounds.max);
  const condition = getTownCondition(eco.prosperity, config);
  eco.condition = condition.id;
  eco.demandMult = condition.demandMult;

  // Attract passing merchants, mercenaries, and collectors.
  const { visitors, totalInfluxCents } = generatePassingVisitors(state, config, {
    contributions: contrib,
    rng,
  });

  eco.activeVisitors = visitors;
  eco.contributions = contrib.entries;
  eco.dailyVisitorInfluxCents = totalInfluxCents;
  eco.dailyNpcContributionCents = contrib.totalCirculationCents;
  eco.totalVisitorInfluxCents += totalInfluxCents;
  eco.totalNpcContributionCents += contrib.totalCirculationCents;
  eco.treasuryCents += totalInfluxCents + contrib.totalCirculationCents;
  eco.lastRevenueSnapshotCents = currentRev;
  eco.lastWalkAwaySnapshot = currentWalkAways;

  const moods = updateTownMoods(state, config, {
    town,
    recentSalesDeltaCents,
    recentWalkAways,
  });

  const record = {
    cycle: state.calendar?.cycle ?? 1,
    day: state.calendar?.day ?? state.shop?.day ?? 1,
    prosperityDelta: delta,
    prosperity: eco.prosperity,
    condition: eco.condition,
    demandMult: eco.demandMult,
    visitorCount: visitors.length,
    visitorInfluxCents: totalInfluxCents,
    npcContributionCents: contrib.totalCirculationCents,
    treasuryCents: eco.treasuryCents,
    recentSalesDeltaCents,
  };
  eco.history.push(record);

  // Expose live multiplier softly on shop state for optional UI/counter integration.
  if (state.shop) {
    state.shop.economyDemandMult = eco.demandMult;
    state.shop.townCondition = eco.condition;
  }

  return {
    ...record,
    conditionInfo: condition,
    visitors,
    moods,
    contributions: contrib.entries,
  };
}

/**
 * Convert today's passing merchants/mercenaries/collectors into counter-ready customer objects
 * compatible with `serveCustomer` / `runCounterShift` in src/shop/counter.mjs.
 */
export function buildVisitorCustomers(state, catalog, { maxCustomers = null, rng = null } = {}) {
  const eco = state.economy;
  if (!eco || !Array.isArray(eco.activeVisitors) || eco.activeVisitors.length === 0) {
    return [];
  }

  const limit = maxCustomers === null ? eco.activeVisitors.length : maxCustomers;
  const chosen = eco.activeVisitors.slice(0, Math.max(0, limit));
  const customers = [];

  for (let i = 0; i < chosen.length; i++) {
    const v = chosen[i];
    const stockedPreferred = catalog.goods.filter(
      (g) => g.category === v.favoriteCategory && (state.shop?.stock?.[g.id] ?? 0) > 0
    );
    const stockedAny = catalog.goods.filter((g) => (state.shop?.stock?.[g.id] ?? 0) > 0);
    const pool = stockedPreferred.length > 0 ? stockedPreferred : stockedAny;
    if (pool.length === 0) continue;

    // Pick highest-value stocked good in their pool (or first preferred item).
    const pick = [...pool].sort((a, b) => b.baseCents - a.baseCents)[0];
    const roll = typeof rng === 'function' ? rng() : 0.1;

    customers.push({
      id: v.id,
      name: v.name,
      visitorType: v.archetypeId,
      budgetCents: v.budgetCents,
      favoriteCategory: v.favoriteCategory,
      favoritePriceBonus: v.favoritePriceBonus,
      priceTolerance: v.priceTolerance,
      items: [{ goodId: pick.id, qty: 1, roll }],
    });
  }

  return customers;
}

/**
 * Return a concise UI-ready snapshot of the living town economy and mutual NPC links.
 */
export function getEconomySnapshot(state, config, { town = null } = {}) {
  const eco = initEconomyState(state, config);
  const condition = getTownCondition(eco.prosperity, config);
  const moodList = Object.values(eco.moods);
  const avgMoodScore =
    moodList.length > 0
      ? Math.round(moodList.reduce((s, m) => s + m.score, 0) / moodList.length)
      : eco.prosperity;
  const contrib =
    eco.contributions.length > 0
      ? eco.contributions
      : computeNpcContributions(state, config, { town }).entries;

  const topContributor =
    contrib.length > 0
      ? [...contrib].sort((a, b) => b.circulationCents - a.circulationCents)[0]
      : null;

  return {
    prosperity: eco.prosperity,
    condition: eco.condition,
    conditionLabel: condition.label,
    conditionDescription: condition.description,
    demandMult: eco.demandMult,
    treasuryCents: eco.treasuryCents,
    dailyVisitorInfluxCents: eco.dailyVisitorInfluxCents,
    dailyNpcContributionCents: eco.dailyNpcContributionCents,
    totalVisitorInfluxCents: eco.totalVisitorInfluxCents,
    totalNpcContributionCents: eco.totalNpcContributionCents,
    activeVisitors: [...eco.activeVisitors],
    visitorCount: eco.activeVisitors.length,
    avgMoodScore,
    avgMood: getMoodTier(avgMoodScore, config).id,
    moods: { ...eco.moods },
    contributions: contrib,
    topContributor,
    historyLength: eco.history.length,
  };
}
