// Data-driven goods catalog loader and validator.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { applyMultiplierCents, assertPositiveInt } from './money.mjs';

export const DEFAULT_GOODS_PATH = fileURLToPath(new URL('../../data/goods.json', import.meta.url));

const VALID_CURVES = new Set(['linear', 'power', 'logistic']);

function assertRatio(value, label, { min = 0, max = Infinity, allowMin = false } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, got ${String(value)}`);
  }
  if (allowMin ? value < min : value <= min) {
    throw new RangeError(`${label} must be ${allowMin ? '>=' : '>'} ${min}, got ${value}`);
  }
  if (value > max) {
    throw new RangeError(`${label} must be <= ${max}, got ${value}`);
  }
  return value;
}

/**
 * Validate a parsed goods catalog object and return an indexed, immutable catalog structure.
 */
export function validateCatalog(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Goods catalog must be a JSON object');
  }
  if (!Array.isArray(raw.categories) || raw.categories.length === 0) {
    throw new TypeError('Goods catalog must define a non-empty categories array');
  }
  if (!Array.isArray(raw.goods) || raw.goods.length === 0) {
    throw new TypeError('Goods catalog must define a non-empty goods array');
  }

  const defaultWholesaleRatio = assertRatio(
    raw.defaultWholesaleRatio ?? 0.82,
    'defaultWholesaleRatio',
    { min: 0, max: 1 }
  );
  const bramR1WholesaleRatio = assertRatio(
    raw.bramR1WholesaleRatio ?? 0.72,
    'bramR1WholesaleRatio',
    { min: 0, max: 1 }
  );
  const pawnRate = assertRatio(raw.pawnRate ?? 0.5, 'pawnRate', { min: 0, max: 1, allowMin: true });

  const defaultDemandRaw = raw.defaultDemand || {};
  const defaultDemand = {
    curve: defaultDemandRaw.curve || 'linear',
    fairRatio: assertRatio(defaultDemandRaw.fairRatio ?? 1.0, 'defaultDemand.fairRatio', { min: 0 }),
    fairAccept: assertRatio(defaultDemandRaw.fairAccept ?? 0.97, 'defaultDemand.fairAccept', {
      min: 0,
      max: 1,
      allowMin: true,
    }),
    elasticity: assertRatio(defaultDemandRaw.elasticity ?? 1.2, 'defaultDemand.elasticity', { min: 0 }),
    maxPriceRatio: assertRatio(defaultDemandRaw.maxPriceRatio ?? 1.65, 'defaultDemand.maxPriceRatio', {
      min: 1,
    }),
    minAccept: assertRatio(defaultDemandRaw.minAccept ?? 0.0, 'defaultDemand.minAccept', {
      min: 0,
      max: 1,
      allowMin: true,
    }),
    maxAccept: assertRatio(defaultDemandRaw.maxAccept ?? 1.0, 'defaultDemand.maxAccept', {
      min: 0,
      max: 1,
      allowMin: true,
    }),
  };
  if (!VALID_CURVES.has(defaultDemand.curve)) {
    throw new RangeError(`Unsupported defaultDemand.curve: ${defaultDemand.curve}`);
  }

  const categoriesById = new Map();
  const categories = [];
  for (const cat of raw.categories) {
    if (!cat || typeof cat.id !== 'string' || !cat.id.trim()) {
      throw new TypeError('Every category must have a non-empty string id');
    }
    if (categoriesById.has(cat.id)) {
      throw new Error(`Duplicate category id: ${cat.id}`);
    }
    const frozenCat = Object.freeze({ ...cat });
    categoriesById.set(cat.id, frozenCat);
    categories.push(frozenCat);
  }

  const goodsById = new Map();
  const goods = [];
  for (const item of raw.goods) {
    if (!item || typeof item.id !== 'string' || !item.id.trim()) {
      throw new TypeError('Every good must have a non-empty string id');
    }
    if (goodsById.has(item.id)) {
      throw new Error(`Duplicate good id: ${item.id}`);
    }
    if (typeof item.name !== 'string' || !item.name.trim()) {
      throw new TypeError(`Good "${item.id}" must have a non-empty name`);
    }
    if (!categoriesById.has(item.category)) {
      throw new Error(`Good "${item.id}" references unknown category "${item.category}"`);
    }
    assertPositiveInt(item.baseCents, `goods[${item.id}].baseCents`);

    const wholesaleRatio = assertRatio(
      item.wholesaleRatio ?? defaultWholesaleRatio,
      `goods[${item.id}].wholesaleRatio`,
      { min: 0, max: 1 }
    );
    const suggestedRetailRatio = assertRatio(
      item.suggestedRetailRatio ?? 1.2,
      `goods[${item.id}].suggestedRetailRatio`,
      { min: 0 }
    );

    const dRaw = item.demand || {};
    const demand = Object.freeze({
      curve: dRaw.curve ?? defaultDemand.curve,
      fairRatio: assertRatio(dRaw.fairRatio ?? defaultDemand.fairRatio, `goods[${item.id}].demand.fairRatio`, {
        min: 0,
      }),
      fairAccept: assertRatio(dRaw.fairAccept ?? defaultDemand.fairAccept, `goods[${item.id}].demand.fairAccept`, {
        min: 0,
        max: 1,
        allowMin: true,
      }),
      elasticity: assertRatio(dRaw.elasticity ?? defaultDemand.elasticity, `goods[${item.id}].demand.elasticity`, {
        min: 0,
      }),
      maxPriceRatio: assertRatio(
        dRaw.maxPriceRatio ?? defaultDemand.maxPriceRatio,
        `goods[${item.id}].demand.maxPriceRatio`,
        { min: 1 }
      ),
      minAccept: assertRatio(dRaw.minAccept ?? defaultDemand.minAccept, `goods[${item.id}].demand.minAccept`, {
        min: 0,
        max: 1,
        allowMin: true,
      }),
      maxAccept: assertRatio(dRaw.maxAccept ?? defaultDemand.maxAccept, `goods[${item.id}].demand.maxAccept`, {
        min: 0,
        max: 1,
        allowMin: true,
      }),
    });

    if (!VALID_CURVES.has(demand.curve)) {
      throw new RangeError(`Good "${item.id}" has unsupported demand.curve "${demand.curve}"`);
    }
    if (demand.minAccept > demand.maxAccept) {
      throw new RangeError(`Good "${item.id}" has demand.minAccept > demand.maxAccept`);
    }

    const frozenGood = Object.freeze({
      ...item,
      wholesaleRatio,
      suggestedRetailRatio,
      tags: Object.freeze(Array.isArray(item.tags) ? [...item.tags] : []),
      demand,
    });
    goodsById.set(item.id, frozenGood);
    goods.push(frozenGood);
  }

  const pricingStances = Object.freeze(
    Object.fromEntries(
      Object.entries(raw.pricingStances || {
        fair: { label: 'Fair', mult: 1.05, baseAccept: 0.95 },
        standard: { label: 'Standard', mult: 1.2, baseAccept: 0.8, seraR2Accept: 0.9 },
        bold: { label: 'Bold', mult: 1.4, baseAccept: 0.5, seraR2Accept: 0.65 },
      }).map(([key, stance]) => [key, Object.freeze({ ...stance })])
    )
  );

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    currency: Object.freeze(raw.currency || { code: 'GLD', name: 'Gold', subUnit: 'cent', subUnitsPerUnit: 100 }),
    defaultWholesaleRatio,
    bramR1WholesaleRatio,
    pawnRate,
    pricingStances,
    defaultDemand: Object.freeze(defaultDemand),
    categories: Object.freeze(categories),
    categoriesById,
    goods: Object.freeze(goods),
    goodsById,
  });
}

/**
 * Load and validate a goods catalog JSON file from disk.
 */
export function loadGoodsCatalog(filePath = DEFAULT_GOODS_PATH) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateCatalog(raw);
}

/**
 * Look up a good by id, throwing if not found.
 */
export function getGood(catalog, goodId) {
  const good = catalog.goodsById.get(goodId);
  if (!good) {
    const err = new Error(`Unknown good id: "${goodId}"`);
    err.code = 'UNKNOWN_GOOD';
    throw err;
  }
  return good;
}

/**
 * List goods, optionally filtered by category or tag.
 */
export function listGoods(catalog, { category, tag } = {}) {
  return catalog.goods.filter((g) => {
    if (category && g.category !== category) return false;
    if (tag && !g.tags.includes(tag)) return false;
    return true;
  });
}

/**
 * Compute the wholesale cost of a single unit in exact integer cents.
 * Honors Bram R1 discount (0.72 ratio) unless an explicit wholesaleRatio override is given.
 */
export function computeWholesaleUnitCents(good, catalog, { wholesaleRatio, bramRank = 0 } = {}) {
  let ratio;
  if (wholesaleRatio !== undefined) {
    ratio = wholesaleRatio;
  } else if (bramRank >= 1) {
    ratio = Math.min(good.wholesaleRatio, catalog.bramR1WholesaleRatio);
  } else {
    ratio = good.wholesaleRatio;
  }
  return applyMultiplierCents(good.baseCents, ratio);
}
