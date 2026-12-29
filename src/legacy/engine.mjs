// Deterministic state engine for generational continuity, child aging, heirlooms, and succession.

import { getLifeStage } from './catalog.mjs';

function ageFromCycles(cycles, cyclesPerYear) {
  return Math.floor(cycles / cyclesPerYear);
}

export function createLegacyState(
  config,
  { founderName, founderAge = 22, founderTrackId = null, startCycle = 1 } = {}
) {
  if (typeof founderName !== 'string' || !founderName.trim()) {
    throw new TypeError('founderName must be a non-empty string');
  }
  if (!Number.isSafeInteger(founderAge) || founderAge < config.calendar.minHeirAge) {
    throw new RangeError(`founderAge must be an integer >= ${config.calendar.minHeirAge}`);
  }
  const cpy = config.calendar.cyclesPerYear;
  return {
    generation: 1,
    currentCycle: startCycle,
    activeShopkeeper: {
      id: 'founder-gen-1',
      name: founderName.trim(),
      ageCycles: founderAge * cpy,
      ageYears: founderAge,
      lifeStageId: getLifeStage(config, founderAge).id,
      trackId: founderTrackId,
      traits: [],
      partnerId: null,
    },
    children: [],
    heirlooms: [],
    archive: [],
    milestones: [],
  };
}

export function addChild(
  state,
  config,
  { id, name, otherParentId = null, traitIds = [] } = {}
) {
  if (typeof id !== 'string' || !id.trim()) {
    throw new TypeError('Child id must be a non-empty string');
  }
  if (typeof name !== 'string' || !name.trim()) {
    throw new TypeError('Child name must be a non-empty string');
  }
  if (state.children.some((c) => c.id === id)) {
    throw new Error(`Duplicate child id: "${id}"`);
  }
  for (const tId of traitIds) {
    if (!config.traitsById.has(tId)) {
      throw new Error(`Unknown legacy trait id: "${tId}"`);
    }
  }

  const stage = getLifeStage(config, 0);
  const child = {
    id: id.trim(),
    name: name.trim(),
    otherParentId,
    birthCycle: state.currentCycle,
    ageCycles: 0,
    ageYears: 0,
    lifeStageId: stage.id,
    traits: [...new Set(traitIds)],
    generationBorn: state.generation,
  };
  state.children.push(child);
  state.milestones.push({
    cycle: state.currentCycle,
    type: 'child_born',
    personId: child.id,
    personName: child.name,
    lifeStageId: stage.id,
  });
  return child;
}

export function recordHeirloom(state, config, heirloomId) {
  if (!config.heirloomsById.has(heirloomId)) {
    throw new Error(`Unknown heirloom id: "${heirloomId}"`);
  }
  if (state.heirlooms.includes(heirloomId)) {
    return false;
  }
  if (state.heirlooms.length >= config.inheritance.maxHeirlooms) {
    const err = new Error(`Heirloom shelf is full (max ${config.inheritance.maxHeirlooms})`);
    err.code = 'HEIRLOOM_LIMIT';
    throw err;
  }
  state.heirlooms.push(heirloomId);
  return true;
}

export function advanceLegacyCycles(state, config, deltaCycles = 1) {
  if (!Number.isSafeInteger(deltaCycles) || deltaCycles < 0) {
    throw new RangeError('deltaCycles must be a non-negative integer');
  }
  const cpy = config.calendar.cyclesPerYear;
  const maxAge = config.lifeStages[config.lifeStages.length - 1].maxAge;

  // Pre-validate every person's final age against the catalog ceiling before mutating state
  // so an age-limit error can never partially advance the household.
  const keeperFinalAge = ageFromCycles(state.activeShopkeeper.ageCycles + deltaCycles, cpy);
  getLifeStage(config, keeperFinalAge);
  if (keeperFinalAge > maxAge) {
    throw new RangeError(`Age ${keeperFinalAge} exceeds maximum configured life stage age ${maxAge}`);
  }
  for (const child of state.children) {
    const childFinalAge = ageFromCycles(child.ageCycles + deltaCycles, cpy);
    getLifeStage(config, childFinalAge);
    if (childFinalAge > maxAge) {
      throw new RangeError(`Age ${childFinalAge} exceeds maximum configured life stage age ${maxAge}`);
    }
  }

  const events = [];

  // Step one cycle at a time so batch and single-cycle advances emit identical milestones at exact cycles.
  for (let step = 0; step < deltaCycles; step += 1) {
    state.currentCycle += 1;

    // Age active shopkeeper
    const keeper = state.activeShopkeeper;
    keeper.ageCycles += 1;
    const prevKeeperStage = keeper.lifeStageId;
    keeper.ageYears = ageFromCycles(keeper.ageCycles, cpy);
    keeper.lifeStageId = getLifeStage(config, keeper.ageYears).id;
    if (keeper.lifeStageId !== prevKeeperStage) {
      const ev = {
        cycle: state.currentCycle,
        type: 'stage_up',
        personId: keeper.id,
        personName: keeper.name,
        fromStage: prevKeeperStage,
        toStage: keeper.lifeStageId,
        ageYears: keeper.ageYears,
      };
      state.milestones.push(ev);
      events.push(ev);
    }
    if (
      keeper.ageYears >= config.calendar.elderThresholdAge &&
      !state.milestones.some((m) => m.type === 'elder_reached' && m.personId === keeper.id)
    ) {
      const ev = {
        cycle: state.currentCycle,
        type: 'elder_reached',
        personId: keeper.id,
        personName: keeper.name,
        ageYears: keeper.ageYears,
      };
      state.milestones.push(ev);
      events.push(ev);
    }

    // Age every child
    for (const child of state.children) {
      child.ageCycles += 1;
      const prevStage = child.lifeStageId;
      child.ageYears = ageFromCycles(child.ageCycles, cpy);
      child.lifeStageId = getLifeStage(config, child.ageYears).id;
      if (child.lifeStageId !== prevStage) {
        const ev = {
          cycle: state.currentCycle,
          type: 'stage_up',
          personId: child.id,
          personName: child.name,
          fromStage: prevStage,
          toStage: child.lifeStageId,
          ageYears: child.ageYears,
        };
        state.milestones.push(ev);
        events.push(ev);
      }
    }
  }

  return events;
}

export function getLegacyHouseholdBonuses(state, config) {
  let hearthMoraleBonus = 0;
  let visitorDelta = 0;
  let counterValuationBonus = 0;
  let auditReliefCents = 0;

  for (const child of state.children) {
    const stage = getLifeStage(config, child.ageYears);
    hearthMoraleBonus += stage.perks.hearthMoraleBonus ?? 0;
    visitorDelta += stage.perks.visitorDelta ?? 0;
    counterValuationBonus += stage.perks.counterValuationBonus ?? 0;
    auditReliefCents += stage.perks.auditReliefCents ?? 0;
  }

  return {
    hearthMoraleBonus,
    visitorDelta,
    counterValuationBonus: Number(counterValuationBonus.toFixed(4)),
    auditReliefCents,
    eligibleHeirs: state.children
      .filter(
        (c) =>
          c.generationBorn === state.generation &&
          getLifeStage(config, c.ageYears).canInherit &&
          c.ageYears >= config.calendar.minHeirAge
      )
      .map((c) => c.id),
  };
}

/**
 * Atomically pass The Brass Ledger to an eligible adult child (age >= minHeirAge)
 * born to the current generation. Throws without mutating state if the heir is
 * missing, underage, or from a different generation (e.g. a sibling).
 */
export function passLedgerToHeir(
  state,
  config,
  heirId,
  { goldCents = 0, inventory = {}, trusts = {}, businessTrackId = null } = {}
) {
  const heirIndex = state.children.findIndex((c) => c.id === heirId);
  if (heirIndex === -1) {
    const err = new Error(`Unknown heir id: "${heirId}"`);
    err.code = 'UNKNOWN_HEIR';
    throw err;
  }
  const heir = state.children[heirIndex];
  if (heir.generationBorn !== state.generation) {
    const err = new Error(
      `Child "${heir.name}" (born to generation ${heir.generationBorn}) cannot inherit from generation ${state.generation}`
    );
    err.code = 'HEIR_WRONG_GENERATION';
    throw err;
  }
  const stage = getLifeStage(config, heir.ageYears);
  if (!stage.canInherit || heir.ageYears < config.calendar.minHeirAge) {
    const err = new Error(
      `Child "${heir.name}" (age ${heir.ageYears}) is too young to inherit The Brass Ledger (min ${config.calendar.minHeirAge})`
    );
    err.code = 'HEIR_UNDERAGE';
    throw err;
  }

  let carryoverBonus = 0;
  let trustBonus = 0;
  for (const hId of state.heirlooms) {
    const h = config.heirloomsById.get(hId);
    carryoverBonus += h?.goldCarryoverBonus ?? 0;
    trustBonus += h?.inheritedTrustBonus ?? 0;
  }
  for (const tId of heir.traits) {
    const t = config.traitsById.get(tId);
    carryoverBonus += t?.bonus?.goldCarryoverBonus ?? 0;
  }

  const effectiveGoldRatio = Math.min(1, config.inheritance.goldCarryoverRatio + carryoverBonus);
  const inheritedGoldCents = Math.floor(Math.max(0, goldCents) * effectiveGoldRatio);

  const inheritedTrusts = {};
  for (const [npcId, trustVal] of Object.entries(trusts || {})) {
    const baseInherited = Math.floor(
      Math.max(0, trustVal) * config.inheritance.inheritedTrustRatio
    );
    inheritedTrusts[npcId] = Math.min(
      config.inheritance.maxInheritedTrust,
      baseInherited + (trustVal > 0 ? trustBonus : 0)
    );
  }

  const inheritedInventory = {};
  for (const [goodId, qty] of Object.entries(inventory || {})) {
    if (qty > 0) inheritedInventory[goodId] = qty;
  }

  const previousKeeper = state.activeShopkeeper;
  state.archive.push({
    generation: state.generation,
    name: previousKeeper.name,
    retiredAtCycle: state.currentCycle,
    retiredAtAge: previousKeeper.ageYears,
    trackId: previousKeeper.trackId,
    passedToHeirId: heir.id,
    passedToHeirName: heir.name,
  });

  state.children.splice(heirIndex, 1);
  state.generation += 1;
  state.activeShopkeeper = {
    id: heir.id,
    name: heir.name,
    ageCycles: heir.ageCycles,
    ageYears: heir.ageYears,
    lifeStageId: stage.id,
    trackId: config.inheritance.preserveBusinessTrack
      ? (businessTrackId ?? previousKeeper.trackId)
      : null,
    traits: [...heir.traits],
    partnerId: null,
  };
  state.milestones.push({
    cycle: state.currentCycle,
    type: 'succession',
    generation: state.generation,
    fromName: previousKeeper.name,
    toName: heir.name,
    inheritedGoldCents,
    effectiveGoldRatio,
  });

  return {
    generation: state.generation,
    newKeeper: { ...state.activeShopkeeper },
    inheritedGoldCents,
    effectiveGoldRatio,
    estateFeeCents: Math.max(0, goldCents) - inheritedGoldCents,
    inheritedInventory,
    inheritedTrusts,
    heirloomsKept: [...state.heirlooms],
  };
}
