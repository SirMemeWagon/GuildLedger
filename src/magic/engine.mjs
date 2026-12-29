// Deterministic casting engine for mundane shop charms and unpredictable drift quirks.

import { getCharm } from './catalog.mjs';

export function computeDriftRisk(
  config,
  charm,
  { castsToday = 0, tidePressure = 0, enchantedTrack = false } = {}
) {
  const raw =
    charm.baseDriftRisk +
    Math.max(0, castsToday) * config.rules.baseFatiguePerRepeatCast +
    Math.max(0, tidePressure) -
    (enchantedTrack ? config.rules.enchantingTrackStabilityBonus : 0);

  return Number(
    Math.min(config.rules.maxDriftRisk, Math.max(config.rules.minDriftRisk, raw)).toFixed(4)
  );
}

/**
 * Cast a mundane shop charm with optional Vault tide pressure & daily repeat fatigue.
 * Uses `Math.random` by default so drift risk behaves unpredictably in live play;
 * pass a seeded `rng` function returning [0, 1) for deterministic tests or runs.
 */
export function castShopCharm(
  config,
  charmId,
  { rng = Math.random, castsToday = 0, tidePressure = 0, enchantedTrack = false } = {}
) {
  if (typeof rng !== 'function') {
    throw new TypeError('castShopCharm rng must be a function returning [0, 1)');
  }
  const charm = getCharm(config, charmId);
  const driftRisk = computeDriftRisk(config, charm, {
    castsToday,
    tidePressure,
    enchantedTrack,
  });

  const roll = rng();
  if (roll < driftRisk) {
    const quirkIndex = Math.floor(rng() * charm.quirkIds.length) % charm.quirkIds.length;
    const quirk = config.quirksById.get(charm.quirkIds[quirkIndex]);
    return {
      charmId: charm.id,
      charmName: charm.name,
      outcome: 'quirk',
      driftRisk,
      roll,
      quirk,
      modifiers: {
        acceptBonus: Number(((charm.modifiers.acceptBonus ?? 0) + (quirk.modifiers.acceptBonus ?? 0)).toFixed(4)),
        valuationBonus: Number(
          ((charm.modifiers.valuationBonus ?? 0) + (quirk.modifiers.valuationBonus ?? 0)).toFixed(4)
        ),
        visitorDelta: (charm.modifiers.visitorDelta ?? 0) + (quirk.modifiers.visitorDelta ?? 0),
      },
      omenTriggered: Boolean(quirk.omenTriggered),
    };
  }

  return {
    charmId: charm.id,
    charmName: charm.name,
    outcome: 'steady',
    driftRisk,
    roll,
    quirk: null,
    modifiers: {
      acceptBonus: charm.modifiers.acceptBonus ?? 0,
      valuationBonus: charm.modifiers.valuationBonus ?? 0,
      visitorDelta: charm.modifiers.visitorDelta ?? 0,
    },
    omenTriggered: false,
  };
}

export function aggregateCharmModifiers(results = []) {
  let acceptBonus = 0;
  let valuationBonus = 0;
  let visitorDelta = 0;
  let quirksCount = 0;
  let omenTriggered = false;

  for (const r of results) {
    acceptBonus += r?.modifiers?.acceptBonus ?? 0;
    valuationBonus += r?.modifiers?.valuationBonus ?? 0;
    visitorDelta += r?.modifiers?.visitorDelta ?? 0;
    if (r?.outcome === 'quirk') quirksCount += 1;
    if (r?.omenTriggered) omenTriggered = true;
  }

  return {
    acceptBonus: Number(acceptBonus.toFixed(4)),
    valuationBonus: Number(valuationBonus.toFixed(4)),
    visitorDelta,
    quirksCount,
    omenTriggered,
  };
}
