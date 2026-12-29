// Confidant bond track state machine & economic effect aggregator.
// Works directly on simulation states from createSimulationState(), keeping
// shop, dungeon, calendar, and audit values cleanly synchronized.

import { getGood } from '../shop/catalog.mjs';
import { addLootStock, resolveActiveBusinessTrack } from '../shop/counter.mjs';
import { assertNonNegativeInt } from '../shop/money.mjs';
import { getBondRank } from '../sim/audit.mjs';
import { consumeAction } from '../sim/calendar.mjs';
import { ACTION_TYPES, SIM_CONFIG } from '../sim/config.mjs';
import { getCharacter, getScene, getScenesForRank } from './catalog.mjs';

export class BondError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'BondError';
    this.code = code;
    this.details = details;
  }
}

const DEFAULT_DELVE_T1_FEE_CENTS = 6000;
const DEFAULT_DELVE_T2_FEE_CENTS = 15000;

function getThresholds(state) {
  return state?.calendar?.config?.trustThresholds ?? SIM_CONFIG.trustThresholds;
}

function appendLedgerCash(shop, { type, amountCents, customerId, note }) {
  if (!amountCents) return null;
  const goldBeforeCents = shop.goldCents;
  shop.goldCents += amountCents;
  const seq = shop.ledger.length + 1;
  const record = {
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
  shop.ledger.push(record);
  return record;
}

function removeStockUnit(shop, catalog, goodId, qty, note) {
  const good = getGood(catalog, goodId);
  const available = shop.stock[goodId] ?? 0;
  if (available < qty) return false;

  shop.stock[goodId] = available - qty;
  const basis = shop.costBasis[goodId] || { totalCostCents: 0, qty: 0 };
  if (basis.qty > 0 && basis.totalCostCents > 0) {
    const removedCost = qty === basis.qty
      ? basis.totalCostCents
      : Math.round((basis.totalCostCents * qty) / basis.qty);
    basis.totalCostCents = Math.max(0, basis.totalCostCents - removedCost);
    basis.qty = Math.max(0, basis.qty - qty);
  } else {
    basis.qty = Math.max(0, basis.qty - qty);
  }
  shop.costBasis[goodId] = basis;

  const seq = shop.ledger.length + 1;
  shop.ledger.push({
    id: `tx-${String(seq).padStart(4, '0')}`,
    seq,
    day: shop.day,
    slot: shop.slot,
    type: 'STOCK_ADJUST',
    goodId: good.id,
    qty: -qty,
    unitPriceCents: 0,
    totalCents: 0,
    cogsCents: 0,
    profitCents: 0,
    goldBeforeCents: shop.goldCents,
    goldAfterCents: shop.goldCents,
    customerId: null,
    note,
  });
  return true;
}

/**
 * Create standalone JSON-serializable bond track metadata.
 */
export function createBondTrack(cast, { flags = {}, seenScenes = [], pendingScenes = [], oddLotOffers = [], visitedToday = [] } = {}) {
  const initialTrust = {};
  for (const c of cast.characters) {
    initialTrust[c.id] = 0;
  }
  return {
    trust: initialTrust,
    flags: { ...flags },
    seenScenes: [...seenScenes],
    pendingScenes: [...pendingScenes],
    oddLotOffers: oddLotOffers.map((o) => ({ ...o })),
    visitedToday: [...visitedToday],
    sceneHistory: [],
  };
}

/**
 * Ensure `state` has an initialized `bondTrack` and trust entries for every character in `cast`.
 * Also preserves backwards compatibility with `state.trust` from createSimulationState().
 */
export function ensureBondState(state, cast) {
  if (!state.trust) state.trust = {};
  for (const c of cast.characters) {
    if (state.trust[c.id] === undefined) {
      state.trust[c.id] = 0;
    }
  }
  if (!state.bondTrack) {
    state.bondTrack = {
      flags: {},
      seenScenes: [],
      pendingScenes: [],
      oddLotOffers: [],
      sceneHistory: [],
      microBoons: [],
    };
  }
  return state.bondTrack;
}

/**
 * Compute unified economic & narrative effects granted by all current Confidant ranks,
 * micro-boons, and scene flags, grouped by domain (`shop`, `dungeon`, `audit`, `inventory`).
 */
export function computeBondEffects(state, cast) {
  const thresholds = getThresholds(state);
  const track = ensureBondState(state, cast);

  const ranks = {};
  let coreBondRanksTotal = 0;
  let allBondRanksTotal = 0;

  let wholesaleRatio = SIM_CONFIG.wholesaleRatio;
  let salePriceMult = 1.0;
  let acceptBonus = 0.0;
  let bonusCustomersPerShift = 0;
  let previewNextTrend = Boolean(track.flags.sera_trend_preview_unlocked);
  let nextSalvagePriceBonusMult = 1.0;

  let tier1FeeCents = DEFAULT_DELVE_T1_FEE_CENTS;
  let tier2FeeCents = DEFAULT_DELVE_T2_FEE_CENTS;
  let tier2EarlyUnlock = false;
  let bonusLootItems = 0;
  let t1BonusGoodId = null;
  let t2BonusGoodId = null;
  let hazardChanceMult = 1.0;
  let hazardRecoveryRate = 0.0;
  let pushRoom3BonusReliable = false;

  let auditGraceTokens = 0;
  let graceFloorFrac = SIM_CONFIG.graceFloorFrac;
  let consignmentSwapsPerCycle = 0;
  let maxItemsPerSwap = 0;
  let swapCreditRate = 0.0;

  const unlockedRareGoodIds = new Set();
  const dungeonHints = [];
  const shopHints = [];

  for (const character of cast.characters) {
    const trust = state.trust[character.id] ?? 0;
    const rank = getBondRank(trust, thresholds);
    ranks[character.id] = rank;
    allBondRanksTotal += rank;
    if (character.simStatus === 'locked-vs-core') {
      coreBondRanksTotal += rank;
    }

    const rankDefs = character.bondPayoff?.ranks || {};
    for (let r = 1; r <= rank; r++) {
      const def = rankDefs[String(r)];
      if (!def) continue;

      // Shop effects
      if (typeof def.wholesaleRatio === 'number') {
        wholesaleRatio = Math.min(wholesaleRatio, def.wholesaleRatio);
      }
      if (typeof def.salePriceMult === 'number') {
        salePriceMult = Math.max(salePriceMult, def.salePriceMult);
      }
      if (typeof def.acceptBonus === 'number') {
        acceptBonus = Math.max(acceptBonus, def.acceptBonus);
      }
      if (typeof def.bonusCustomersPerShift === 'number') {
        bonusCustomersPerShift += def.bonusCustomersPerShift;
      }
      if (def.previewNextTrend) previewNextTrend = true;
      if (Array.isArray(def.rareStockGoodIds)) {
        for (const gid of def.rareStockGoodIds) unlockedRareGoodIds.add(gid);
      }
      if (typeof def.shopHint === 'string' && def.shopHint.trim()) {
        shopHints.push({
          source: character.id,
          characterName: character.name,
          rank: r,
          text: def.shopHint,
        });
      }

      // Dungeon effects
      if (typeof def.delveT1FeeCents === 'number') {
        tier1FeeCents = Math.min(tier1FeeCents, def.delveT1FeeCents);
      }
      if (typeof def.delveT2FeeCents === 'number') {
        tier2FeeCents = Math.min(tier2FeeCents, def.delveT2FeeCents);
      }
      if (def.unlocksTier2Early) tier2EarlyUnlock = true;
      if (typeof def.bonusDelveLootItems === 'number') {
        bonusLootItems += def.bonusDelveLootItems;
      }
      if (def.t1BonusGoodId) t1BonusGoodId = def.t1BonusGoodId;
      if (def.t2BonusGoodId) t2BonusGoodId = def.t2BonusGoodId;
      if (typeof def.hazardChanceMult === 'number') {
        hazardChanceMult = Math.min(hazardChanceMult, def.hazardChanceMult);
      }
      if (typeof def.hazardRecoveryRate === 'number') {
        hazardRecoveryRate = Math.max(hazardRecoveryRate, def.hazardRecoveryRate);
      }
      if (def.pushRoom3BonusReliable) pushRoom3BonusReliable = true;
      if (def.dungeonHint && typeof def.dungeonHint === 'object') {
        dungeonHints.push({
          ...def.dungeonHint,
          source: character.id,
          characterName: character.name,
          rank: r,
        });
      }

      // Audit effects
      if (typeof def.auditGraceTokens === 'number') {
        auditGraceTokens += def.auditGraceTokens;
      }
      if (typeof def.graceFloorFrac === 'number') {
        graceFloorFrac = Math.min(graceFloorFrac, def.graceFloorFrac);
      }

      // Inventory rotation effects (Doran)
      if (typeof def.consignmentSwapsPerCycle === 'number') {
        consignmentSwapsPerCycle += def.consignmentSwapsPerCycle;
      }
      if (typeof def.maxItemsPerSwap === 'number') {
        maxItemsPerSwap = Math.max(maxItemsPerSwap, def.maxItemsPerSwap);
      }
      if (typeof def.swapCreditRate === 'number') {
        swapCreditRate = Math.max(swapCreditRate, def.swapCreditRate);
      }
    }
  }

  // Flag-driven micro-boon hints (one-shot / tactical intel).
  if (track.flags.tamsin_hazard_tip_ready) {
    nextSalvagePriceBonusMult = Math.max(nextSalvagePriceBonusMult, 1.1);
    dungeonHints.push({
      id: 'tamsin-micro-hazard-tip',
      tier: 1,
      title: 'Marked False Hinges (Active)',
      text: 'Tamsin marked today’s delve traps; next tier-1 salvage sale carries a +10% pitch bonus.',
      source: 'tamsin',
      characterName: 'Tamsin Rook',
      rank: ranks.tamsin ?? 0,
    });
  }
  if (track.flags.orin_next_delve_warning) {
    dungeonHints.push({
      id: 'orin-micro-delve-warning',
      tier: 1,
      title: 'Quartermaster Hazard Warning',
      text: 'Orin flagged damp stone along the lower corridor — watch your footing on Room 2.',
      source: 'orin',
      characterName: 'Orin Vane',
      rank: ranks.orin ?? 0,
    });
  }
  if (track.flags.sera_next_trend_preview) {
    previewNextTrend = true;
  }

  const graceTokensAvailable = state.bramGraceUsed ? 0 : auditGraceTokens;

  return {
    ranks,
    shop: {
      wholesaleRatio,
      bramRank: ranks.bram ?? 0,
      seraRank: ranks.sera ?? 0,
      salePriceMult,
      acceptBonus,
      bonusCustomersPerShift,
      previewNextTrend,
      nextSalvagePriceBonusMult,
      unlockedRareGoodIds: [...unlockedRareGoodIds].sort(),
      oddLotOffers: track.oddLotOffers.map((o) => ({ ...o })),
      hints: shopHints,
    },
    dungeon: {
      tier1FeeCents,
      tier2FeeCents,
      tier2EarlyUnlock,
      bonusLootItems,
      t1BonusGoodId,
      t2BonusGoodId,
      hazardChanceMult,
      hazardRecoveryRate,
      pushRoom3BonusReliable,
      hints: dungeonHints,
    },
    audit: {
      coreBondRanksTotal,
      allBondRanksTotal,
      graceTokensAvailable,
      graceFloorFrac,
    },
    inventory: {
      consignmentSwapsPerCycle,
      maxItemsPerSwap,
      swapCreditRate,
    },
  };
}

/**
 * Push computed bond ranks & unlocked rare stock directly into `state.shop` and `state.calendar`.
 */
export function syncBondEffects(state, cast) {
  const effects = computeBondEffects(state, cast);
  if (state.shop) {
    state.shop.bonds = {
      ...(state.shop.bonds || {}),
      ...effects.ranks,
    };
    state.shop.rareStockUnlocked = [...effects.shop.unlockedRareGoodIds];
    state.shop.bondEffects = effects.shop;
  }
  if (state.calendar) {
    const config = state.calendar.config || SIM_CONFIG;
    state.calendar.tier2Unlocked =
      state.calendar.cycle > 1 ||
      state.calendar.day >= config.tier2UnlockDay ||
      effects.dungeon.tier2EarlyUnlock;
    state.calendar.dungeonHints = effects.dungeon.hints;
  }
  return effects;
}

/**
 * Add trust to a Confidant, detect every rank threshold crossed, queue threshold scenes,
 * and synchronize downstream shop/dungeon/calendar effects.
 */
export function addTrust(state, cast, npcId, amount, { source = 'event' } = {}) {
  const character = getCharacter(cast, npcId);
  assertNonNegativeInt(amount, 'amount');
  const track = ensureBondState(state, cast);
  const thresholds = getThresholds(state);

  const trustBefore = state.trust[npcId] ?? 0;
  const rankBefore = getBondRank(trustBefore, thresholds);
  const activeTrack = state?.shop ? resolveActiveBusinessTrack(state.shop) : null;
  const bondGainMult = activeTrack ? (activeTrack.modifiers.bondGainMult ?? 1.0) : 1.0;
  if (!state.trustFraction) state.trustFraction = {};
  const exactGain = amount > 0 ? amount * bondGainMult : amount;
  const prevFrac = Number(state.trustFraction[npcId] ?? 0);
  const totalWithFrac = prevFrac + exactGain;
  const effectiveAmount = bondGainMult !== 1.0 && amount > 0
    ? Math.floor(totalWithFrac + 1e-9)
    : amount;
  if (bondGainMult !== 1.0 && amount > 0) {
    state.trustFraction[npcId] = Number(Math.max(0, totalWithFrac - effectiveAmount).toFixed(6));
  }
  const trustAfter = trustBefore + effectiveAmount;
  const rankAfter = getBondRank(trustAfter, thresholds);

  state.trust[npcId] = trustAfter;

  const rankUps = [];
  const triggeredScenes = [];

  for (let r = rankBefore + 1; r <= rankAfter; r++) {
    rankUps.push({ npcId, fromRank: r - 1, toRank: r, source });
    const scenes = getScenesForRank(character, r);
    for (const scene of scenes) {
      const alreadySeen = track.seenScenes.includes(scene.id);
      const alreadyPending = track.pendingScenes.some((p) => p.sceneId === scene.id);
      if (!alreadySeen && !alreadyPending) {
        const pending = {
          sceneId: scene.id,
          npcId,
          triggerRank: r,
          title: scene.title,
        };
        track.pendingScenes.push(pending);
        triggeredScenes.push(pending);
      }
    }
  }

  const effects = syncBondEffects(state, cast);

  return {
    npcId,
    trustBefore,
    trustAfter,
    rankBefore,
    rankAfter,
    rankUps,
    triggeredScenes,
    effects,
  };
}

/**
 * Visit a Confidant (`BOND` action): validates daily limit (via calendar when core NPC and
 * `consumeSlot: true`), handles optional gift bonus, grants micro-boon, adds trust, queues
 * any crossed threshold scenes, and syncs shop/dungeon effects.
 */
export function visitConfidant(
  state,
  cast,
  catalog,
  npcId,
  { gift = false, giftGoodId = null, giftCostCents = 4000, consumeSlot = false, autoAdvance = true } = {}
) {
  const character = getCharacter(cast, npcId);
  const track = ensureBondState(state, cast);

  // Capture cycle/day BEFORE consumeAction() so autoAdvance Dusk visits stamp the actual day visited.
  const visitCycle = state.calendar?.cycle ?? 1;
  const visitDay = state.calendar?.day ?? state.shop.day;
  const todayKey = `${visitCycle}:${visitDay}:${npcId}`;

  // Pre-validate daily limit and gift preconditions BEFORE consuming a slot or mutating stock/gold.
  if (consumeSlot && state.calendar && character.simStatus !== 'locked-vs-core') {
    if (track.microBoons.some((b) => b.todayKey === todayKey)) {
      throw new BondError('DAILY_BOND_LIMIT', `Day ${visitDay}: already visited ${npcId} today`);
    }
  }

  let giftGood = null;
  if (giftGoodId) {
    giftGood = getGood(catalog, giftGoodId);
    if ((state.shop.stock[giftGoodId] ?? 0) < 1) {
      throw new BondError('INSUFFICIENT_STOCK', `No "${giftGood.name}" in stock to gift to ${character.name}`, {
        npcId,
        goodId: giftGoodId,
      });
    }
  } else if (gift) {
    assertNonNegativeInt(giftCostCents, 'giftCostCents');
    if (state.shop.goldCents < giftCostCents) {
      throw new BondError(
        'INSUFFICIENT_GOLD',
        `Need ${giftCostCents} cents for gift to ${character.name}, only have ${state.shop.goldCents} cents`,
        { npcId, giftCostCents, availableCents: state.shop.goldCents }
      );
    }
  }

  if (consumeSlot && state.calendar) {
    if (character.simStatus === 'locked-vs-core') {
      consumeAction(state, { type: ACTION_TYPES.BOND, npc: npcId }, { autoAdvance });
    } else {
      // Expansion cast still spends 1 slot via REST marker + tracks daily visited list on bondTrack.
      consumeAction(state, { type: ACTION_TYPES.REST, expansionBondNpc: npcId }, { autoAdvance });
    }
  }

  let trustGain = 1;
  let giftApplied = null;

  if (giftGood) {
    removeStockUnit(
      state.shop,
      catalog,
      giftGood.id,
      1,
      `Gift to ${character.name}: ${giftGood.name}`
    );
    const isFavorite =
      character.favoriteGiftGoods.includes(giftGood.id) ||
      giftGood.tags.some((t) => character.favoriteGiftTags.includes(t));
    trustGain += isFavorite ? 2 : 1;
    giftApplied = { type: 'item', goodId: giftGood.id, favorite: isFavorite, bonusTrust: isFavorite ? 2 : 1 };
  } else if (gift) {
    if (giftCostCents > 0) {
      appendLedgerCash(state.shop, {
        type: 'BOND_GIFT',
        amountCents: -giftCostCents,
        customerId: npcId,
        note: `Gift purchased for ${character.name}`,
      });
    }
    trustGain += 1;
    giftApplied = { type: 'gold', costCents: giftCostCents, bonusTrust: 1 };
  }

  // Apply immediate micro-boon (no dead turns).
  const boon = character.microBoon || null;
  let microBoonResult = null;
  if (boon) {
    if (boon.type === 'stock_grant' && boon.goodId) {
      const qty = boon.qty ?? 1;
      addLootStock(
        state.shop,
        catalog,
        [{ goodId: boon.goodId, qty, unitCostCents: boon.unitCostCents ?? 0 }],
        { source: `bond:${npcId}`, note: `${character.name} micro-boon: +${qty}x ${boon.goodId}` }
      );
      if (npcId === 'orin') {
        track.flags.orin_next_delve_warning = true;
      }
      microBoonResult = { type: boon.type, goodId: boon.goodId, qty, note: boon.note };
    } else if (boon.type === 'gold_grant' && boon.amountCents) {
      appendLedgerCash(state.shop, {
        type: 'BOND_BOON',
        amountCents: boon.amountCents,
        customerId: npcId,
        note: `${character.name} micro-boon: referral fee`,
      });
      microBoonResult = { type: boon.type, amountCents: boon.amountCents, note: boon.note };
    } else if (boon.type === 'market_intel') {
      track.flags.sera_next_trend_preview = true;
      microBoonResult = { type: boon.type, revealNextTrend: true, note: boon.note };
    } else if (boon.type === 'delve_intel') {
      track.flags.tamsin_hazard_tip_ready = true;
      microBoonResult = { type: boon.type, hazardPreview: true, note: boon.note };
    } else if (boon.type === 'odd_lot_offer' && boon.featuredGoodId) {
      const good = getGood(catalog, boon.featuredGoodId);
      const priceCents = Math.round(good.baseCents * (boon.offerWholesaleRatio ?? 0.75));
      const offer = {
        source: npcId,
        goodId: good.id,
        name: good.name,
        priceCents,
        day: visitDay,
      };
      track.oddLotOffers.push(offer);
      microBoonResult = { type: boon.type, offer, note: boon.note };
    }
  }

  if (state.calendar) {
    track.microBoons.push({
      todayKey,
      npcId,
      boon: microBoonResult,
    });
  }

  const trustResult = addTrust(state, cast, npcId, trustGain, { source: 'visit' });

  return {
    ...trustResult,
    giftApplied,
    microBoon: microBoonResult,
  };
}

/**
 * List pending threshold scenes (optionally filtered to one Confidant).
 */
export function getPendingScenes(state, cast, npcId = null) {
  const track = ensureBondState(state, cast);
  return track.pendingScenes
    .filter((p) => (npcId ? p.npcId === npcId : true))
    .map((p) => ({
      ...p,
      scene: getScene(cast, p.sceneId),
    }));
}

/**
 * Play a choice in a pending threshold scene, applying exact ledger, stock, flag,
 * odd-lot, and trust effects. Prevents replaying already-seen scenes.
 */
export function playSceneChoice(state, cast, catalog, sceneId, choiceId) {
  const track = ensureBondState(state, cast);
  const scene = getScene(cast, sceneId);

  if (track.seenScenes.includes(sceneId)) {
    throw new BondError('SCENE_ALREADY_SEEN', `Scene "${sceneId}" has already been completed`, { sceneId });
  }

  const pendingIdx = track.pendingScenes.findIndex((p) => p.sceneId === sceneId);
  if (pendingIdx < 0) {
    throw new BondError(
      'SCENE_NOT_UNLOCKED',
      `Scene "${sceneId}" is not currently pending (requires rank ${scene.triggerRank} with ${scene.characterId})`,
      { sceneId, npcId: scene.characterId, triggerRank: scene.triggerRank }
    );
  }

  const choice = scene.choices.find((c) => c.id === choiceId);
  if (!choice) {
    throw new BondError('UNKNOWN_CHOICE', `Choice "${choiceId}" not found in scene "${sceneId}"`, {
      sceneId,
      choiceId,
    });
  }

  const effects = choice.effects || {};
  const stockRemovals = effects.stockRemove || [];

  // Pre-check stock removals and gold BEFORE mutating stock or ledger (atomic choice resolution).
  const simulatedStock = new Map();
  let missingRemoval = false;
  for (const rem of stockRemovals) {
    getGood(catalog, rem.goodId);
    const qty = rem.qty ?? 1;
    const avail = simulatedStock.has(rem.goodId)
      ? simulatedStock.get(rem.goodId)
      : (state.shop.stock[rem.goodId] ?? 0);
    if (avail < qty) {
      missingRemoval = true;
    } else {
      simulatedStock.set(rem.goodId, avail - qty);
    }
  }

  let appliedGoldDeltaCents = 0;
  if (missingRemoval && typeof effects.fallbackGoldDeltaCents === 'number') {
    appliedGoldDeltaCents = effects.fallbackGoldDeltaCents;
  } else if (typeof effects.goldDeltaCents === 'number') {
    appliedGoldDeltaCents = effects.goldDeltaCents;
  }

  if (appliedGoldDeltaCents < 0 && state.shop.goldCents < Math.abs(appliedGoldDeltaCents)) {
    throw new BondError(
      'INSUFFICIENT_GOLD',
      `Need ${Math.abs(appliedGoldDeltaCents)} cents for choice "${choice.label}", only have ${state.shop.goldCents} cents`,
      { sceneId, choiceId, requiredCents: Math.abs(appliedGoldDeltaCents), availableCents: state.shop.goldCents }
    );
  }

  for (const rem of stockRemovals) {
    removeStockUnit(
      state.shop,
      catalog,
      rem.goodId,
      rem.qty ?? 1,
      `Scene "${scene.title}" (${choice.id})`
    );
  }

  if (appliedGoldDeltaCents !== 0) {
    appendLedgerCash(state.shop, {
      type: 'BOND_SCENE',
      amountCents: appliedGoldDeltaCents,
      customerId: scene.characterId,
      note: `Scene "${scene.title}" (${choice.id})`,
    });
  }

  if (Array.isArray(effects.stockAdd) && effects.stockAdd.length > 0) {
    addLootStock(state.shop, catalog, effects.stockAdd, {
      source: `scene:${sceneId}`,
      note: `Scene "${scene.title}" (${choice.id})`,
    });
  }

  if (effects.flagsSet && typeof effects.flagsSet === 'object') {
    Object.assign(track.flags, effects.flagsSet);
  }

  if (effects.oddLotOffer) {
    getGood(catalog, effects.oddLotOffer.goodId);
    track.oddLotOffers.push({
      source: scene.characterId,
      sceneId,
      ...effects.oddLotOffer,
    });
  }

  // Mark scene complete BEFORE adding trustDelta (so chained rank-ups queue cleanly).
  track.pendingScenes.splice(pendingIdx, 1);
  track.seenScenes.push(sceneId);
  track.sceneHistory.push({
    sceneId,
    npcId: scene.characterId,
    choiceId,
    goldDeltaCents: appliedGoldDeltaCents,
    day: state.calendar?.day ?? state.shop.day,
  });

  const trustResults = [];
  for (const [npcId, delta] of Object.entries(effects.trustDelta || {})) {
    if (delta > 0) {
      trustResults.push(addTrust(state, cast, npcId, delta, { source: `scene:${sceneId}` }));
    }
  }

  const aggregated = syncBondEffects(state, cast);

  return {
    sceneId,
    npcId: scene.characterId,
    choiceId,
    goldDeltaCents: appliedGoldDeltaCents,
    usedFallbackGold: missingRemoval && typeof effects.fallbackGoldDeltaCents === 'number',
    trustResults,
    effects: aggregated,
  };
}

/**
 * Convenience accessor returning active dungeon hints granted by Confidant bonds & micro-boons.
 */
export function getDungeonHints(state, cast) {
  return computeBondEffects(state, cast).dungeon.hints;
}
