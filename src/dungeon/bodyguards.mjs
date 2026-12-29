// Hireable dungeon bodyguards so players can keep combat optional while
// safely pursuing rarer resources from higher-risk Vault rooms.

import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BODYGUARDS_PATH = fileURLToPath(
  new URL('../../data/bodyguards.json', import.meta.url),
);

export function validateBodyguardCatalog(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.bodyguards) || raw.bodyguards.length === 0) {
    throw new Error('Bodyguard catalog must contain a non-empty bodyguards array');
  }
  const byId = new Map();
  for (const bg of raw.bodyguards) {
    if (!bg?.id || typeof bg.id !== 'string') {
      throw new Error('Every bodyguard must have a string id');
    }
    if (byId.has(bg.id)) {
      throw new Error(`Duplicate bodyguard id: ${bg.id}`);
    }
    if (typeof bg.feeCents !== 'number' || bg.feeCents < 0) {
      throw new Error(`Bodyguard ${bg.id} must have a non-negative feeCents`);
    }
    if (typeof bg.hazardChanceMult !== 'number' || bg.hazardChanceMult < 0 || bg.hazardChanceMult > 1) {
      throw new Error(`Bodyguard ${bg.id} hazardChanceMult must be within [0, 1]`);
    }
    if (typeof bg.rareBonusChance !== 'number' || bg.rareBonusChance < 0 || bg.rareBonusChance > 1) {
      throw new Error(`Bodyguard ${bg.id} rareBonusChance must be within [0, 1]`);
    }
    byId.set(bg.id, { ...bg });
  }
  return {
    schemaVersion: raw.schemaVersion ?? 1,
    bodyguards: raw.bodyguards.map((bg) => ({ ...bg })),
    byId,
  };
}

export function loadBodyguards(path = DEFAULT_BODYGUARDS_PATH) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return validateBodyguardCatalog(raw);
}

export function listBodyguards(catalog) {
  const active = catalog ?? loadBodyguards();
  return active.bodyguards.map((bg) => ({ ...bg }));
}

export function getBodyguard(catalog, bodyguardId) {
  const active = catalog ?? loadBodyguards();
  const bg = active.byId.get(bodyguardId);
  if (!bg) {
    const err = new Error(`Unknown bodyguard: ${String(bodyguardId)}`);
    err.code = 'UNKNOWN_BODYGUARD';
    throw err;
  }
  return { ...bg };
}

function appendBodyguardLedger(shop, { amountCents, bodyguardId, contractId, note }) {
  const goldBeforeCents = shop.goldCents;
  shop.goldCents += amountCents;
  const seq = shop.ledger.length + 1;
  const record = {
    id: `tx-${String(seq).padStart(4, '0')}`,
    seq,
    day: shop.day,
    slot: shop.slot,
    type: 'BODYGUARD_FEE',
    contractId,
    goodId: null,
    qty: 0,
    unitPriceCents: 0,
    totalCents: amountCents,
    cogsCents: 0,
    profitCents: 0,
    goldBeforeCents,
    goldAfterCents: shop.goldCents,
    customerId: bodyguardId,
    note,
  };
  shop.ledger.push(record);
  return record;
}

/**
 * Hire a bodyguard for the player's next dungeon delve.
 * Atomic: throws without mutating state if the id is unknown or gold is insufficient.
 */
export function hireBodyguard(state, bodyguardId, { catalog = null } = {}) {
  const bg = getBodyguard(catalog, bodyguardId);
  if (!state?.shop) {
    throw new Error('hireBodyguard requires state with a shop object');
  }
  if (state.shop.goldCents < bg.feeCents) {
    const err = new Error(
      `Insufficient gold to hire ${bg.name}: need ${bg.feeCents} cents, have ${state.shop.goldCents} cents`,
    );
    err.code = 'INSUFFICIENT_GOLD';
    throw err;
  }

  const contractId = randomUUID();
  const record = appendBodyguardLedger(state.shop, {
    amountCents: -bg.feeCents,
    bodyguardId: bg.id,
    contractId,
    note: `Hired bodyguard: ${bg.name}`,
  });

  state.dungeonBodyguard = {
    ...bg,
    contractId,
    ledgerEntryId: record.id,
    consumed: false,
    hiredDay: state.shop.day ?? state.calendar?.day ?? 1,
    hiredSlot: state.shop.slot ?? state.calendar?.slot ?? 'DAYLIGHT',
  };

  return {
    bodyguard: { ...state.dungeonBodyguard },
    feeChargedCents: bg.feeCents,
    ledgerRecord: record,
  };
}
