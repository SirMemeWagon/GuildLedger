// Dungeon delve access, pricing, hint projection, and deterministic execution.
// Consumes Confidant bond effects from src/bonds/ (and falls back cleanly to shop.bonds).

import { computeBondEffects } from '../bonds/track.mjs';
import { applyTrackModifiers, getBusinessTrack, loadBusinessTracks } from '../business/catalog.mjs';
import { getGood } from '../shop/catalog.mjs';

let _cachedBusinessTrackCatalog = null;
function getCachedBusinessTrackCatalog() {
  if (!_cachedBusinessTrackCatalog) {
    _cachedBusinessTrackCatalog = loadBusinessTracks();
  }
  return _cachedBusinessTrackCatalog;
}
import { addLootStock } from '../shop/counter.mjs';
import { consumeAction } from '../sim/calendar.mjs';
import { ACTION_TYPES, SIM_CONFIG } from '../sim/config.mjs';

export const DUNGEON_FLOORS = Object.freeze({
  1: Object.freeze({
    tier: 1,
    id: 'whispering-cellar',
    name: 'Whispering Cellar',
    unlockDay: 1,
    baseFeeCents: 6000,
    baseHazardChance: 0.15,
    safeLoot: Object.freeze(['herb-tonic', 'iron-dagger', 'copper-reliquary']),
    emergencyLoot: Object.freeze(['herb-tonic', 'iron-dagger']),
    pushGoodId: null,
  }),
  2: Object.freeze({
    tier: 2,
    id: 'sunken-vault',
    name: 'Sunken Vault',
    unlockDay: SIM_CONFIG.tier2UnlockDay,
    baseFeeCents: 15000,
    baseHazardChance: 0.25,
    safeLoot: Object.freeze(['sunbloom-elixir', 'warded-blade', 'copper-reliquary']),
    emergencyLoot: null,
    pushGoodId: 'moonstone-seal',
  }),
});

function appendDungeonLedger(shop, { type, amountCents, goodId = null, note }) {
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
    goodId,
    qty: 0,
    unitPriceCents: 0,
    totalCents: amountCents,
    cogsCents: 0,
    profitCents: 0,
    goldBeforeCents,
    goldAfterCents: shop.goldCents,
    customerId: 'guild-dungeon',
    note,
  };
  shop.ledger.push(record);
  return record;
}

function resolveDungeonEffects(state, cast) {
  if (cast) {
    return computeBondEffects(state, cast).dungeon;
  }
  const orinRank = state?.shop?.bonds?.orin ?? 0;
  return {
    tier1FeeCents: orinRank >= 1 ? 4000 : 6000,
    tier2FeeCents: orinRank >= 1 ? 11000 : 15000,
    tier2EarlyUnlock: orinRank >= 1,
    bonusLootItems: orinRank >= 2 ? 1 : 0,
    t1BonusGoodId: orinRank >= 2 ? 'herb-tonic' : null,
    t2BonusGoodId: orinRank >= 2 ? 'copper-reliquary' : null,
    hazardChanceMult: 1.0,
    hazardRecoveryRate: 0.0,
    pushRoom3BonusReliable: false,
    hints: Array.isArray(state?.calendar?.dungeonHints) ? state.calendar.dungeonHints : [],
  };
}

/**
 * Inspect floor unlock state, effective fee, hazard profile, bonus loot, and bond hints.
 */
export function getFloorAccess(state, tier, { cast = null } = {}) {
  const floor = DUNGEON_FLOORS[tier];
  if (!floor) {
    const err = new Error(`Unknown dungeon tier: ${String(tier)}`);
    err.code = 'UNKNOWN_FLOOR';
    throw err;
  }

  const fx = resolveDungeonEffects(state, cast);
  const day = state?.calendar?.day ?? state?.shop?.day ?? 1;
  const cycle = state?.calendar?.cycle ?? 1;

  const unlocked =
    tier === 1 || cycle > 1 || day >= floor.unlockDay || fx.tier2EarlyUnlock;
  const feeCents = tier === 2 ? fx.tier2FeeCents : fx.tier1FeeCents;
  const discountCents = Math.max(0, floor.baseFeeCents - feeCents);
  const hazardChance = Number((floor.baseHazardChance * fx.hazardChanceMult).toFixed(4));
  const bonusGoodId = tier === 2 ? fx.t2BonusGoodId : fx.t1BonusGoodId;
  const emergencyScavenge = tier === 1 && (state?.shop?.goldCents ?? 0) < feeCents;

  const trackId = state?.shop?.businessTrackId ?? state?.businessTrackId ?? null;
  let effectiveHazardChance = hazardChance;
  let effectiveBonusLootItems = fx.bonusLootItems;
  let effectiveRareFindDelta = 0;
  let effectiveRareFindChance = 0.15;
  let effectiveBonusGoodId = tier === 2 ? fx.t2BonusGoodId : fx.t1BonusGoodId;
  if (trackId) {
    const activeTrack = getBusinessTrack(getCachedBusinessTrackCatalog(), trackId);
    const modded = applyTrackModifiers(
      {
        delveHazard: hazardChance,
        delveLoot: fx.bonusLootItems,
        rareFindChance: 0.15,
      },
      activeTrack
    );
    effectiveHazardChance = modded.delveHazard;
    effectiveBonusLootItems = modded.delveLoot;
    effectiveRareFindDelta = activeTrack.modifiers.rareFindDelta ?? 0;
    effectiveRareFindChance = modded.rareFindChance;
    if (effectiveBonusLootItems > 0 && !effectiveBonusGoodId) {
      effectiveBonusGoodId = tier === 2 ? 'copper-reliquary' : 'herb-tonic';
    }
  }

  return {
    tier: floor.tier,
    id: floor.id,
    name: floor.name,
    unlocked,
    baseFeeCents: floor.baseFeeCents,
    feeCents: emergencyScavenge ? 0 : feeCents,
    discountCents,
    emergencyScavenge,
    hazardChance: effectiveHazardChance,
    hazardChanceMult: fx.hazardChanceMult,
    hazardRecoveryRate: fx.hazardRecoveryRate,
    bonusLootItems: effectiveBonusLootItems,
    rareFindDelta: effectiveRareFindDelta,
    rareFindChance: effectiveRareFindChance,
    bonusGoodId: effectiveBonusGoodId,
    pushGoodId: floor.pushGoodId,
    pushRoom3BonusReliable: fx.pushRoom3BonusReliable,
    hints: fx.hints.filter((h) => !h.tier || h.tier <= tier),
  };
}

/**
 * Preview a delve without mutating state.
 */
export function planDelve(state, tier, { cast = null, pushRoom3 = false } = {}) {
  const access = getFloorAccess(state, tier, { cast });
  const floor = DUNGEON_FLOORS[tier];
  const expectedGoodIds = [...floor.safeLoot];
  if (tier === 2 && pushRoom3 && floor.pushGoodId) {
    expectedGoodIds.push(floor.pushGoodId);
  }
  if (access.bonusLootItems > 0 && access.bonusGoodId) {
    for (let i = 0; i < access.bonusLootItems; i++) {
      expectedGoodIds.push(access.bonusGoodId);
    }
  }
  return {
    ...access,
    pushRoom3,
    expectedGoodIds,
  };
}

/**
 * Execute a delve run applying Confidant fee discounts, bonus loot items,
 * hazard mitigation / recovery payouts, and ledger reconciliation.
 *
 * When `hazard` is omitted/null and `rng` is supplied, rolls `rng() < activeAccess.hazardChance`.
 * Passing an explicit boolean `hazard` stays fully deterministic for backwards compatibility.
 */
export function executeDelve(
  state,
  catalog,
  tier,
  options = {}
) {
  const {
    cast = null,
    pushRoom3 = false,
    hazard = null,
    rng = null,
    consumeSlot = false,
    autoAdvance = true,
    combatMode = 'avoid',
    bodyguard = null,
  } = options;
  if (!['avoid', 'fight', 'bodyguard'].includes(combatMode)) {
    const err = new Error(`Unknown combatMode: ${String(combatMode)}`);
    err.code = 'INVALID_COMBAT_MODE';
    throw err;
  }

  let activeBodyguard = null;
  if (combatMode === 'bodyguard') {
    const liveContract = state?.dungeonBodyguard ?? null;
    if (!liveContract || liveContract.consumed) {
      const err = new Error('combatMode "bodyguard" requires an active, unconsumed paid contract on state');
      err.code = 'BODYGUARD_REQUIRED';
      throw err;
    }
    if (bodyguard && bodyguard.contractId && bodyguard.contractId !== liveContract.contractId) {
      const err = new Error('Supplied bodyguard contract does not match the active paid contract on state');
      err.code = 'BODYGUARD_CONTRACT_MISMATCH';
      throw err;
    }
    if (
      typeof liveContract.contractId !== 'string' ||
      liveContract.contractId.length === 0 ||
      typeof liveContract.ledgerEntryId !== 'string' ||
      liveContract.ledgerEntryId.length === 0
    ) {
      const err = new Error('Bodyguard contract must include both contractId and ledgerEntryId');
      err.code = 'BODYGUARD_UNPAID';
      throw err;
    }
    if (Array.isArray(state?.consumedBodyguardContracts) && state.consumedBodyguardContracts.includes(liveContract.contractId)) {
      const err = new Error('Bodyguard contract has already been consumed');
      err.code = 'BODYGUARD_CONTRACT_CONSUMED';
      throw err;
    }
    if (Array.isArray(state?.consumedBodyguardPayments) && state.consumedBodyguardPayments.includes(liveContract.ledgerEntryId)) {
      const err = new Error('Bodyguard payment ledger entry has already been consumed');
      err.code = 'BODYGUARD_PAYMENT_REUSED';
      throw err;
    }
    if (!Array.isArray(state?.shop?.ledger)) {
      const err = new Error('Bodyguard contract requires a shop ledger with a matching paid BODYGUARD_FEE entry');
      err.code = 'BODYGUARD_UNPAID';
      throw err;
    }
    const paidEntry = state.shop.ledger.find(
      (e) =>
        e.id === liveContract.ledgerEntryId &&
        e.type === 'BODYGUARD_FEE' &&
        e.contractId === liveContract.contractId &&
        e.customerId === liveContract.id &&
        e.totalCents === -(liveContract.feeCents) &&
        e.totalCents < 0
    );
    if (!paidEntry) {
      const err = new Error('Bodyguard contract has no matching paid BODYGUARD_FEE ledger entry');
      err.code = 'BODYGUARD_UNPAID';
      throw err;
    }
    // Always resolve stats from the live contract stored on state (never a caller copy).
    activeBodyguard = liveContract;
  }

  const access = getFloorAccess(state, tier, { cast });
  if (!access.unlocked) {
    const err = new Error(`Dungeon tier ${tier} (${access.name}) is locked`);
    err.code = 'TIER_LOCKED';
    throw err;
  }

  let effectiveTier = tier;
  let activeAccess = access;
  if (tier === 2 && state.shop.goldCents < access.feeCents) {
    // Fallback to Tier 1 prevents soft-locking when gold is short.
    effectiveTier = 1;
    activeAccess = getFloorAccess(state, 1, { cast });
  }

  if (consumeSlot && state.calendar) {
    consumeAction(state, { type: ACTION_TYPES.DELVE, tier: effectiveTier }, { autoAdvance });
  }

  const floor = DUNGEON_FLOORS[effectiveTier];
  const feeChargedCents = activeAccess.emergencyScavenge ? 0 : activeAccess.feeCents;
  if (feeChargedCents > 0) {
    appendDungeonLedger(state.shop, {
      type: 'DELVE_FEE',
      amountCents: -feeChargedCents,
      note: `${floor.name} entry fee${activeAccess.discountCents > 0 ? ' (bond discount)' : ''}`,
    });
  }

  // Optional combat adjusts effective hazard chance and rare resource access.
  // Peaceful pushing deeper (avoid + pushRoom3 on Tier 2) adds real risk (+0.15 hazard).
  let effectiveHazardChance = activeAccess.hazardChance;
  let effectiveRecoveryRate = activeAccess.hazardRecoveryRate;
  if (combatMode === 'fight') {
    effectiveHazardChance = Math.min(0.95, Number((effectiveHazardChance * 1.35).toFixed(4)));
  } else if (combatMode === 'bodyguard' && activeBodyguard) {
    effectiveHazardChance = Number((effectiveHazardChance * activeBodyguard.hazardChanceMult).toFixed(4));
    effectiveRecoveryRate = Math.max(effectiveRecoveryRate, activeBodyguard.recoveryFloor ?? 0);
  } else if (combatMode === 'avoid' && effectiveTier === 2 && pushRoom3 && floor.pushGoodId && !activeAccess.pushRoom3BonusReliable) {
    effectiveHazardChance = Math.min(0.95, Number((effectiveHazardChance + 0.15).toFixed(4)));
  }

  const hazardRolled = hazard === null || hazard === undefined;
  const hazardTriggered = hazardRolled
    ? (typeof rng === 'function' ? rng() < effectiveHazardChance : false)
    : Boolean(hazard);

  const lootIds = activeAccess.emergencyScavenge
    ? [...floor.emergencyLoot]
    : [...floor.safeLoot];
  const safeLootCount = lootIds.length;

  // Under live RNG, do not double-penalize pushRoom3 by suppressing moonstone-seal
  // AND dropping a safe-haul item on the same hazard roll. Instead, peaceful pushing
  // incurs a real hazard increase (+0.15 above) and a rare drop roll unless Tamsin's
  // pushRoom3BonusReliable bond perk secures it. Explicit deterministic `hazard: true`
  // without `rng` keeps legacy suppression for backwards compatibility.
  const suppressPushOnHazard =
    hazardTriggered && !hazardRolled && !activeAccess.pushRoom3BonusReliable && combatMode !== 'bodyguard';
  let rareLootObtained = false;
  if (
    effectiveTier === 2 &&
    pushRoom3 &&
    floor.pushGoodId &&
    !suppressPushOnHazard
  ) {
    const peacefulPushRolled =
      combatMode === 'avoid' && hazardRolled && typeof rng === 'function' && !activeAccess.pushRoom3BonusReliable;
    const pushSucceeded = peacefulPushRolled
      ? rng() < Math.min(1, Math.max(0, 0.5 + (activeAccess.rareFindDelta ?? 0)))
      : true;
    if (pushSucceeded) {
      lootIds.push(floor.pushGoodId);
      rareLootObtained = true;
    }
  } else if (
    !activeAccess.emergencyScavenge &&
    effectiveTier === 2 &&
    floor.pushGoodId &&
    !rareLootObtained
  ) {
    if (combatMode === 'bodyguard' && activeBodyguard) {
      const effectiveRareChance = Math.min(
        1,
        Math.max(0, (activeBodyguard.rareBonusChance ?? 0) + (activeAccess.rareFindDelta ?? 0))
      );
      const wonRare = activeBodyguard.guaranteesRare
        ? true
        : (typeof rng === 'function' ? rng() < effectiveRareChance : false);
      if (wonRare) {
        lootIds.push(floor.pushGoodId);
        rareLootObtained = true;
      }
    } else if (combatMode === 'fight') {
      const effectiveRareChance = Math.min(
        1,
        Math.max(0, 0.35 + (activeAccess.rareFindDelta ?? 0))
      );
      const wonRare = typeof rng === 'function' ? rng() < effectiveRareChance : !hazardTriggered;
      if (wonRare) {
        lootIds.push(floor.pushGoodId);
        rareLootObtained = true;
      }
    }
  }

  if (!activeAccess.emergencyScavenge && activeAccess.bonusLootItems > 0 && activeAccess.bonusGoodId) {
    for (let i = 0; i < activeAccess.bonusLootItems; i++) {
      lootIds.push(activeAccess.bonusGoodId);
    }
  }

  let droppedGoodId = null;
  let recoveryCents = 0;
  if (hazardTriggered && lootIds.length > 1) {
    // Under live RNG, pick uniformly from safe-haul items instead of hardcoded index 1
    // (which previously always wiped T2's highest-value safe item: warded-blade 185g).
    const dropIndex =
      hazardRolled && typeof rng === 'function' && safeLootCount > 0
        ? Math.floor(rng() * Math.min(safeLootCount, lootIds.length))
        : 1;
    droppedGoodId = lootIds.splice(dropIndex, 1)[0];
    if (effectiveRecoveryRate > 0) {
      const droppedGood = getGood(catalog, droppedGoodId);
      recoveryCents = Math.floor(droppedGood.baseCents * effectiveRecoveryRate);
      if (recoveryCents > 0) {
        appendDungeonLedger(state.shop, {
          type: 'DELVE_RECOVERY',
          amountCents: recoveryCents,
          goodId: droppedGoodId,
          note: `Hazard salvage recovery: ${droppedGood.name} (${Math.round(effectiveRecoveryRate * 100)}%)`,
        });
      }
    }
  }

  if (combatMode === 'bodyguard' && activeBodyguard) {
    activeBodyguard.consumed = true;
    if (!Array.isArray(state.consumedBodyguardContracts)) {
      state.consumedBodyguardContracts = [];
    }
    state.consumedBodyguardContracts.push(activeBodyguard.contractId);
    if (!Array.isArray(state.consumedBodyguardPayments)) {
      state.consumedBodyguardPayments = [];
    }
    state.consumedBodyguardPayments.push(activeBodyguard.ledgerEntryId);
    state.dungeonBodyguard = null;
  }

  const lootItems = lootIds.map((goodId) => ({ goodId, qty: 1, unitCostCents: 0 }));
  addLootStock(state.shop, catalog, lootItems, {
    source: `delve:t${effectiveTier}`,
    note: `${floor.name} haul${hazardTriggered ? ' (hazard)' : ''}`,
  });

  const lootBaseCents = lootIds.reduce((sum, gid) => sum + getGood(catalog, gid).baseCents, 0);

  return {
    requestedTier: tier,
    tier: effectiveTier,
    fellBackToTier1: effectiveTier !== tier,
    floorName: floor.name,
    feeChargedCents,
    discountCents: activeAccess.discountCents,
    emergencyScavenge: activeAccess.emergencyScavenge,
    combatMode,
    combatResolvedBy: combatMode === 'bodyguard' ? activeBodyguard.id : (combatMode === 'fight' ? 'player' : 'none'),
    bodyguardId: activeBodyguard ? activeBodyguard.id : null,
    rareLootObtained,
    hazard: hazardTriggered,
    hazardRolled,
    hazardChance: effectiveHazardChance,
    droppedGoodId,
    recoveryCents,
    lootGoodIds: lootIds,
    lootBaseCents,
    hints: activeAccess.hints,
  };
}
