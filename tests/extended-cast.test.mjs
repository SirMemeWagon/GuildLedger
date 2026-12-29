import { spawnSync } from 'node:child_process';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { loadCast } from '../src/bonds/index.mjs';
import { getLocationOccupants, loadTown } from '../src/town/index.mjs';

const extPath = fileURLToPath(new URL('../data/extended-cast.json', import.meta.url));
const ext = JSON.parse(readFileSync(extPath, 'utf8'));
const coreCast = loadCast();
const town = loadTown(undefined, { cast: coreCast });

describe('extended cast bible (6 single females, 6 single males, 6 ineligible)', () => {
  it('has exactly 18 unique characters with 6/6/6 eligibility split', () => {
    assert.equal(ext.characters.length, 18);
    const counts = ext.characters.reduce((acc, ch) => {
      acc[ch.eligibility] = (acc[ch.eligibility] ?? 0) + 1;
      return acc;
    }, {});
    assert.deepEqual(counts, {
      single_female: 6,
      single_male: 6,
      ineligible: 6,
    });
    assert.deepEqual(ext.counts, { ...counts, total: 18 });
  });

  it('gives every character deep backstory, moral tension, distinct id, valid town venue, and 3 story beats', () => {
    const ids = new Set();
    for (const ch of ext.characters) {
      assert.ok(ch.id && !ids.has(ch.id), `duplicate id: ${ch.id}`);
      ids.add(ch.id);

      assert.ok(typeof ch.name === 'string' && ch.name.trim().length > 0);
      assert.ok(typeof ch.title === 'string' && ch.title.trim().length > 0);
      assert.ok(typeof ch.want === 'string' && ch.want.length >= 25);
      assert.ok(typeof ch.wound === 'string' && ch.wound.length >= 40);
      assert.ok(typeof ch.moralTension === 'string' && ch.moralTension.length >= 30);
      assert.ok(typeof ch.backstory === 'string' && ch.backstory.length >= 200, `${ch.id} backstory too short`);
      assert.ok(typeof ch.visualDesign === 'string' && ch.visualDesign.length >= 40);
      assert.ok(ch.economicHook && ch.economicHook.domain && ch.economicHook.summary);

      assert.ok(town.districtsById.has(ch.homeDistrictId), `${ch.id} invalid district ${ch.homeDistrictId}`);
      assert.ok(town.locationsById.has(ch.homeLocationId), `${ch.id} invalid location ${ch.homeLocationId}`);
      assert.equal(
        town.locationsById.get(ch.homeLocationId).districtId,
        ch.homeDistrictId,
        `${ch.id} venue ${ch.homeLocationId} does not belong to ${ch.homeDistrictId}`
      );

      assert.ok(Array.isArray(ch.storyArc) && ch.storyArc.length === 3, `${ch.id} needs 3 story beats`);
      for (const beat of ch.storyArc) {
        assert.ok(beat.title && beat.summary);
      }

      if (ch.eligibility === 'ineligible') {
        assert.ok(typeof ch.ineligibleReason === 'string' && ch.ineligibleReason.length > 0);
      } else {
        assert.equal(ch.ageBand, 'adult', `${ch.id} eligible characters must be adults`);
      }
      if (ch.ageBand === 'youth') {
        assert.equal(ch.eligibility, 'ineligible', `${ch.id} youth must be ineligible`);
      }
    }
  });

  it('includes all 5 core Confidants and all 5 original town residents', () => {
    const ids = new Set(ext.characters.map((c) => c.id));
    for (const c of coreCast.characters) {
      assert.ok(ids.has(c.id), `Missing core cast character ${c.id}`);
    }
    for (const residentId of [
      'corvus-ashcroft',
      'marta-kettle',
      'pip-rook',
      'hob-bellows',
      'nell-wick',
    ]) {
      assert.ok(ids.has(residentId), `Missing original town resident ${residentId}`);
    }
  });
});

describe('scheduled story preview', () => {
  const profiles = new Map(ext.characters.map(c => [c.id, c]));
  it('matches identities and romance eligibility across both rosters', () => {
    for (const c of profiles.values()) {
      const npc = town.npcsById.get(c.id);
      assert.equal(npc?.name, c.name);
      assert.equal(npc.homeLocationId, c.homeLocationId);
      assert.equal(npc.age < 18, c.ageBand === 'youth', c.id);
      const eligibility = npc.romanceEligible
        ? (npc.gender === 'woman' ? 'single_female' : 'single_male')
        : 'ineligible';
      assert.equal(eligibility, c.eligibility, c.id);
    }
    for (const npc of town.npcs.filter(n => !profiles.has(n.id))) {
      assert.equal(npc.romanceEligible, false, npc.id);
    }
  });

  for (const [time, slot] of town.slots.entries()) {
    it(`visits every resident and reads each arc in order at ${slot}`, () => {
      const state = { calendar: { slot } };
      const ids = town.locations.flatMap(venue =>
        getLocationOccupants(town, venue.id, state).map(o => o.npcId));
      assert.deepEqual(ids.slice().sort(), town.npcs.map(n => n.id).sort());
      const input = [];
      const expected = [];
      for (const [index, id] of ids.entries()) {
        const npc = town.npcsById.get(id);
        const profile = profiles.get(id);
        input.push(time + 1, index + 1, 1, 1);
        expected.push(`${npc.name}, ${npc.age} • ${npc.romanceEligible ? 'Single' : 'Friendship'}`,
          npc.story.backstory, ...npc.story.choices.map(c => c.reply));
        if (profile) {
          input.push(1, 1, 1, 1);
          expected.push(profile.backstory, ...profile.storyArc.map(b => b.summary), profile.moralTension);
        }
      }
      const run = spawnSync(process.execPath, [fileURLToPath(new URL('../scripts/town-stories.mjs', import.meta.url))],
        { input: [...input, 'q', ''].join('\n'), encoding: 'utf8' });
      assert.equal(run.status, 0, run.stderr);
      let offset = 0;
      for (const line of expected) {
        const position = run.stdout.indexOf(line, offset);
        assert.ok(position >= 0, line);
        offset = position + line.length;
      }
    });
  }
});
