// Data-driven economy configuration loader and validator for Guild Ledger.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_ECONOMY_PATH = fileURLToPath(
  new URL('../../data/economy.json', import.meta.url)
);

/**
 * Validate a parsed data/economy.json payload and return an immutable indexed config.
 */
export function validateEconomyConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Economy config must be a JSON object');
  }
  if (!Array.isArray(raw.conditions) || raw.conditions.length === 0) {
    throw new TypeError('Economy config must define a non-empty conditions array');
  }
  if (!Array.isArray(raw.moods) || raw.moods.length === 0) {
    throw new TypeError('Economy config must define a non-empty moods array');
  }
  if (!Array.isArray(raw.visitorArchetypes) || raw.visitorArchetypes.length === 0) {
    throw new TypeError('Economy config must define a non-empty visitorArchetypes array');
  }
  if (!Array.isArray(raw.contributions) || raw.contributions.length === 0) {
    throw new TypeError('Economy config must define a non-empty contributions array');
  }

  const conditions = raw.conditions
    .map((c) => Object.freeze({ ...c }))
    .sort((a, b) => a.minProsperity - b.minProsperity);
  const moods = raw.moods
    .map((m) => Object.freeze({ ...m }))
    .sort((a, b) => a.minScore - b.minScore);

  const visitorArchetypesById = new Map();
  const visitorArchetypes = raw.visitorArchetypes.map((v) => {
    if (!v.id || visitorArchetypesById.has(v.id)) {
      throw new Error(`Invalid or duplicate visitor archetype id: "${v.id}"`);
    }
    const frozen = Object.freeze({
      ...v,
      names: Object.freeze([...(v.names || [v.label || v.id])]),
      budgetRangeCents: Object.freeze([...(v.budgetRangeCents || [10000, 15000])]),
      townInfluxRangeCents: Object.freeze([...(v.townInfluxRangeCents || [5000, 8000])]),
    });
    visitorArchetypesById.set(frozen.id, frozen);
    return frozen;
  });

  const contributionsByNpc = new Map();
  const contributions = raw.contributions.map((entry) => {
    if (!entry.npcId || contributionsByNpc.has(entry.npcId)) {
      throw new Error(`Invalid or duplicate contribution npcId: "${entry.npcId}"`);
    }
    const frozen = Object.freeze({
      ...entry,
      visitorDraw: Object.freeze({ ...(entry.visitorDraw || {}) }),
      perRankVisitorDraw: Object.freeze({ ...(entry.perRankVisitorDraw || {}) }),
      linkedNpcIds: Object.freeze([...(entry.linkedNpcIds || [])]),
    });
    contributionsByNpc.set(frozen.npcId, frozen);
    return frozen;
  });

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    startingProsperity: raw.startingProsperity ?? 50,
    startingTreasuryCents: raw.startingTreasuryCents ?? 100000,
    prosperityBounds: Object.freeze({
      min: raw.prosperityBounds?.min ?? 0,
      max: raw.prosperityBounds?.max ?? 100,
    }),
    conditions: Object.freeze(conditions),
    moods: Object.freeze(moods),
    visitorArchetypes: Object.freeze(visitorArchetypes),
    visitorArchetypesById,
    contributions: Object.freeze(contributions),
    contributionsByNpc,
  });
}

/**
 * Load and validate data/economy.json from disk.
 */
export function loadEconomyConfig(filePath = DEFAULT_ECONOMY_PATH) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateEconomyConfig(raw);
}
