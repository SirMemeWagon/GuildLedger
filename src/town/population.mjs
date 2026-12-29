// Runtime town population, unlock checks, NPC scheduling, and dynamic placement helpers.

import { getPendingScenes } from '../bonds/track.mjs';
import { getBondRank } from '../sim/audit.mjs';
import { getLocation, validateTown } from './catalog.mjs';

/**
 * Check whether a town venue is currently unlocked for the given simulation state.
 */
export function isLocationUnlocked(location, state = null, { cast = null } = {}) {
  if (!location.unlock) return true;
  if (!state) return false;

  const { unlock } = location;
  const day = state.calendar?.day ?? state.shop?.day ?? 1;
  const cycle = state.calendar?.cycle ?? 1;

  if (unlock.type === 'tier2') {
    if (state.calendar?.tier2Unlocked) return true;
    const orinRank = getBondRank(state.trust?.orin ?? 0, state.calendar?.config?.trustThresholds);
    return cycle > 1 || day >= (state.calendar?.config?.tier2UnlockDay ?? 4) || orinRank >= 1;
  }

  if (unlock.type === 'bondRank') {
    const trust = state.trust?.[unlock.characterId] ?? 0;
    const rank = getBondRank(trust, state.calendar?.config?.trustThresholds);
    return rank >= (unlock.minRank ?? 1);
  }

  if (unlock.type === 'day') {
    return cycle > 1 || day >= (unlock.minDay ?? 1);
  }

  if (unlock.type === 'flag') {
    return Boolean(state.bondTrack?.flags?.[unlock.flag]);
  }

  void cast;
  return true;
}

/**
 * Resolve which location an NPC occupies during the current slot/state.
 * If the NPC is a Confidant with a pending threshold scene whose override venue is unlocked,
 * they automatically move to that scene venue so the player can find them there.
 */
export function resolveNpcPlacement(town, npc, state = null, { cast = null } = {}) {
  const slot = state?.calendar?.slot ?? state?.shop?.slot ?? town.slots[0] ?? 'Daylight';
  let locationId = npc.schedule?.[slot] ?? npc.homeLocationId;
  let pendingSceneId = null;

  if (npc.kind === 'confidant' && cast && state?.bondTrack) {
    const pending = getPendingScenes(state, cast, npc.castId ?? npc.id);
    if (pending.length > 0) {
      const nextScene = pending[0];
      pendingSceneId = nextScene.sceneId;
      const overrideLocId = npc.sceneOverrides?.[nextScene.sceneId];
      if (overrideLocId && isLocationUnlocked(getLocation(town, overrideLocId), state, { cast })) {
        locationId = overrideLocId;
      }
    }
  }

  // Fallback to homeLocationId if scheduled venue is currently locked.
  const targetLoc = getLocation(town, locationId);
  if (!isLocationUnlocked(targetLoc, state, { cast })) {
    locationId = npc.homeLocationId;
  }

  return {
    npcId: npc.id,
    name: npc.name,
    title: npc.title ?? '',
    kind: npc.kind,
    role: npc.role ?? (npc.kind === 'confidant' ? 'confidant' : 'resident'),
    castId: npc.castId ?? null,
    locationId,
    districtId: getLocation(town, locationId).districtId,
    slot,
    pendingSceneId,
    idleLine: npc.idleLine ?? '',
  };
}

/**
 * List every NPC currently occupying a specific town location.
 */
export function getLocationOccupants(town, locationId, state = null, { cast = null } = {}) {
  getLocation(town, locationId);
  return town.npcs
    .map((npc) => resolveNpcPlacement(town, npc, state, { cast }))
    .filter((placement) => placement.locationId === locationId);
}

/**
 * Find the current location and placement record for an NPC id.
 */
export function findNpcLocation(town, npcId, state = null, { cast = null } = {}) {
  const npc = town.npcsById.get(npcId);
  if (!npc) {
    const err = new Error(`Unknown NPC id: "${npcId}"`);
    err.code = 'UNKNOWN_NPC';
    throw err;
  }
  return resolveNpcPlacement(town, npc, state, { cast });
}

/**
 * Return a full UI-ready snapshot of the town, all districts, venues, NPC occupants,
 * remaining capacity slots, pending Confidant scenes, and current calendar/trend context.
 */
export function getTownSnapshot(town, state = null, { cast = null } = {}) {
  const slot = state?.calendar?.slot ?? state?.shop?.slot ?? town.slots[0] ?? 'Daylight';
  const day = state?.calendar?.day ?? state?.shop?.day ?? 1;
  const cycle = state?.calendar?.cycle ?? 1;
  const placements = town.npcs.map((npc) => resolveNpcPlacement(town, npc, state, { cast }));

  const occupantsByLoc = new Map(town.locations.map((loc) => [loc.id, []]));
  for (const p of placements) {
    occupantsByLoc.get(p.locationId)?.push(p);
  }

  const locations = town.locations.map((loc) => {
    const occupants = occupantsByLoc.get(loc.id) ?? [];
    return {
      id: loc.id,
      districtId: loc.districtId,
      name: loc.name,
      kind: loc.kind,
      description: loc.description,
      actions: [...loc.actions],
      unlocked: isLocationUnlocked(loc, state, { cast }),
      npcCapacity: loc.npcCapacity,
      openSlots: Math.max(0, loc.npcCapacity - occupants.length),
      map: { ...loc.map },
      occupants,
      confidants: occupants.filter((o) => o.kind === 'confidant'),
      residents: occupants.filter((o) => o.kind !== 'confidant'),
      hasPendingScene: occupants.some((o) => Boolean(o.pendingSceneId)),
    };
  });

  const districts = town.districts.map((d) => ({
    id: d.id,
    name: d.name,
    description: d.description,
    atmosphere: d.atmosphere,
    map: { ...d.map },
    connections: [...d.connections],
    locations: locations.filter((l) => l.districtId === d.id),
  }));

  return {
    id: town.id,
    name: town.name,
    subtitle: town.subtitle,
    cycle,
    day,
    slot,
    trend: state?.calendar?.trend ?? state?.shop?.trend ?? null,
    warning: state?.calendar?.warning ?? null,
    totalNpcs: placements.length,
    confidantCount: placements.filter((p) => p.kind === 'confidant').length,
    residentCount: placements.filter((p) => p.kind !== 'confidant').length,
    pendingSceneCount: placements.filter((p) => Boolean(p.pendingSceneId)).length,
    districts,
    locations,
    placements,
  };
}

/**
 * Report remaining open NPC capacity slots per venue during each time slot.
 * Useful when populating new Confidants, wandering merchants, or festival visitors.
 */
export function listAvailableNpcSlots(town) {
  return town.locations.map((loc) => {
    const bySlot = {};
    for (const slot of town.slots) {
      const used = town.npcs.filter((n) => (n.schedule?.[slot] ?? n.homeLocationId) === loc.id).length;
      bySlot[slot] = { used, capacity: loc.npcCapacity, open: Math.max(0, loc.npcCapacity - used) };
    }
    return {
      locationId: loc.id,
      districtId: loc.districtId,
      name: loc.name,
      capacity: loc.npcCapacity,
      bySlot,
    };
  });
}

/**
 * Return a new validated town copy with an additional NPC populated into the town.
 * Does not mutate the input `town` object.
 */
export function populateNpc(town, npcDef, { cast = null } = {}) {
  if (!npcDef || typeof npcDef !== 'object') {
    throw new TypeError('populateNpc requires an NPC definition object');
  }
  const raw = {
    schemaVersion: town.schemaVersion,
    id: town.id,
    name: town.name,
    subtitle: town.subtitle,
    defaultDistrictId: town.defaultDistrictId,
    defaultLocationId: town.defaultLocationId,
    slots: [...town.slots],
    districts: town.districts.map((d) => ({
      ...d,
      map: { ...d.map },
      connections: [...d.connections],
    })),
    locations: town.locations.map((l) => ({
      ...l,
      map: { ...l.map },
      actions: [...l.actions],
      sceneAliases: [...l.sceneAliases],
      unlock: l.unlock ? { ...l.unlock } : null,
    })),
    npcs: [
      ...town.npcs.map((n) => ({
        ...n,
        schedule: { ...n.schedule },
        sceneOverrides: { ...n.sceneOverrides },
      })),
      {
        ...npcDef,
        schedule: npcDef.schedule ? { ...npcDef.schedule } : undefined,
        sceneOverrides: npcDef.sceneOverrides ? { ...npcDef.sceneOverrides } : undefined,
      },
    ],
  };

  return validateTown(raw, { cast });
}
