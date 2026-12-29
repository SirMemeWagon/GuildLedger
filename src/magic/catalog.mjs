// Data-driven loader and validator for Bramblewick's mundane shop magic & drift quirks.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_MAGIC_PATH = fileURLToPath(
  new URL('../../data/magic.json', import.meta.url)
);

const VALID_SEVERITIES = new Set(['harmless', 'minor', 'omen']);

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
}

export function validateMagicConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Magic config must be a JSON object');
  }
  assertNonEmptyString(raw.id, 'id');
  assertNonEmptyString(raw.title, 'title');
  assertNonEmptyString(raw.philosophy, 'philosophy');

  const rules = raw.rules;
  if (!rules || typeof rules.maxDriftRisk !== 'number' || rules.maxDriftRisk > 1 || rules.maxDriftRisk <= 0) {
    throw new RangeError('rules.maxDriftRisk must be in (0, 1]');
  }
  if (typeof rules.minDriftRisk !== 'number' || rules.minDriftRisk < 0 || rules.minDriftRisk >= rules.maxDriftRisk) {
    throw new RangeError('rules.minDriftRisk must be >= 0 and < maxDriftRisk');
  }

  if (!Array.isArray(raw.quirks) || raw.quirks.length === 0) {
    throw new TypeError('quirks must be a non-empty array');
  }
  const quirksById = new Map();
  const quirks = [];
  for (const q of raw.quirks) {
    assertNonEmptyString(q.id, 'quirk.id');
    if (quirksById.has(q.id)) {
      throw new Error(`Duplicate quirk id: "${q.id}"`);
    }
    if (!VALID_SEVERITIES.has(q.severity)) {
      throw new RangeError(`quirks[${q.id}].severity must be harmless, minor, or omen`);
    }
    const frozen = Object.freeze({
      ...q,
      modifiers: Object.freeze({ ...(q.modifiers || {}) }),
    });
    quirksById.set(frozen.id, frozen);
    quirks.push(frozen);
  }

  if (!Array.isArray(raw.charms) || raw.charms.length === 0) {
    throw new TypeError('charms must be a non-empty array');
  }
  const charmsById = new Map();
  const charms = [];
  for (const c of raw.charms) {
    assertNonEmptyString(c.id, 'charm.id');
    if (charmsById.has(c.id)) {
      throw new Error(`Duplicate charm id: "${c.id}"`);
    }
    if (typeof c.baseDriftRisk !== 'number' || c.baseDriftRisk < 0 || c.baseDriftRisk > 1) {
      throw new RangeError(`charms[${c.id}].baseDriftRisk must be in [0, 1]`);
    }
    if (!Array.isArray(c.quirkIds) || c.quirkIds.length === 0) {
      throw new TypeError(`charms[${c.id}].quirkIds must be a non-empty array`);
    }
    for (const qId of c.quirkIds) {
      if (!quirksById.has(qId)) {
        throw new Error(`charms[${c.id}].quirkIds references unknown quirk "${qId}"`);
      }
    }
    const frozen = Object.freeze({
      ...c,
      modifiers: Object.freeze({ ...(c.modifiers || {}) }),
      quirkIds: Object.freeze([...c.quirkIds]),
    });
    charmsById.set(frozen.id, frozen);
    charms.push(frozen);
  }

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    id: raw.id,
    title: raw.title,
    philosophy: raw.philosophy,
    rules: Object.freeze({ ...rules }),
    charms: Object.freeze(charms),
    charmsById,
    quirks: Object.freeze(quirks),
    quirksById,
  });
}

export function loadMagicConfig(filePath = DEFAULT_MAGIC_PATH) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateMagicConfig(raw);
}

export function getCharm(config, charmId) {
  const charm = config.charmsById.get(charmId);
  if (!charm) {
    const err = new Error(`Unknown charm id: "${charmId}"`);
    err.code = 'UNKNOWN_CHARM';
    throw err;
  }
  return charm;
}

export function listShopCharms(config) {
  return [...config.charms];
}
