import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { loadGoodsCatalog } from '../src/shop/index.mjs';
import { loadCast } from '../src/bonds/index.mjs';
import { loadTown } from '../src/town/index.mjs';
import {
  getCharacterTie,
  getEra,
  getMystery,
  getThreat,
  listCharacterTiesByDistrict,
  listMysteriesByLocation,
  listThreatsByLocation,
  loadTownHistory,
  validateTownHistory,
} from '../src/town-history/index.mjs';

const cast = loadCast();
const town = loadTown(undefined, { cast });
const goods = loadGoodsCatalog();
const history = loadTownHistory(undefined, { town, goods });

const DATA_HISTORY_PATH = fileURLToPath(new URL('../data/town-history.json', import.meta.url));
const GODOT_HISTORY_PATH = fileURLToPath(
  new URL('../godot/data/town-history.json', import.meta.url)
);

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('town history catalog, cross-references, and Godot parity', () => {
  it('keeps data/town-history.json and godot/data/town-history.json in exact SHA-256 parity', () => {
    assert.equal(sha256(DATA_HISTORY_PATH), sha256(GODOT_HISTORY_PATH));
  });

  it('defines ordered historical eras, deep mysteries, ancient threats, and all 25 ancient character ties', () => {
    assert.equal(history.townId, 'bramblewick');
    assert.equal(history.eras.length, 5);
    assert.deepEqual(
      history.eras.map((e) => e.order),
      [1, 2, 3, 4, 5]
    );
    assert.ok(history.mysteries.length >= 6);
    assert.ok(history.ancientThreats.length >= 4);
    assert.equal(history.characterTies.length, town.npcs.length);

    for (const npc of town.npcs) {
      const tie = getCharacterTie(history, npc.id);
      assert.ok(tie.bondToTown.length >= 40, `NPC "${npc.id}" needs a rich ancient tie`);
      assert.ok(town.districtsById.has(tie.districtId));
    }
  });

  it('supports querying eras, mysteries, threats, and district ties accurately', () => {
    const compact = getEra(history, 'brass-bell-compact');
    assert.equal(compact.order, 1);

    const plate = getMystery(history, 'third-bronze-plate');
    assert.ok(plate.relatedNpcs.includes('orin'));
    assert.ok(plate.clues.length >= 3);

    const tide = getThreat(history, 'breathing-tide');
    assert.equal(tide.severity, 'high');
    assert.ok(tide.omens.length >= 3);
    assert.ok(tide.countermeasures.length >= 3);

    assert.ok(listMysteriesByLocation(history, 'cellar-gate').length >= 2);
    assert.ok(listThreatsByLocation(history, 'vault-landing').length >= 2);

    let totalByDistrict = 0;
    for (const d of town.districts) {
      totalByDistrict += listCharacterTiesByDistrict(history, d.id).length;
    }
    assert.equal(totalByDistrict, 25);
  });

  it('rejects broken cross-references, missing NPC ties, and unknown query ids', () => {
    const raw = JSON.parse(readFileSync(DATA_HISTORY_PATH, 'utf8'));

    assert.throws(
      () =>
        validateTownHistory(
          {
            ...raw,
            mysteries: [{ ...raw.mysteries[0], locations: ['nonexistent-venue'] }],
          },
          { town, goods }
        ),
      /unknown town location/
    );

    assert.throws(
      () =>
        validateTownHistory(
          {
            ...raw,
            characterTies: raw.characterTies.slice(1),
          },
          { town, goods }
        ),
      /missing an ancient tie entry/
    );

    assert.throws(() => getEra(history, 'no-such-era'), /Unknown era id/);
    assert.throws(() => getMystery(history, 'no-such-mystery'), /Unknown mystery id/);
    assert.throws(() => getThreat(history, 'no-such-threat'), /Unknown threat id/);
    assert.throws(() => getCharacterTie(history, 'no-such-npc'), /Unknown character tie/);
  });
});
