// Data-driven loader and validator for Guild Ledger legacy, generations, and child aging.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_LEGACY_PATH = fileURLToPath(
  new URL('../../data/legacy.json', import.meta.url)
);

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
}

export function validateLegacyConfig(raw) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Legacy config must be a JSON object');
  }
  assertNonEmptyString(raw.id, 'id');
  assertNonEmptyString(raw.title, 'title');

  const cal = raw.calendar;
  if (!cal || !Number.isSafeInteger(cal.cyclesPerYear) || cal.cyclesPerYear <= 0) {
    throw new RangeError('calendar.cyclesPerYear must be a positive integer');
  }
  if (!Number.isSafeInteger(cal.minRomanceAge) || cal.minRomanceAge < 18) {
    throw new RangeError('calendar.minRomanceAge must be at least 18');
  }
  if (!Number.isSafeInteger(cal.minHeirAge) || cal.minHeirAge < 18) {
    throw new RangeError('calendar.minHeirAge must be at least 18');
  }

  const inh = raw.inheritance;
  if (
    !inh ||
    typeof inh.goldCarryoverRatio !== 'number' ||
    inh.goldCarryoverRatio <= 0 ||
    inh.goldCarryoverRatio > 1
  ) {
    throw new RangeError('inheritance.goldCarryoverRatio must be in (0, 1]');
  }
  if (!Number.isSafeInteger(inh.maxHeirlooms) || inh.maxHeirlooms < 1) {
    throw new RangeError('inheritance.maxHeirlooms must be a positive integer');
  }

  if (!Array.isArray(raw.lifeStages) || raw.lifeStages.length < 3) {
    throw new TypeError('lifeStages must contain at least 3 stages');
  }
  const lifeStagesById = new Map();
  const lifeStages = [];
  for (const s of raw.lifeStages) {
    assertNonEmptyString(s.id, 'lifeStage.id');
    if (lifeStagesById.has(s.id)) {
      throw new Error(`Duplicate life stage id: "${s.id}"`);
    }
    if (s.maxAge < 18 && s.romanceEligible) {
      throw new Error(`Underage life stage "${s.id}" cannot be romanceEligible`);
    }
    if (s.maxAge < 18 && s.canInherit) {
      throw new Error(`Underage life stage "${s.id}" cannot be allowed to inherit`);
    }
    const frozen = Object.freeze({
      ...s,
      perks: Object.freeze({ ...(s.perks || {}) }),
    });
    lifeStagesById.set(frozen.id, frozen);
    lifeStages.push(frozen);
  }
  lifeStages.sort((a, b) => a.minAge - b.minAge);

  const traitsById = new Map();
  const traits = [];
  for (const t of raw.traits || []) {
    assertNonEmptyString(t.id, 'trait.id');
    if (traitsById.has(t.id)) {
      throw new Error(`Duplicate trait id: "${t.id}"`);
    }
    const frozen = Object.freeze({ ...t, bonus: Object.freeze({ ...(t.bonus || {}) }) });
    traitsById.set(frozen.id, frozen);
    traits.push(frozen);
  }

  const heirloomsById = new Map();
  const heirlooms = [];
  for (const h of raw.heirlooms || []) {
    assertNonEmptyString(h.id, 'heirloom.id');
    if (heirloomsById.has(h.id)) {
      throw new Error(`Duplicate heirloom id: "${h.id}"`);
    }
    const frozen = Object.freeze({ ...h });
    heirloomsById.set(frozen.id, frozen);
    heirlooms.push(frozen);
  }

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    id: raw.id,
    title: raw.title,
    calendar: Object.freeze({ ...cal }),
    inheritance: Object.freeze({ ...inh }),
    lifeStages: Object.freeze(lifeStages),
    lifeStagesById,
    traits: Object.freeze(traits),
    traitsById,
    heirlooms: Object.freeze(heirlooms),
    heirloomsById,
  });
}

export function loadLegacyConfig(filePath = DEFAULT_LEGACY_PATH) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateLegacyConfig(raw);
}

export function getLifeStage(config, ageYears) {
  if (typeof ageYears !== 'number' || Number.isNaN(ageYears) || ageYears < 0) {
    throw new RangeError(`ageYears must be a non-negative number, got ${ageYears}`);
  }
  const whole = Math.floor(ageYears);
  for (const stage of config.lifeStages) {
    if (whole >= stage.minAge && whole <= stage.maxAge) {
      return stage;
    }
  }
  return config.lifeStages[config.lifeStages.length - 1];
}
