// Data-driven town history, mysteries, ancient threats, and character ties loader & validator.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_TOWN_HISTORY_PATH = fileURLToPath(
  new URL('../../data/town-history.json', import.meta.url)
);

const VALID_SEVERITIES = new Set(['low', 'medium', 'high', 'critical']);
const VALID_MYSTERY_STATUSES = new Set(['open', 'rumored', 'resolved']);

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new TypeError(`${label} must be a non-empty string`);
  }
}

function freezeStringArray(arr, label) {
  if (!Array.isArray(arr) || arr.length === 0) {
    throw new TypeError(`${label} must be a non-empty array`);
  }
  for (let i = 0; i < arr.length; i += 1) {
    assertNonEmptyString(arr[i], `${label}[${i}]`);
  }
  return Object.freeze([...arr]);
}

/**
 * Validate a parsed town-history.json object and return an indexed, immutable catalog.
 * Optionally cross-checks locations, districts, NPCs, and relics against loaded town and goods catalogs.
 */
export function validateTownHistory(raw, { town = null, goods = null } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Town history data must be a JSON object');
  }
  assertNonEmptyString(raw.townId, 'townId');
  assertNonEmptyString(raw.title, 'title');
  assertNonEmptyString(raw.foundingSummary, 'foundingSummary');

  if (town && raw.townId !== town.id) {
    throw new Error(`townHistory.townId "${raw.townId}" does not match town.id "${town.id}"`);
  }

  const checkLocation = (locId, label) => {
    if (town && !town.locationsById.has(locId)) {
      throw new Error(`${label} references unknown town location "${locId}"`);
    }
  };
  const checkDistrict = (districtId, label) => {
    if (town && !town.districtsById.has(districtId)) {
      throw new Error(`${label} references unknown district "${districtId}"`);
    }
  };
  const checkNpc = (npcId, label) => {
    if (town && !town.npcsById.has(npcId)) {
      throw new Error(`${label} references unknown NPC "${npcId}"`);
    }
  };
  const checkRelic = (goodId, label) => {
    if (goods && !goods.goodsById.has(goodId)) {
      throw new Error(`${label} references unknown good/relic "${goodId}"`);
    }
  };

  // Validate eras
  if (!Array.isArray(raw.eras) || raw.eras.length < 3) {
    throw new TypeError('eras must contain at least 3 historical eras');
  }
  const erasById = new Map();
  const eras = [];
  for (const era of raw.eras) {
    if (!era || typeof era !== 'object') {
      throw new TypeError('Every era must be an object');
    }
    assertNonEmptyString(era.id, 'era.id');
    if (erasById.has(era.id)) {
      throw new Error(`Duplicate era id: "${era.id}"`);
    }
    assertNonEmptyString(era.span, `eras[${era.id}].span`);
    assertNonEmptyString(era.title, `eras[${era.id}].title`);
    assertNonEmptyString(era.summary, `eras[${era.id}].summary`);
    assertNonEmptyString(era.lastingLegacy, `eras[${era.id}].lastingLegacy`);
    if (!Number.isSafeInteger(era.order) || era.order <= 0) {
      throw new RangeError(`eras[${era.id}].order must be a positive integer`);
    }

    const keyLocations = freezeStringArray(era.keyLocations, `eras[${era.id}].keyLocations`);
    const keyRelics = freezeStringArray(era.keyRelics, `eras[${era.id}].keyRelics`);
    keyLocations.forEach((locId) => checkLocation(locId, `eras[${era.id}].keyLocations`));
    keyRelics.forEach((goodId) => checkRelic(goodId, `eras[${era.id}].keyRelics`));

    const frozen = Object.freeze({
      ...era,
      keyLocations,
      keyRelics,
    });
    erasById.set(frozen.id, frozen);
    eras.push(frozen);
  }
  eras.sort((a, b) => a.order - b.order);

  // Validate mysteries
  if (!Array.isArray(raw.mysteries) || raw.mysteries.length === 0) {
    throw new TypeError('mysteries must be a non-empty array');
  }
  const mysteriesById = new Map();
  const mysteries = [];
  for (const m of raw.mysteries) {
    if (!m || typeof m !== 'object') {
      throw new TypeError('Every mystery must be an object');
    }
    assertNonEmptyString(m.id, 'mystery.id');
    if (mysteriesById.has(m.id)) {
      throw new Error(`Duplicate mystery id: "${m.id}"`);
    }
    assertNonEmptyString(m.title, `mysteries[${m.id}].title`);
    assertNonEmptyString(m.summary, `mysteries[${m.id}].summary`);
    assertNonEmptyString(m.stakes, `mysteries[${m.id}].stakes`);
    const status = m.status ?? 'open';
    if (!VALID_MYSTERY_STATUSES.has(status)) {
      throw new RangeError(`mysteries[${m.id}].status must be one of open, rumored, resolved`);
    }

    const locations = freezeStringArray(m.locations, `mysteries[${m.id}].locations`);
    const relatedNpcs = freezeStringArray(m.relatedNpcs, `mysteries[${m.id}].relatedNpcs`);
    const linkedRelics = freezeStringArray(m.linkedRelics, `mysteries[${m.id}].linkedRelics`);
    const clues = freezeStringArray(m.clues, `mysteries[${m.id}].clues`);

    locations.forEach((locId) => checkLocation(locId, `mysteries[${m.id}].locations`));
    relatedNpcs.forEach((npcId) => checkNpc(npcId, `mysteries[${m.id}].relatedNpcs`));
    linkedRelics.forEach((goodId) => checkRelic(goodId, `mysteries[${m.id}].linkedRelics`));

    const frozen = Object.freeze({
      ...m,
      status,
      locations,
      relatedNpcs,
      linkedRelics,
      clues,
    });
    mysteriesById.set(frozen.id, frozen);
    mysteries.push(frozen);
  }

  // Validate ancient threats
  if (!Array.isArray(raw.ancientThreats) || raw.ancientThreats.length === 0) {
    throw new TypeError('ancientThreats must be a non-empty array');
  }
  const threatsById = new Map();
  const ancientThreats = [];
  for (const t of raw.ancientThreats) {
    if (!t || typeof t !== 'object') {
      throw new TypeError('Every ancient threat must be an object');
    }
    assertNonEmptyString(t.id, 'ancientThreat.id');
    if (threatsById.has(t.id)) {
      throw new Error(`Duplicate ancient threat id: "${t.id}"`);
    }
    assertNonEmptyString(t.name, `ancientThreats[${t.id}].name`);
    assertNonEmptyString(t.classification, `ancientThreats[${t.id}].classification`);
    assertNonEmptyString(t.summary, `ancientThreats[${t.id}].summary`);
    if (!VALID_SEVERITIES.has(t.severity)) {
      throw new RangeError(
        `ancientThreats[${t.id}].severity must be one of low, medium, high, critical`
      );
    }

    const omens = freezeStringArray(t.omens, `ancientThreats[${t.id}].omens`);
    const linkedLocations = freezeStringArray(
      t.linkedLocations,
      `ancientThreats[${t.id}].linkedLocations`
    );
    const linkedMysteries = freezeStringArray(
      t.linkedMysteries,
      `ancientThreats[${t.id}].linkedMysteries`
    );
    const countermeasures = freezeStringArray(
      t.countermeasures,
      `ancientThreats[${t.id}].countermeasures`
    );

    linkedLocations.forEach((locId) =>
      checkLocation(locId, `ancientThreats[${t.id}].linkedLocations`)
    );
    linkedMysteries.forEach((mId) => {
      if (!mysteriesById.has(mId)) {
        throw new Error(
          `ancientThreats[${t.id}].linkedMysteries references unknown mystery "${mId}"`
        );
      }
    });

    const frozen = Object.freeze({
      ...t,
      omens,
      linkedLocations,
      linkedMysteries,
      countermeasures,
    });
    threatsById.set(frozen.id, frozen);
    ancientThreats.push(frozen);
  }

  // Validate character ties
  if (!Array.isArray(raw.characterTies) || raw.characterTies.length === 0) {
    throw new TypeError('characterTies must be a non-empty array');
  }
  const characterTiesByNpcId = new Map();
  const characterTies = [];
  for (const tie of raw.characterTies) {
    if (!tie || typeof tie !== 'object') {
      throw new TypeError('Every character tie must be an object');
    }
    assertNonEmptyString(tie.npcId, 'characterTie.npcId');
    if (characterTiesByNpcId.has(tie.npcId)) {
      throw new Error(`Duplicate character tie for npcId: "${tie.npcId}"`);
    }
    assertNonEmptyString(tie.districtId, `characterTies[${tie.npcId}].districtId`);
    assertNonEmptyString(tie.tieType, `characterTies[${tie.npcId}].tieType`);
    assertNonEmptyString(tie.bondToTown, `characterTies[${tie.npcId}].bondToTown`);

    checkNpc(tie.npcId, `characterTies[${tie.npcId}]`);
    checkDistrict(tie.districtId, `characterTies[${tie.npcId}].districtId`);

    const frozen = Object.freeze({ ...tie });
    characterTiesByNpcId.set(frozen.npcId, frozen);
    characterTies.push(frozen);
  }

  if (town) {
    for (const npc of town.npcs) {
      if (!characterTiesByNpcId.has(npc.id)) {
        throw new Error(`Town NPC "${npc.id}" is missing an ancient tie entry in town-history.json`);
      }
    }
  }

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    townId: raw.townId,
    title: raw.title,
    epigraph: raw.epigraph ?? '',
    foundingSummary: raw.foundingSummary,
    eras: Object.freeze(eras),
    erasById,
    mysteries: Object.freeze(mysteries),
    mysteriesById,
    ancientThreats: Object.freeze(ancientThreats),
    threatsById,
    characterTies: Object.freeze(characterTies),
    characterTiesByNpcId,
  });
}

/**
 * Load and validate data/town-history.json from disk.
 */
export function loadTownHistory(filePath = DEFAULT_TOWN_HISTORY_PATH, options = {}) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateTownHistory(raw, options);
}

export function getEra(history, eraId) {
  const era = history.erasById.get(eraId);
  if (!era) {
    const err = new Error(`Unknown era id: "${eraId}"`);
    err.code = 'UNKNOWN_ERA';
    throw err;
  }
  return era;
}

export function getMystery(history, mysteryId) {
  const mystery = history.mysteriesById.get(mysteryId);
  if (!mystery) {
    const err = new Error(`Unknown mystery id: "${mysteryId}"`);
    err.code = 'UNKNOWN_MYSTERY';
    throw err;
  }
  return mystery;
}

export function getThreat(history, threatId) {
  const threat = history.threatsById.get(threatId);
  if (!threat) {
    const err = new Error(`Unknown threat id: "${threatId}"`);
    err.code = 'UNKNOWN_THREAT';
    throw err;
  }
  return threat;
}

export function getCharacterTie(history, npcId) {
  const tie = history.characterTiesByNpcId.get(npcId);
  if (!tie) {
    const err = new Error(`Unknown character tie for npcId: "${npcId}"`);
    err.code = 'UNKNOWN_CHARACTER_TIE';
    throw err;
  }
  return tie;
}

export function listMysteriesByLocation(history, locationId) {
  return history.mysteries.filter((m) => m.locations.includes(locationId));
}

export function listThreatsByLocation(history, locationId) {
  return history.ancientThreats.filter((t) => t.linkedLocations.includes(locationId));
}

export function listCharacterTiesByDistrict(history, districtId) {
  return history.characterTies.filter((tie) => tie.districtId === districtId);
}
