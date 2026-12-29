// Data-driven town layout loader and validator for Guild Ledger.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_TOWN_PATH = fileURLToPath(new URL('../../data/town.json', import.meta.url));

const VALID_NPC_KINDS = new Set(['confidant', 'resident', 'visitor']);

function assertCoords(map, label) {
  if (!map || typeof map.x !== 'number' || typeof map.y !== 'number') {
    throw new TypeError(`${label}.map must define numeric x and y coordinates`);
  }
  if (map.x < 0 || map.x > 100 || map.y < 0 || map.y > 100) {
    throw new RangeError(`${label}.map coordinates must lie within [0, 100], got (${map.x}, ${map.y})`);
  }
}

/**
 * Validate a parsed town.json object and return an indexed, immutable town model.
 * Optionally cross-checks Confidant NPCs and scene aliases against a loaded `cast`.
 */
export function validateTown(raw, { cast = null } = {}) {
  if (!raw || typeof raw !== 'object') {
    throw new TypeError('Town data must be a JSON object');
  }
  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    throw new TypeError('Town data must define a non-empty string id');
  }
  if (!Array.isArray(raw.districts) || raw.districts.length === 0) {
    throw new TypeError('Town data must define a non-empty districts array');
  }
  if (!Array.isArray(raw.locations) || raw.locations.length === 0) {
    throw new TypeError('Town data must define a non-empty locations array');
  }

  const slots = Array.isArray(raw.slots) && raw.slots.length > 0 ? [...raw.slots] : ['Daylight', 'Dusk'];

  const districtsById = new Map();
  const districts = [];
  for (const d of raw.districts) {
    if (!d || typeof d.id !== 'string' || !d.id.trim()) {
      throw new TypeError('Every district must have a non-empty string id');
    }
    if (districtsById.has(d.id)) {
      throw new Error(`Duplicate district id: "${d.id}"`);
    }
    assertCoords(d.map, `districts[${d.id}]`);
    const frozen = Object.freeze({
      ...d,
      map: Object.freeze({ x: d.map.x, y: d.map.y }),
      connections: Object.freeze(Array.isArray(d.connections) ? [...d.connections] : []),
    });
    districtsById.set(frozen.id, frozen);
    districts.push(frozen);
  }

  // Validate connection targets & reachability from defaultDistrictId.
  const defaultDistrictId = raw.defaultDistrictId ?? districts[0].id;
  if (!districtsById.has(defaultDistrictId)) {
    throw new Error(`defaultDistrictId "${defaultDistrictId}" does not exist`);
  }
  for (const d of districts) {
    for (const targetId of d.connections) {
      if (!districtsById.has(targetId)) {
        throw new Error(`District "${d.id}" connects to unknown district "${targetId}"`);
      }
      if (targetId === d.id) {
        throw new Error(`District "${d.id}" cannot connect to itself`);
      }
    }
  }
  const visited = new Set([defaultDistrictId]);
  const queue = [defaultDistrictId];
  while (queue.length > 0) {
    const cur = districtsById.get(queue.shift());
    for (const nextId of cur.connections) {
      if (!visited.has(nextId)) {
        visited.add(nextId);
        queue.push(nextId);
      }
    }
  }
  if (visited.size !== districts.length) {
    const unreachable = districts.filter((d) => !visited.has(d.id)).map((d) => d.id);
    throw new Error(`Town graph has unreachable district(s): ${unreachable.join(', ')}`);
  }

  const locationsById = new Map();
  const locationsByDistrict = new Map(districts.map((d) => [d.id, []]));
  const locations = [];
  for (const loc of raw.locations) {
    if (!loc || typeof loc.id !== 'string' || !loc.id.trim()) {
      throw new TypeError('Every location must have a non-empty string id');
    }
    if (locationsById.has(loc.id)) {
      throw new Error(`Duplicate location id: "${loc.id}"`);
    }
    if (!districtsById.has(loc.districtId)) {
      throw new Error(`Location "${loc.id}" references unknown district "${loc.districtId}"`);
    }
    assertCoords(loc.map, `locations[${loc.id}]`);
    const capacity = loc.npcCapacity ?? 4;
    if (!Number.isSafeInteger(capacity) || capacity <= 0) {
      throw new RangeError(`locations[${loc.id}].npcCapacity must be a positive integer`);
    }
    const frozen = Object.freeze({
      ...loc,
      npcCapacity: capacity,
      map: Object.freeze({ x: loc.map.x, y: loc.map.y }),
      actions: Object.freeze(Array.isArray(loc.actions) ? [...loc.actions] : []),
      sceneAliases: Object.freeze(Array.isArray(loc.sceneAliases) ? [...loc.sceneAliases] : []),
      unlock: loc.unlock ? Object.freeze({ ...loc.unlock }) : null,
    });
    locationsById.set(frozen.id, frozen);
    locationsByDistrict.get(frozen.districtId).push(frozen);
    locations.push(frozen);
  }

  const defaultLocationId = raw.defaultLocationId ?? locations[0].id;
  if (!locationsById.has(defaultLocationId)) {
    throw new Error(`defaultLocationId "${defaultLocationId}" does not exist`);
  }

  const npcsRaw = Array.isArray(raw.npcs) ? raw.npcs : [];
  const npcsById = new Map();
  const npcs = [];
  const slotOccupancy = new Map(); // `${slot}:${locationId}` -> count

  for (const npc of npcsRaw) {
    if (!npc || typeof npc.id !== 'string' || !npc.id.trim()) {
      throw new TypeError('Every NPC must have a non-empty string id');
    }
    if (npcsById.has(npc.id)) {
      throw new Error(`Duplicate NPC id: "${npc.id}"`);
    }
    if (typeof npc.name !== 'string' || !npc.name.trim()) {
      throw new TypeError(`NPC "${npc.id}" must have a non-empty name`);
    }
    const kind = npc.kind ?? 'resident';
    if (!VALID_NPC_KINDS.has(kind)) {
      throw new RangeError(`NPC "${npc.id}" has unsupported kind "${kind}"`);
    }
    if (!locationsById.has(npc.homeLocationId)) {
      throw new Error(`NPC "${npc.id}" references unknown homeLocationId "${npc.homeLocationId}"`);
    }
    if (cast && kind === 'confidant') {
      const castId = npc.castId ?? npc.id;
      if (!cast.charactersById.has(castId)) {
        throw new Error(`Confidant NPC "${npc.id}" references unknown castId "${castId}"`);
      }
    }

    const scheduleObj = {};
    for (const slot of slots) {
      const targetLocId = npc.schedule?.[slot] ?? npc.homeLocationId;
      if (!locationsById.has(targetLocId)) {
        throw new Error(`NPC "${npc.id}" schedule for "${slot}" references unknown location "${targetLocId}"`);
      }
      scheduleObj[slot] = targetLocId;
      const key = `${slot}:${targetLocId}`;
      const nextCount = (slotOccupancy.get(key) ?? 0) + 1;
      const locCap = locationsById.get(targetLocId).npcCapacity;
      if (nextCount > locCap) {
        throw new Error(
          `Location "${targetLocId}" exceeds npcCapacity (${locCap}) during "${slot}"`
        );
      }
      slotOccupancy.set(key, nextCount);
    }

    const sceneOverridesObj = {};
    for (const [sceneId, locId] of Object.entries(npc.sceneOverrides || {})) {
      if (!locationsById.has(locId)) {
        throw new Error(`NPC "${npc.id}" sceneOverride "${sceneId}" references unknown location "${locId}"`);
      }
      sceneOverridesObj[sceneId] = locId;
    }

    const frozen = Object.freeze({
      ...npc,
      kind,
      schedule: Object.freeze(scheduleObj),
      sceneOverrides: Object.freeze(sceneOverridesObj),
    });
    npcsById.set(frozen.id, frozen);
    npcs.push(frozen);
  }

  // Optional cast cross-check: ensure every cast character is placed in the town.
  if (cast) {
    for (const ch of cast.characters) {
      if (!npcsById.has(ch.id)) {
        throw new Error(`Cast character "${ch.id}" is missing from town NPC placements`);
      }
    }
  }

  const frozenLocationsByDistrict = new Map();
  for (const [dId, list] of locationsByDistrict.entries()) {
    frozenLocationsByDistrict.set(dId, Object.freeze(list));
  }

  return Object.freeze({
    schemaVersion: raw.schemaVersion ?? 1,
    id: raw.id,
    name: raw.name ?? raw.id,
    subtitle: raw.subtitle ?? '',
    defaultDistrictId,
    defaultLocationId,
    slots: Object.freeze(slots),
    districts: Object.freeze(districts),
    districtsById,
    locations: Object.freeze(locations),
    locationsById,
    locationsByDistrict: frozenLocationsByDistrict,
    npcs: Object.freeze(npcs),
    npcsById,
  });
}

/**
 * Load and validate data/town.json from disk.
 */
export function loadTown(filePath = DEFAULT_TOWN_PATH, { cast = null } = {}) {
  const raw = JSON.parse(readFileSync(filePath, 'utf8'));
  return validateTown(raw, { cast });
}

export function getDistrict(town, districtId) {
  const district = town.districtsById.get(districtId);
  if (!district) {
    const err = new Error(`Unknown district id: "${districtId}"`);
    err.code = 'UNKNOWN_DISTRICT';
    throw err;
  }
  return district;
}

export function getLocation(town, locationId) {
  const location = town.locationsById.get(locationId);
  if (!location) {
    const err = new Error(`Unknown location id: "${locationId}"`);
    err.code = 'UNKNOWN_LOCATION';
    throw err;
  }
  return location;
}

export function listDistrictLocations(town, districtId) {
  getDistrict(town, districtId);
  return town.locationsByDistrict.get(districtId) ?? [];
}

export function getDistrictConnections(town, districtId) {
  const district = getDistrict(town, districtId);
  return district.connections.map((id) => town.districtsById.get(id));
}
