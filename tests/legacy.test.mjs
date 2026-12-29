import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  addChild,
  advanceLegacyCycles,
  createLegacyState,
  getLegacyHouseholdBonuses,
  getLifeStage,
  loadLegacyConfig,
  passLedgerToHeir,
  recordHeirloom,
  validateLegacyConfig,
} from '../src/legacy/index.mjs';

const DATA_LEGACY_PATH = fileURLToPath(new URL('../data/legacy.json', import.meta.url));
const GODOT_LEGACY_PATH = fileURLToPath(new URL('../godot/data/legacy.json', import.meta.url));

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('legacy config and Godot parity', () => {
  const config = loadLegacyConfig();

  it('keeps data/legacy.json and godot/data/legacy.json in exact SHA-256 parity', () => {
    assert.equal(sha256(DATA_LEGACY_PATH), sha256(GODOT_LEGACY_PATH));
  });

  it('enforces safe age boundaries and ordered life stages', () => {
    assert.equal(config.calendar.minRomanceAge, 18);
    assert.equal(config.calendar.minHeirAge, 18);
    assert.deepEqual(
      config.lifeStages.map((s) => s.id),
      ['infant', 'child', 'apprentice', 'youth', 'adult']
    );
    assert.equal(getLifeStage(config, 0).id, 'infant');
    assert.equal(getLifeStage(config, 5).id, 'child');
    assert.equal(getLifeStage(config, 10).id, 'apprentice');
    assert.equal(getLifeStage(config, 16).id, 'youth');
    assert.equal(getLifeStage(config, 16).romanceEligible, false);
    assert.equal(getLifeStage(config, 18).canInherit, true);
  });

  it('rejects underage romance/inheritance stages, gaps, overlaps, and unmatched getLifeStage fallback', () => {
    const raw = JSON.parse(readFileSync(DATA_LEGACY_PATH, 'utf8'));
    assert.throws(
      () =>
        validateLegacyConfig({
          ...raw,
          lifeStages: raw.lifeStages.map((s) =>
            s.id === 'youth' ? { ...s, romanceEligible: true } : s
          ),
        }),
      /cannot be romanceEligible/
    );
    assert.throws(
      () =>
        validateLegacyConfig({
          ...raw,
          lifeStages: raw.lifeStages.map((s) =>
            s.id === 'apprentice' ? { ...s, canInherit: true } : s
          ),
        }),
      /cannot allow inheritance/
    );
    assert.throws(
      () =>
        validateLegacyConfig({
          ...raw,
          lifeStages: raw.lifeStages.map((s) =>
            s.id === 'youth' ? { ...s, maxAge: 16 } : s
          ),
        }),
      /Gap between life stages/
    );
    assert.throws(
      () =>
        validateLegacyConfig({
          ...raw,
          lifeStages: raw.lifeStages.map((s) =>
            s.id === 'child' ? { ...s, maxAge: 8 } : s
          ),
        }),
      /Overlapping life stages/
    );
    assert.throws(
      () =>
        getLifeStage(
          {
            ...config,
            lifeStages: config.lifeStages.map((s) =>
              s.id === 'youth' ? { ...s, maxAge: 16 } : s
            ),
          },
          17
        ),
      /No life stage matches age 17/
    );
    assert.throws(() => getLifeStage(config, 121), /No life stage matches age 121/);
    assert.throws(() => getLifeStage(config, Infinity), /finite non-negative number/);
    assert.throws(() => getLifeStage(config, Number.NaN), /finite non-negative number/);
    assert.throws(
      () =>
        validateLegacyConfig({
          ...raw,
          lifeStages: raw.lifeStages.filter((s) => s.id !== 'adult'),
        }),
      /eligible adult stage/
    );
  });

  it('rejects advances past maxAge atomically without partially mutating the household', () => {
    const state = createLegacyState(config, { founderName: 'Rowan Ledger', founderAge: 118 });
    addChild(state, config, { id: 'kid', name: 'Mira Ledger' });
    const snapshot = JSON.stringify(state);
    // 3 years * 4 cycles = 12 cycles -> founder reaches 121 (> 120 maxAge)
    assert.throws(
      () => advanceLegacyCycles(state, config, 3 * config.calendar.cyclesPerYear),
      /No life stage matches age 121/
    );
    assert.equal(JSON.stringify(state), snapshot);
  });

  it('prevents siblings from succeeding each other into generation 3 and preserves state on rejection', () => {
    const state = createLegacyState(config, { founderName: 'Rowan Ledger', founderAge: 24 });
    addChild(state, config, { id: 'sib-a', name: 'Asha Ledger', otherParentId: 'orin' });
    addChild(state, config, { id: 'sib-b', name: 'Bram Ledger', otherParentId: 'orin' });
    advanceLegacyCycles(state, config, 72);

    assert.deepEqual(getLegacyHouseholdBonuses(state, config).eligibleHeirs, ['sib-a', 'sib-b']);
    passLedgerToHeir(state, config, 'sib-a', { goldCents: 100000 });
    assert.equal(state.generation, 2);
    assert.deepEqual(getLegacyHouseholdBonuses(state, config).eligibleHeirs, []);

    const beforeSnapshot = JSON.stringify(state);
    assert.throws(
      () => passLedgerToHeir(state, config, 'sib-b', { goldCents: 100000 }),
      (err) => err.code === 'HEIR_WRONG_GENERATION'
    );
    assert.equal(JSON.stringify(state), beforeSnapshot);
  });

  it('emits identical stage milestones at exact cycles for batch 72-cycle and single-step advances', () => {
    const batchState = createLegacyState(config, { founderName: 'Rowan Ledger', founderAge: 24 });
    const stepState = createLegacyState(config, { founderName: 'Rowan Ledger', founderAge: 24 });
    addChild(batchState, config, { id: 'kid', name: 'Mira Ledger' });
    addChild(stepState, config, { id: 'kid', name: 'Mira Ledger' });

    const batchEvents = advanceLegacyCycles(batchState, config, 72);
    const stepEvents = [];
    for (let i = 0; i < 72; i += 1) {
      stepEvents.push(...advanceLegacyCycles(stepState, config, 1));
    }

    assert.deepEqual(batchEvents, stepEvents);
    assert.deepEqual(batchState.milestones, stepState.milestones);
    assert.deepEqual(
      batchEvents.map((e) => [e.toStage, e.cycle]),
      [
        ['child', 13],
        ['apprentice', 33],
        ['youth', 57],
        ['adult', 73],
      ]
    );
  });
});

describe('child aging, household perks, heirlooms, and atomic succession', () => {
  const config = loadLegacyConfig();

  it('ages a child through every life stage and records stage_up milestones', () => {
    const state = createLegacyState(config, {
      founderName: 'Rowan Ledger',
      founderAge: 24,
      founderTrackId: 'smithing',
    });
    addChild(state, config, {
      id: 'child-mira',
      name: 'Mira Ledger',
      otherParentId: 'orin',
      traitIds: ['anvil-hands', 'charter-eye'],
    });

    // Underage succession rejected without mutation.
    assert.throws(
      () => passLedgerToHeir(state, config, 'child-mira', { goldCents: 100000 }),
      (err) => err.code === 'HEIR_UNDERAGE'
    );
    assert.equal(state.generation, 1);

    // 3 years -> child
    advanceLegacyCycles(state, config, 3 * config.calendar.cyclesPerYear);
    assert.equal(state.children[0].lifeStageId, 'child');

    // +5 years (8 total) -> apprentice
    advanceLegacyCycles(state, config, 5 * config.calendar.cyclesPerYear);
    assert.equal(state.children[0].lifeStageId, 'apprentice');
    assert.equal(getLegacyHouseholdBonuses(state, config).auditReliefCents, 2500);

    // +6 years (14 total) -> youth
    advanceLegacyCycles(state, config, 6 * config.calendar.cyclesPerYear);
    assert.equal(state.children[0].lifeStageId, 'youth');
    assert.equal(getLegacyHouseholdBonuses(state, config).eligibleHeirs.length, 0);

    // +4 years (18 total) -> adult heir
    advanceLegacyCycles(state, config, 4 * config.calendar.cyclesPerYear);
    assert.equal(state.children[0].lifeStageId, 'adult');
    assert.deepEqual(getLegacyHouseholdBonuses(state, config).eligibleHeirs, ['child-mira']);

    const stageUps = state.milestones.filter(
      (m) => m.type === 'stage_up' && m.personId === 'child-mira'
    );
    assert.deepEqual(
      stageUps.map((m) => m.toStage),
      ['child', 'apprentice', 'youth', 'adult']
    );
  });

  it('transfers gold, stock, heirlooms, traits, and capped trust atomically on succession', () => {
    const state = createLegacyState(config, {
      founderName: 'Rowan Ledger',
      founderAge: 28,
      founderTrackId: 'enchanting',
    });
    addChild(state, config, {
      id: 'heir-tomas',
      name: 'Tomas Ledger',
      otherParentId: 'sera',
      traitIds: ['charter-eye'],
    });
    recordHeirloom(state, config, 'brass-sprig-pin');
    recordHeirloom(state, config, 'owl-seal-copy');

    advanceLegacyCycles(state, config, 18 * config.calendar.cyclesPerYear);

    const result = passLedgerToHeir(state, config, 'heir-tomas', {
      goldCents: 400000,
      inventory: { 'herb-tonic': 3, 'moonstone-seal': 1, 'iron-dagger': 0 },
      trusts: { sera: 6, orin: 4, bram: 0 },
    });

    // 0.75 base + 0.05 brass-sprig-pin + 0.10 owl-seal-copy + 0.05 charter-eye = 0.95
    assert.equal(result.generation, 2);
    assert.equal(result.effectiveGoldRatio, 0.95);
    assert.equal(result.inheritedGoldCents, 380000);
    assert.equal(result.estateFeeCents, 20000);
    assert.deepEqual(result.inheritedInventory, { 'herb-tonic': 3, 'moonstone-seal': 1 });
    assert.deepEqual(result.inheritedTrusts, { sera: 3, orin: 2, bram: 0 });
    assert.equal(state.activeShopkeeper.name, 'Tomas Ledger');
    assert.equal(state.activeShopkeeper.trackId, 'enchanting');
    assert.equal(state.archive.length, 1);
    assert.equal(state.children.length, 0);
  });

  it('enforces heirloom capacity and rejects unknown heirs cleanly', () => {
    const state = createLegacyState(config, { founderName: 'Rowan Ledger' });
    recordHeirloom(state, config, 'brass-sprig-pin');
    recordHeirloom(state, config, 'owl-seal-copy');
    recordHeirloom(state, config, 'warm-brick-recipe');
    assert.throws(
      () => recordHeirloom(state, config, 'glass-vault-ruler'),
      (err) => err.code === 'HEIRLOOM_LIMIT'
    );
    assert.throws(
      () => passLedgerToHeir(state, config, 'missing-heir'),
      (err) => err.code === 'UNKNOWN_HEIR'
    );
  });
});
