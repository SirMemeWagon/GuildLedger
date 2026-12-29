// Core Shop Counter & Gold Ledger state machine for Guild Ledger.
// Uses plain JSON-serializable state so Ivo's day loop, Sable's dungeon delves,
// and Confidant scenes can all share the same state safely.

import { computeWholesaleUnitCents, getGood } from './catalog.mjs';
import { applyTrackModifiers, getBusinessTrack, loadBusinessTracks } from '../business/catalog.mjs';
import { loadMagicConfig } from '../magic/catalog.mjs';
import { aggregateCharmModifiers, castShopCharm } from '../magic/engine.mjs';

let _cachedMagicConfig = null;
function getCachedMagicConfig() {
  if (!_cachedMagicConfig) {
    _cachedMagicConfig = loadMagicConfig();
  }
  return _cachedMagicConfig;
}

export function createEmptyMagicState() {
  return {
    castsToday: 0,
    activeCharms: [],
    activeModifiers: {
      acceptBonus: 0,
      valuationBonus: 0,
      visitorDelta: 0,
      quirksCount: 0,
      omenTriggered: false,
    },
    quirksToday: [],
  };
}

export function resetDailyShopMagic(state) {
  state.magic = createEmptyMagicState();
  return state.magic;
}

/**
 * Cast a mundane shop charm inside the active shop state.
 * Tracks daily repeat casts for fatigue, aggregates active modifiers, and surfaces quirks/omens.
 */
export function castCharmInShop(
  state,
  charmId,
  { magicConfig = null, rng = Math.random, tidePressure = 0, enchantedTrack = null } = {}
) {
  if (!state.magic) {
    state.magic = createEmptyMagicState();
  }
  const config = magicConfig ?? getCachedMagicConfig();
  const isEnchanted = enchantedTrack ?? state.businessTrackId === 'enchanting';
  const result = castShopCharm(config, charmId, {
    rng,
    castsToday: state.magic.castsToday,
    tidePressure,
    enchantedTrack: isEnchanted,
  });

  state.magic.castsToday += 1;
  state.magic.activeCharms.push(result);
  state.magic.activeModifiers = aggregateCharmModifiers(state.magic.activeCharms);
  if (result.outcome === 'quirk' && result.quirk) {
    state.magic.quirksToday.push({
      charmId: result.charmId,
      charmName: result.charmName,
      quirkId: result.quirk.id,
      quirkName: result.quirk.name,
      severity: result.quirk.severity,
      description: result.quirk.description,
      omenTriggered: result.omenTriggered,
    });
  }
  return result;
}

let _cachedBusinessTrackCatalog = null;
function getCachedBusinessTrackCatalog() {
  if (!_cachedBusinessTrackCatalog) {
    _cachedBusinessTrackCatalog = loadBusinessTracks();
  }
  return _cachedBusinessTrackCatalog;
}

export function resolveActiveBusinessTrack(state, context = {}) {
  if (context.track) return context.track;
  const trackId = context.businessTrackId ?? state?.businessTrackId ?? null;
  if (!trackId) return null;
  const trackCatalog = context.businessTracks ?? getCachedBusinessTrackCatalog();
  return getBusinessTrack(trackCatalog, trackId);
}
import { computeMarketValueCents, decideCustomerPurchase } from './demand.mjs';
import {
  applyMultiplierCents,
  assertCents,
  assertNonNegativeInt,
  assertPositiveInt,
  fromCents,
} from './money.mjs';

export class ShopError extends Error {
  constructor(code, message, details = {}) {
    super(message);
    this.name = 'ShopError';
    this.code = code;
    this.details = details;
  }
}

function getOrCreateCostBasis(state, goodId) {
  if (!state.costBasis[goodId]) {
    state.costBasis[goodId] = { totalCostCents: 0, qty: 0 };
  }
  return state.costBasis[goodId];
}

function appendLedgerEntry(state, entry) {
  const seq = state.ledger.length + 1;
  const record = {
    id: `tx-${String(seq).padStart(4, '0')}`,
    seq,
    day: state.day,
    slot: state.slot,
    ...entry,
  };
  state.ledger.push(record);
  return record;
}

/**
 * Create a fresh, JSON-serializable shop counter state.
 * `startingStock` maps goodId -> quantity (e.g. `{ 'herb-tonic': 2, 'iron-dagger': 2 }`).
 * Opening inventory is valued at wholesale cost basis if `startingStockCostBasis` is 'wholesale',
 * or 0 (inherited shop stock) if 'zero' (default).
 */
export function createShopState({
  catalog,
  startingGoldCents = 30000,
  startingStock = {},
  startingPrices = {},
  startingStockCostBasis = 'zero',
  day = 1,
  slot = 'Daylight',
  trend = null,
  bonds = { orin: 0, sera: 0, bram: 0 },
} = {}) {
  if (!catalog || !catalog.goodsById) {
    throw new TypeError('createShopState requires a validated goods catalog');
  }
  assertNonNegativeInt(startingGoldCents, 'startingGoldCents');
  assertPositiveInt(day, 'day');

  const stock = {};
  const prices = {};
  const costBasis = {};

  for (const good of catalog.goods) {
    const qty = startingStock[good.id] ?? 0;
    assertNonNegativeInt(qty, `startingStock[${good.id}]`);
    stock[good.id] = qty;

    if (startingPrices[good.id] !== undefined) {
      assertPositiveInt(startingPrices[good.id], `startingPrices[${good.id}]`);
      prices[good.id] = startingPrices[good.id];
    } else {
      prices[good.id] = applyMultiplierCents(good.baseCents, good.suggestedRetailRatio);
    }

    if (qty > 0 && startingStockCostBasis === 'wholesale') {
      const unitCost = computeWholesaleUnitCents(good, catalog, { bramRank: 0 });
      costBasis[good.id] = { totalCostCents: unitCost * qty, qty };
    } else {
      costBasis[good.id] = { totalCostCents: 0, qty };
    }
  }

  for (const goodId of Object.keys(startingStock)) {
    getGood(catalog, goodId);
  }
  for (const goodId of Object.keys(startingPrices)) {
    getGood(catalog, goodId);
  }

  return {
    day,
    slot,
    trend,
    startingGoldCents,
    goldCents: startingGoldCents,
    stock,
    prices,
    costBasis,
    bonds: { orin: bonds.orin ?? 0, sera: bonds.sera ?? 0, bram: bonds.bram ?? 0 },
    rareStockUnlocked: [],
    enforceRareStockGating: false,
    countersToday: 0,
    magic: createEmptyMagicState(),
    ledger: [],
    metrics: {
      grossRevenueCents: 0,
      wholesaleSpendCents: 0,
      totalCogsCents: 0,
      grossProfitCents: 0,
      unitsSold: 0,
      unitsBought: 0,
      customersServed: 0,
      customersWalkedAway: 0,
    },
  };
}

/**
 * Buy wholesale stock for a good. Deducts exact integer cents from goldCents,
 * increases stock, updates weighted-average cost basis, and records a ledger entry.
 * Atomic: throws ShopError without mutating state if gold is insufficient or input invalid.
 */
export function buyStock(state, catalog, goodId, qty, context = {}) {
  const good = getGood(catalog, goodId);
  assertPositiveInt(qty, 'qty');

  if (
    state.enforceRareStockGating &&
    good.rarity === 'rare' &&
    !(Array.isArray(state.rareStockUnlocked) && state.rareStockUnlocked.includes(good.id))
  ) {
    throw new ShopError(
      'RARE_STOCK_LOCKED',
      `Rare good "${good.name}" requires a Confidant bond unlock before wholesale purchase`,
      { goodId: good.id, rarity: good.rarity }
    );
  }

  const bramRank = context.bramRank ?? state.bonds?.bram ?? 0;
  let effectiveWholesaleRatio = context.wholesaleRatio;
  if (effectiveWholesaleRatio === undefined) {
    const activeTrack = resolveActiveBusinessTrack(state, context);
    if (activeTrack) {
      const itemRatio = good.wholesaleRatio ?? catalog.defaultWholesaleRatio;
      const baseRatio =
        bramRank >= 1
          ? Math.min(itemRatio, catalog.bramR1WholesaleRatio)
          : itemRatio;
      effectiveWholesaleRatio = applyTrackModifiers(
        { wholesaleRatio: baseRatio, category: good.category },
        activeTrack
      ).wholesaleRatio;
    }
  }
  const unitCostCents = computeWholesaleUnitCents(good, catalog, {
    wholesaleRatio: effectiveWholesaleRatio,
    bramRank,
  });
  const totalCostCents = unitCostCents * qty;

  if (state.goldCents < totalCostCents) {
    throw new ShopError(
      'INSUFFICIENT_GOLD',
      `Need ${totalCostCents} cents to buy ${qty}x ${good.name}, only have ${state.goldCents} cents`,
      { goodId, qty, unitCostCents, totalCostCents, availableCents: state.goldCents }
    );
  }

  const goldBeforeCents = state.goldCents;
  state.goldCents -= totalCostCents;
  state.stock[goodId] = (state.stock[goodId] ?? 0) + qty;

  const basis = getOrCreateCostBasis(state, goodId);
  basis.totalCostCents += totalCostCents;
  basis.qty += qty;

  state.metrics.wholesaleSpendCents += totalCostCents;
  state.metrics.unitsBought += qty;

  const entry = appendLedgerEntry(state, {
    type: 'WHOLESALE_BUY',
    goodId,
    qty,
    unitPriceCents: unitCostCents,
    totalCents: -totalCostCents,
    cogsCents: 0,
    profitCents: 0,
    goldBeforeCents,
    goldAfterCents: state.goldCents,
    customerId: null,
    note: context.note || `Wholesale purchase: ${qty}x ${good.name}`,
  });

  return { goodId, qty, unitCostCents, totalCostCents, goldAfterCents: state.goldCents, stockAfter: state.stock[goodId], ledgerEntry: entry };
}

/**
 * Add stock acquired from dungeon delves, gifts, or scripted events.
 * Defaults to 0 cost basis so revenue from loot sales counts fully as profit.
 */
export function addLootStock(state, catalog, items, context = {}) {
  if (!Array.isArray(items)) {
    throw new TypeError('addLootStock items must be an array of { goodId, qty, unitCostCents? }');
  }
  const added = [];
  for (const item of items) {
    const good = getGood(catalog, item.goodId);
    const qty = item.qty ?? 1;
    assertPositiveInt(qty, `loot[${item.goodId}].qty`);
    const unitCostCents = item.unitCostCents ?? 0;
    assertNonNegativeInt(unitCostCents, `loot[${item.goodId}].unitCostCents`);

    state.stock[good.id] = (state.stock[good.id] ?? 0) + qty;
    const basis = getOrCreateCostBasis(state, good.id);
    basis.totalCostCents += unitCostCents * qty;
    basis.qty += qty;

    const entry = appendLedgerEntry(state, {
      type: 'STOCK_ADJUST',
      goodId: good.id,
      qty,
      unitPriceCents: unitCostCents,
      totalCents: 0,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents: state.goldCents,
      goldAfterCents: state.goldCents,
      customerId: null,
      note: context.note || `Added ${qty}x ${good.name} (${context.source || 'loot'})`,
    });
    added.push({ goodId: good.id, qty, stockAfter: state.stock[good.id], ledgerEntry: entry });
  }
  return added;
}

/**
 * Set the shelf price for a good in exact integer cents.
 */
export function setPrice(state, catalog, goodId, priceCents) {
  getGood(catalog, goodId);
  assertPositiveInt(priceCents, 'priceCents');
  const previousCents = state.prices[goodId] ?? null;
  state.prices[goodId] = priceCents;
  return { goodId, previousCents, priceCents };
}

/**
 * Set the shelf price for a good from a multiplier against base or trend-adjusted market value.
 */
export function setPriceFromMultiplier(state, catalog, goodId, multiplier, context = {}) {
  const good = getGood(catalog, goodId);
  const useMarketValue = context.useMarketValue ?? true;
  const activeTrack = resolveActiveBusinessTrack(state, context);
  const referenceCents = useMarketValue
    ? computeMarketValueCents(good, {
        trend: context.trend ?? state.trend,
        seraRank: context.seraRank ?? state.bonds?.sera ?? 0,
        track: activeTrack,
      })
    : good.baseCents;
  const priceCents = applyMultiplierCents(referenceCents, multiplier);
  return setPrice(state, catalog, goodId, priceCents);
}

/**
 * Set the shelf price using one of the catalog's named stances ('fair' | 'standard' | 'bold').
 */
export function setPriceStance(state, catalog, goodId, stanceKey, context = {}) {
  const stance = catalog.pricingStances[stanceKey];
  if (!stance) {
    throw new ShopError('UNKNOWN_STANCE', `Unknown pricing stance: "${stanceKey}"`, { stanceKey });
  }
  return setPriceFromMultiplier(state, catalog, goodId, stance.mult, context);
}

function consumeStockAndComputeCogs(state, goodId, qty) {
  const available = state.stock[goodId] ?? 0;
  if (qty > available) {
    throw new ShopError(
      'OUT_OF_STOCK',
      `Cannot sell ${qty}x ${goodId}, only ${available} in stock`,
      { goodId, requested: qty, available }
    );
  }
  const basis = getOrCreateCostBasis(state, goodId);
  let cogsCents = 0;
  if (basis.qty > 0 && basis.totalCostCents > 0) {
    if (qty === basis.qty) {
      cogsCents = basis.totalCostCents;
    } else {
      cogsCents = Math.round((basis.totalCostCents * qty) / basis.qty);
    }
    basis.totalCostCents = Math.max(0, basis.totalCostCents - cogsCents);
    basis.qty = Math.max(0, basis.qty - qty);
  } else {
    basis.qty = Math.max(0, basis.qty - qty);
  }

  state.stock[goodId] = available - qty;
  return cogsCents;
}

/**
 * Settle an explicit basket of goods directly at shelf prices (or per-line overrides).
 * Ideal for deterministic POS checkout, exact basket accounting tests, and guaranteed sales.
 * Atomic when `allowPartial` is false: validates stock and prices for every line before mutating state.
 */
export function serveBasket(state, catalog, basket, context = {}) {
  if (!Array.isArray(basket) || basket.length === 0) {
    throw new TypeError('serveBasket requires a non-empty array of line items');
  }

  const customerId = context.customerId ?? null;
  const allowPartial = context.allowPartial ?? false;
  const trend = context.trend ?? state.trend;
  const seraRank = context.seraRank ?? state.bonds?.sera ?? 0;
  const activeTrack = resolveActiveBusinessTrack(state, context);
  const magicModifiers = context.magic ?? state.magic?.activeModifiers ?? null;

  // Validate total requested quantities per good upfront for atomicity.
  const plannedQtyByGood = new Map();
  const normalizedLines = basket.map((line, index) => {
    const good = getGood(catalog, line.goodId);
    const qty = line.qty ?? 1;
    assertPositiveInt(qty, `basket[${index}].qty`);
    const unitPriceCents = line.unitPriceCents ?? state.prices[good.id];
    assertPositiveInt(unitPriceCents, `basket[${index}].unitPriceCents`);
    const discountCents = line.discountCents ?? 0;
    assertNonNegativeInt(discountCents, `basket[${index}].discountCents`);
    const available = state.stock[good.id] ?? 0;
    const alreadyPlanned = plannedQtyByGood.get(good.id) ?? 0;
    const remaining = Math.max(0, available - alreadyPlanned);

    if (!allowPartial && qty > remaining) {
      throw new ShopError(
        'OUT_OF_STOCK',
        `Basket requests ${qty}x ${good.name} (total ${alreadyPlanned + qty}), only ${available} in stock`,
        { goodId: good.id, requested: alreadyPlanned + qty, available }
      );
    }

    const sellQty = allowPartial ? Math.min(qty, remaining) : qty;
    const grossLineCents = unitPriceCents * sellQty;
    if (sellQty > 0 && discountCents > grossLineCents) {
      throw new ShopError(
        'INVALID_DISCOUNT',
        `Discount ${discountCents} exceeds line gross ${grossLineCents} for ${good.name}`,
        { goodId: good.id, discountCents, grossLineCents }
      );
    }
    plannedQtyByGood.set(good.id, alreadyPlanned + sellQty);
    return { good, requestedQty: qty, sellQty, unitPriceCents, discountCents, grossLineCents, line };
  });

  let revenueCents = 0;
  let cogsCents = 0;
  let profitCents = 0;
  let unitsSold = 0;
  const lines = [];

  for (const item of normalizedLines) {
    if (item.sellQty === 0) {
      lines.push({
        goodId: item.good.id,
        name: item.good.name,
        requestedQty: item.requestedQty,
        soldQty: 0,
        unitPriceCents: item.unitPriceCents,
        discountCents: 0,
        lineTotalCents: 0,
        cogsCents: 0,
        profitCents: 0,
        status: 'out_of_stock',
      });
      continue;
    }

    const lineTotalCents = item.grossLineCents - item.discountCents;
    const lineCogsCents = consumeStockAndComputeCogs(state, item.good.id, item.sellQty);
    const lineProfitCents = lineTotalCents - lineCogsCents;
    const activeTrack = resolveActiveBusinessTrack(state, context);
    const marketValueCents = computeMarketValueCents(item.good, {
      trend,
      seraRank,
      track: activeTrack,
      magic: magicModifiers,
    });

    const goldBeforeCents = state.goldCents;
    state.goldCents += lineTotalCents;

    state.metrics.grossRevenueCents += lineTotalCents;
    state.metrics.totalCogsCents += lineCogsCents;
    state.metrics.grossProfitCents += lineProfitCents;
    state.metrics.unitsSold += item.sellQty;

    const ledgerEntry = appendLedgerEntry(state, {
      type: 'SALE',
      goodId: item.good.id,
      qty: -item.sellQty,
      unitPriceCents: item.unitPriceCents,
      discountCents: item.discountCents,
      marketValueCents,
      totalCents: lineTotalCents,
      cogsCents: lineCogsCents,
      profitCents: lineProfitCents,
      goldBeforeCents,
      goldAfterCents: state.goldCents,
      customerId,
      note: context.note || `Sold ${item.sellQty}x ${item.good.name}`,
    });

    revenueCents += lineTotalCents;
    cogsCents += lineCogsCents;
    profitCents += lineProfitCents;
    unitsSold += item.sellQty;

    lines.push({
      goodId: item.good.id,
      name: item.good.name,
      requestedQty: item.requestedQty,
      soldQty: item.sellQty,
      unitPriceCents: item.unitPriceCents,
      discountCents: item.discountCents,
      marketValueCents,
      lineTotalCents,
      cogsCents: lineCogsCents,
      profitCents: lineProfitCents,
      status: item.sellQty === item.requestedQty ? 'sold' : 'partial',
      ledgerEntryId: ledgerEntry.id,
    });
  }

  if (unitsSold > 0) {
    state.metrics.customersServed += 1;
  }

  return {
    customerId,
    unitsSold,
    revenueCents,
    cogsCents,
    profitCents,
    goldAfterCents: state.goldCents,
    lines,
  };
}

/**
 * Serve a single customer with demand curve evaluation, stock checks, and budget cap.
 * Customer shape:
 * {
 *   id: 'cust-1',
 *   name: 'Hanna the Herbalist',
 *   budgetCents?: 50000,
 *   favoriteCategory?: 'apothecary',
 *   favoritePriceBonus?: 1.1,
 *   priceTolerance?: 1.0,
 *   maxPayMultiplier?: 1.25,
 *   items: [{ goodId: 'herb-tonic', qty: 2, roll?: 0.3 }]
 * }
 */
export function serveCustomer(state, catalog, customer, context = {}) {
  if (!customer || typeof customer !== 'object') {
    throw new TypeError('serveCustomer requires a customer object');
  }
  const requestedItems = Array.isArray(customer.items)
    ? customer.items
    : customer.goodId
      ? [{ goodId: customer.goodId, qty: customer.qty ?? 1, roll: customer.roll }]
      : [];
  if (requestedItems.length === 0) {
    throw new TypeError('Customer must request at least one item');
  }

  const trend = context.trend ?? state.trend;
  const seraRank = context.seraRank ?? state.bonds?.sera ?? 0;
  const activeTrack = resolveActiveBusinessTrack(state, context);
  const magicModifiers = context.magic ?? state.magic?.activeModifiers ?? null;
  let remainingBudget =
    customer.budgetCents !== undefined ? assertNonNegativeInt(customer.budgetCents, 'customer.budgetCents') : Infinity;

  const decisions = [];
  const acceptedBasket = [];
  const reservedByGood = new Map();

  for (const req of requestedItems) {
    const good = getGood(catalog, req.goodId);
    const desiredQty = req.qty ?? 1;
    assertPositiveInt(desiredQty, `customer.items[${req.goodId}].qty`);
    const alreadyReserved = reservedByGood.get(good.id) ?? 0;
    const available = Math.max(0, (state.stock[good.id] ?? 0) - alreadyReserved);
    const unitPriceCents = req.unitPriceCents ?? state.prices[good.id];
    assertPositiveInt(unitPriceCents, `price[${good.id}]`);

    if (available <= 0) {
      decisions.push({
        goodId: good.id,
        name: good.name,
        desiredQty,
        soldQty: 0,
        unitPriceCents,
        buys: false,
        reason: 'out_of_stock',
      });
      continue;
    }

    const fillableQty = Math.min(desiredQty, available);
    const roll = req.roll ?? (typeof context.rng === 'function' ? context.rng() : undefined);
    const decision = decideCustomerPurchase(good, unitPriceCents, fillableQty, customer, {
      trend,
      seraRank,
      roll,
      track: activeTrack,
      magic: magicModifiers,
    });

    if (!decision.buys) {
      decisions.push({
        goodId: good.id,
        name: good.name,
        desiredQty,
        soldQty: 0,
        ...decision,
      });
      continue;
    }

    const affordableQty = Number.isFinite(remainingBudget)
      ? Math.min(fillableQty, Math.floor(remainingBudget / unitPriceCents))
      : fillableQty;

    if (affordableQty <= 0) {
      decisions.push({
        goodId: good.id,
        name: good.name,
        desiredQty,
        soldQty: 0,
        ...decision,
        buys: false,
        quantity: 0,
        totalCents: 0,
        reason: 'insufficient_budget',
      });
      continue;
    }

    const lineTotalCents = affordableQty * unitPriceCents;
    remainingBudget -= lineTotalCents;
    reservedByGood.set(good.id, alreadyReserved + affordableQty);
    acceptedBasket.push({ goodId: good.id, qty: affordableQty, unitPriceCents });
    decisions.push({
      goodId: good.id,
      name: good.name,
      desiredQty,
      soldQty: affordableQty,
      ...decision,
      quantity: affordableQty,
      totalCents: lineTotalCents,
      reason: affordableQty < desiredQty ? 'accepted_partial' : 'accepted',
    });
  }

  if (acceptedBasket.length === 0) {
    state.metrics.customersWalkedAway += 1;
    return {
      customerId: customer.id ?? null,
      customerName: customer.name ?? 'Customer',
      purchased: false,
      unitsSold: 0,
      revenueCents: 0,
      cogsCents: 0,
      profitCents: 0,
      goldAfterCents: state.goldCents,
      decisions,
      receipt: null,
    };
  }

  const receipt = serveBasket(state, catalog, acceptedBasket, {
    customerId: customer.id ?? null,
    trend,
    seraRank,
    track: activeTrack,
    magic: magicModifiers,
    note: context.note || `Sale to ${customer.name || customer.id || 'Customer'}`,
  });

  return {
    customerId: customer.id ?? null,
    customerName: customer.name ?? 'Customer',
    purchased: true,
    unitsSold: receipt.unitsSold,
    revenueCents: receipt.revenueCents,
    cogsCents: receipt.cogsCents,
    profitCents: receipt.profitCents,
    goldAfterCents: receipt.goldAfterCents,
    decisions,
    receipt,
  };
}

/**
 * Run a full counter shift across an ordered list of customers.
 */
export function runCounterShift(state, catalog, customers, context = {}) {
  if (!Array.isArray(customers)) {
    throw new TypeError('runCounterShift requires an array of customers');
  }
  state.countersToday += 1;

  let revenueCents = 0;
  let cogsCents = 0;
  let profitCents = 0;
  let unitsSold = 0;
  let served = 0;
  let walkedAway = 0;
  const results = [];

  for (const customer of customers) {
    const res = serveCustomer(state, catalog, customer, context);
    results.push(res);
    if (res.purchased) {
      served += 1;
      revenueCents += res.revenueCents;
      cogsCents += res.cogsCents;
      profitCents += res.profitCents;
      unitsSold += res.unitsSold;
    } else {
      walkedAway += 1;
    }
  }

  return {
    shiftNumber: state.countersToday,
    totalCustomers: customers.length,
    served,
    walkedAway,
    unitsSold,
    revenueCents,
    cogsCents,
    profitCents,
    goldAfterCents: state.goldCents,
    magicModifiers: state.magic?.activeModifiers ?? null,
    magicQuirks: state.magic?.quirksToday ? [...state.magic.quirksToday] : [],
    results,
  };
}

/**
 * Check whether a rare good is unlocked for wholesale access via Confidant bonds.
 * Non-rare goods are always unlocked. When `state.enforceRareStockGating` is false,
 * returns true unless explicitly checking bond-gated rare status (`requireBondUnlock: true`).
 */
export function isRareGoodUnlocked(state, catalog, goodId, { requireBondUnlock = false } = {}) {
  const good = getGood(catalog, goodId);
  if (good.rarity !== 'rare') return true;
  if (!requireBondUnlock && !state.enforceRareStockGating) return true;
  return Array.isArray(state.rareStockUnlocked) && state.rareStockUnlocked.includes(good.id);
}

/**
 * List goods currently available for wholesale purchase (filtering bond-locked rare items).
 */
export function listAvailableWholesaleGoods(state, catalog, { category, requireBondUnlock = false } = {}) {
  return catalog.goods.filter((good) => {
    if (category && good.category !== category) return false;
    return isRareGoodUnlocked(state, catalog, good.id, { requireBondUnlock });
  });
}

/**
 * Recompute gold strictly from startingGoldCents + sum of ledger cash deltas.
 */
export function getLedgerBalanceCents(state) {
  let balance = state.startingGoldCents;
  for (const entry of state.ledger) {
    balance += assertCents(entry.totalCents, `ledger[${entry.id}].totalCents`);
  }
  return balance;
}

/**
 * Charge daily operating upkeep for the active business track and record a
 * reconciled BUSINESS_TRACK_UPKEEP ledger entry.
 */
export function applyDailyBusinessTrackUpkeep(state, context = {}) {
  const activeTrack = resolveActiveBusinessTrack(state, context);
  const upkeepDueCents = activeTrack ? (activeTrack.modifiers.upkeepPerDayCents ?? 0) : 0;
  if (upkeepDueCents <= 0) {
    return {
      trackId: activeTrack ? activeTrack.id : null,
      upkeepDueCents: 0,
      chargedCents: 0,
      shortfallCents: 0,
      ledgerEntry: null,
    };
  }

  const chargedCents = Math.min(state.goldCents, upkeepDueCents);
  const shortfallCents = upkeepDueCents - chargedCents;
  let ledgerEntry = null;

  if (chargedCents > 0) {
    const goldBeforeCents = state.goldCents;
    state.goldCents -= chargedCents;
    ledgerEntry = appendLedgerEntry(state, {
      type: 'BUSINESS_TRACK_UPKEEP',
      goodId: null,
      qty: 0,
      unitPriceCents: 0,
      totalCents: -chargedCents,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents,
      goldAfterCents: state.goldCents,
      customerId: 'guild-upkeep',
      note: `Daily business track upkeep: ${activeTrack.name}${shortfallCents > 0 ? ` (shortfall ${shortfallCents}c)` : ''}`,
    });
  }

  return {
    trackId: activeTrack.id,
    upkeepDueCents,
    chargedCents,
    shortfallCents,
    ledgerEntry,
  };
}

/**
 * Compute full accounting summary and verify ledger reconciliation invariants.
 */
export function getAccountingSummary(state, catalog) {
  let inventoryBaseCents = 0;
  let inventoryCostCents = 0;
  let totalUnitsInStock = 0;

  for (const good of catalog.goods) {
    const qty = state.stock[good.id] ?? 0;
    totalUnitsInStock += qty;
    inventoryBaseCents += good.baseCents * qty;
    inventoryCostCents += state.costBasis[good.id]?.totalCostCents ?? 0;
  }

  const pawnValueCents = applyMultiplierCents(inventoryBaseCents, catalog.pawnRate);
  const ledgerBalanceCents = getLedgerBalanceCents(state);
  const netCashFlowCents = state.goldCents - state.startingGoldCents;
  const expectedProfitCents = state.metrics.grossRevenueCents - state.metrics.totalCogsCents;
  const reconciled =
    ledgerBalanceCents === state.goldCents &&
    expectedProfitCents === state.metrics.grossProfitCents;

  return {
    startingGoldCents: state.startingGoldCents,
    goldCents: state.goldCents,
    gold: fromCents(state.goldCents),
    ledgerBalanceCents,
    netCashFlowCents,
    grossRevenueCents: state.metrics.grossRevenueCents,
    wholesaleSpendCents: state.metrics.wholesaleSpendCents,
    totalCogsCents: state.metrics.totalCogsCents,
    grossProfitCents: state.metrics.grossProfitCents,
    unitsSold: state.metrics.unitsSold,
    unitsBought: state.metrics.unitsBought,
    customersServed: state.metrics.customersServed,
    customersWalkedAway: state.metrics.customersWalkedAway,
    totalUnitsInStock,
    inventoryCostCents,
    inventoryBaseCents,
    pawnValueCents,
    reconciled,
  };
}
