import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const DEFAULT_BUSINESS_TRACKS_PATH = fileURLToPath(
  new URL('../../data/business-tracks.json', import.meta.url),
);

export const REQUIRED_BUSINESS_TRACK_IDS = [
  'smithing',
  'tailoring',
  'enchanting',
  'mining',
  'jeweller',
];

const NUMERIC_MODIFIER_KEYS = [
  'wholesaleRatioDelta',
  'valuationMult',
  'acceptProbDelta',
  'priceElasticityDelta',
  'visitorBonus',
  'upkeepPerDayCents',
  'auditTargetMult',
  'delveLootBonus',
  'delveHazardDelta',
  'rareFindDelta',
  'bondGainMult',
  'stockCapDelta',
];

export function validateBusinessTrackCatalog(raw) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.tracks)) {
    throw new Error('Business track catalog must contain a tracks array');
  }

  const seenIds = new Set();
  const seenPerkIds = new Set();
  const seenDrawbackIds = new Set();
  const byId = new Map();

  for (const track of raw.tracks) {
    if (!track || typeof track !== 'object') {
      throw new Error('Each business track must be an object');
    }
    if (typeof track.id !== 'string' || track.id.trim().length === 0) {
      throw new Error('Every business track must have a non-empty string id');
    }
    if (seenIds.has(track.id)) {
      throw new Error(`Duplicate business track id: ${track.id}`);
    }
    seenIds.add(track.id);

    if (typeof track.name !== 'string' || track.name.trim().length === 0) {
      throw new Error(`Business track ${track.id} must have a name`);
    }
    if (!Array.isArray(track.perks) || track.perks.length === 0) {
      throw new Error(`Business track ${track.id} must define at least one perk`);
    }
    if (!Array.isArray(track.drawbacks) || track.drawbacks.length === 0) {
      throw new Error(`Business track ${track.id} must define at least one drawback`);
    }

    for (const perk of track.perks) {
      if (!perk?.id || !perk?.label || !perk?.description) {
        throw new Error(`Business track ${track.id} has an incomplete perk`);
      }
      if (seenPerkIds.has(perk.id)) {
        throw new Error(`Duplicate perk id across tracks: ${perk.id}`);
      }
      seenPerkIds.add(perk.id);
    }

    for (const drawback of track.drawbacks) {
      if (!drawback?.id || !drawback?.label || !drawback?.description) {
        throw new Error(`Business track ${track.id} has an incomplete drawback`);
      }
      if (seenDrawbackIds.has(drawback.id)) {
        throw new Error(`Duplicate drawback id across tracks: ${drawback.id}`);
      }
      seenDrawbackIds.add(drawback.id);
    }

    if (!track.modifiers || typeof track.modifiers !== 'object') {
      throw new Error(`Business track ${track.id} must define modifiers`);
    }
    for (const key of NUMERIC_MODIFIER_KEYS) {
      if (typeof track.modifiers[key] !== 'number' || !Number.isFinite(track.modifiers[key])) {
        throw new Error(`Business track ${track.id} modifier "${key}" must be a finite number`);
      }
    }
    if (track.modifiers.valuationMult <= 0) {
      throw new Error(`Business track ${track.id} valuationMult must be > 0`);
    }
    if (track.modifiers.auditTargetMult <= 0) {
      throw new Error(`Business track ${track.id} auditTargetMult must be > 0`);
    }
    if (track.modifiers.bondGainMult <= 0) {
      throw new Error(`Business track ${track.id} bondGainMult must be > 0`);
    }

    byId.set(track.id, track);
  }

  for (const requiredId of REQUIRED_BUSINESS_TRACK_IDS) {
    if (!byId.has(requiredId)) {
      throw new Error(`Missing required business track: ${requiredId}`);
    }
  }

  return {
    schemaVersion: raw.schemaVersion ?? 1,
    tracks: raw.tracks.map((t) => ({ ...t })),
    byId,
  };
}

export function loadBusinessTracks(path = DEFAULT_BUSINESS_TRACKS_PATH) {
  const raw = JSON.parse(readFileSync(path, 'utf8'));
  return validateBusinessTrackCatalog(raw);
}

export function listBusinessTracks(catalog) {
  const active = catalog ?? loadBusinessTracks();
  return [...active.tracks];
}

export function getBusinessTrack(catalog, trackId) {
  const active = catalog ?? loadBusinessTracks();
  const track = active.byId.get(trackId);
  if (!track) {
    throw new Error(`Unknown business track: ${trackId}`);
  }
  return track;
}

export function applyTrackModifiers(baseContext, track) {
  if (!track || typeof track !== 'object' || !track.modifiers) {
    throw new Error('applyTrackModifiers requires a valid track');
  }
  const m = track.modifiers;
  const category = baseContext.category ?? null;
  const categoryMult =
    category && m.categoryValuationMult && Object.hasOwn(m.categoryValuationMult, category)
      ? m.categoryValuationMult[category]
      : 1.0;

  const baseWholesaleRatio = baseContext.wholesaleRatio ?? 0.82;
  const baseValuationMult = baseContext.valuationMult ?? 1.0;
  const baseAcceptProb = baseContext.acceptProb ?? 0.8;
  const baseElasticity = baseContext.priceElasticity ?? 1.2;
  const baseVisitors = baseContext.visitors ?? 4;
  const baseUpkeepCents = baseContext.upkeepPerDayCents ?? 0;
  const baseAuditTargetCents = baseContext.auditTargetCents ?? 100000;
  const baseDelveLoot = baseContext.delveLoot ?? 1;
  const baseDelveHazard = baseContext.delveHazard ?? 0.35;
  const baseRareFind = baseContext.rareFindChance ?? 0.15;
  const baseBondGainMult = baseContext.bondGainMult ?? 1.0;
  const baseStockCap = baseContext.stockCap ?? 20;

  const wholesaleRatio = Math.max(0.1, Math.min(1.5, Number((baseWholesaleRatio + m.wholesaleRatioDelta).toFixed(4))));
  const valuationMult = Number((baseValuationMult * m.valuationMult * categoryMult).toFixed(4));
  const acceptProb = Math.max(0, Math.min(1, Number((baseAcceptProb + m.acceptProbDelta).toFixed(4))));
  const priceElasticity = Math.max(0.1, Number((baseElasticity + m.priceElasticityDelta).toFixed(4)));
  const visitors = Math.max(1, baseVisitors + m.visitorBonus);
  const upkeepPerDayCents = Math.max(0, baseUpkeepCents + m.upkeepPerDayCents);
  const auditTargetCents = Math.max(1, Math.round(baseAuditTargetCents * m.auditTargetMult));
  const delveLoot = Math.max(0, baseDelveLoot + m.delveLootBonus);
  const delveHazard = Math.max(0, Math.min(1, Number((baseDelveHazard + m.delveHazardDelta).toFixed(4))));
  const rareFindChance = Math.max(0, Math.min(1, Number((baseRareFind + m.rareFindDelta).toFixed(4))));
  const bondGainMult = Number((baseBondGainMult * m.bondGainMult).toFixed(4));
  const stockCap = Math.max(1, baseStockCap + m.stockCapDelta);

  return {
    trackId: track.id,
    trackName: track.name,
    category,
    wholesaleRatio,
    valuationMult,
    acceptProb,
    priceElasticity,
    visitors,
    upkeepPerDayCents,
    auditTargetCents,
    delveLoot,
    delveHazard,
    rareFindChance,
    bondGainMult,
    stockCap,
    appliedPerks: track.perks.map((p) => p.label),
    appliedDrawbacks: track.drawbacks.map((d) => d.label),
  };
}

export function switchBusinessTrack(state, trackId, catalog, options = {}) {
  if (!state || typeof state !== 'object') {
    throw new Error('switchBusinessTrack requires a state object');
  }
  const active = catalog ?? loadBusinessTracks();
  const track = getBusinessTrack(active, trackId);
  const currentTrackId = state.businessTrackId ?? null;

  if (currentTrackId === track.id) {
    return {
      changed: false,
      previousTrackId: currentTrackId,
      trackId: track.id,
      costCents: 0,
      state,
    };
  }

  const chargeFee = options.free ? false : currentTrackId !== null;
  const costCents = chargeFee ? (track.switchCostCents ?? 0) : (track.startingCostCents ?? 0);
  const currentGoldCents = state.goldCents ?? 0;

  if (costCents > 0 && currentGoldCents < costCents) {
    throw new Error(
      `Insufficient gold to switch to ${track.name}: need ${costCents} cents, have ${currentGoldCents} cents`,
    );
  }

  const nextGoldCents = currentGoldCents - costCents;
  const nextState = {
    ...state,
    goldCents: nextGoldCents,
    businessTrackId: track.id,
    businessTrackHistory: [...(state.businessTrackHistory ?? []), track.id],
  };

  let ledgerEntry = null;
  if (costCents > 0 && Array.isArray(state.ledger)) {
    const seq = state.nextLedgerSeq ?? state.ledger.length + 1;
    ledgerEntry = {
      id: `tx-${String(seq).padStart(4, '0')}`,
      seq,
      day: state.day ?? 1,
      slot: state.slot ?? 'Daylight',
      type: 'BUSINESS_TRACK_SWITCH',
      goodId: null,
      qty: 0,
      unitPriceCents: 0,
      totalCents: -costCents,
      cogsCents: 0,
      profitCents: 0,
      goldBeforeCents: currentGoldCents,
      goldAfterCents: nextGoldCents,
      customerId: 'guild-charter',
      note: `Business track switch: ${currentTrackId ?? 'none'} -> ${track.id} (${track.name})`,
    };
    nextState.ledger = [...state.ledger, ledgerEntry];
    if (state.nextLedgerSeq !== undefined) {
      nextState.nextLedgerSeq = seq + 1;
    }
  }

  return {
    changed: true,
    previousTrackId: currentTrackId,
    trackId: track.id,
    costCents,
    ledgerEntry,
    state: nextState,
  };
}

export function compareBusinessTracks(catalog) {
  const active = catalog ?? loadBusinessTracks();
  return active.tracks.map((track) => ({
    id: track.id,
    name: track.name,
    guildTitle: track.guildTitle,
    districtId: track.districtId,
    linkedConfidant: track.linkedConfidant,
    perks: track.perks.map((p) => p.label),
    drawbacks: track.drawbacks.map((d) => d.label),
    upkeepPerDayCents: track.modifiers.upkeepPerDayCents,
    wholesaleRatioDelta: track.modifiers.wholesaleRatioDelta,
    visitorBonus: track.modifiers.visitorBonus,
  }));
}
