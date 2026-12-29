import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  aggregateCharmModifiers,
  castShopCharm,
  computeDriftRisk,
  getCharm,
  listShopCharms,
  loadMagicConfig,
  validateMagicConfig,
} from '../src/magic/index.mjs';

const DATA_MAGIC_PATH = fileURLToPath(new URL('../data/magic.json', import.meta.url));
const GODOT_MAGIC_PATH = fileURLToPath(new URL('../godot/data/magic.json', import.meta.url));

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('mundane shop magic catalog and Godot parity', () => {
  const config = loadMagicConfig();

  it('keeps data/magic.json and godot/data/magic.json in exact SHA-256 parity', () => {
    assert.equal(sha256(DATA_MAGIC_PATH), sha256(GODOT_MAGIC_PATH));
  });

  it('defines 6 mundane shop charms with valid quirk cross-references', () => {
    assert.equal(listShopCharms(config).length, 6);
    assert.equal(config.rules.visualAccentHex, '#5be0c2');
    for (const charm of config.charms) {
      assert.ok(charm.baseDriftRisk <= 0.25, `Charm "${charm.id}" should stay low-risk mundane`);
      for (const qId of charm.quirkIds) {
        assert.ok(config.quirksById.has(qId));
      }
    }
  });

  it('rejects broken quirk references and invalid drift ceilings', () => {
    const raw = JSON.parse(readFileSync(DATA_MAGIC_PATH, 'utf8'));
    assert.throws(
      () =>
        validateMagicConfig({
          ...raw,
          charms: [{ ...raw.charms[0], quirkIds: ['no-such-quirk'] }],
        }),
      /unknown quirk/
    );
    assert.throws(
      () =>
        validateMagicConfig({
          ...raw,
          rules: { ...raw.rules, maxDriftRisk: 1.5 },
        }),
      /maxDriftRisk/
    );
    assert.throws(() => getCharm(config, 'meteor-storm'), /Unknown charm id/);
  });
});

describe('drift risk, deterministic casting, and modifier aggregation', () => {
  const config = loadMagicConfig();

  it('scales drift risk up with repeat casts and tide pressure and down with Enchanting stability', () => {
    const lantern = getCharm(config, 'blue-wick-lantern');
    const base = computeDriftRisk(config, lantern);
    const fatigued = computeDriftRisk(config, lantern, { castsToday: 3, tidePressure: 0.1 });
    const stabilized = computeDriftRisk(config, lantern, { enchantedTrack: true });

    assert.equal(base, 0.18);
    assert.ok(fatigued > base);
    assert.equal(stabilized, 0.14);
  });

  it('produces steady casts and deterministic quirks including Vault Flare omens', () => {
    const steady = castShopCharm(config, 'warm-cup-cozy', { rng: () => 0.9 });
    assert.equal(steady.outcome, 'steady');
    assert.equal(steady.modifiers.acceptBonus, 0.03);
    assert.equal(steady.omenTriggered, false);

    // Roll < 0.18 triggers quirk; second roll 0 selects quirk index 0 (overbright-wick).
    let calls = 0;
    const sequence = [0.01, 0.0];
    const omen = castShopCharm(config, 'blue-wick-lantern', { rng: () => sequence[calls++] });
    assert.equal(omen.outcome, 'quirk');
    assert.equal(omen.quirk.id, 'overbright-wick');
    assert.equal(omen.omenTriggered, true);
    assert.equal(omen.modifiers.acceptBonus, 0);

    const agg = aggregateCharmModifiers([steady, omen]);
    assert.equal(agg.acceptBonus, 0.03);
    assert.equal(agg.quirksCount, 1);
    assert.equal(agg.omenTriggered, true);
  });
});
