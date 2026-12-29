import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { loadTown } from '../src/town/index.mjs';
import { loadCast } from '../src/bonds/index.mjs';

const DATA_PATH = fileURLToPath(new URL('../data/lore-snippets.json', import.meta.url));
const GODOT_PATH = fileURLToPath(new URL('../godot/data/lore-snippets.json', import.meta.url));

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

describe('Bramblewick lore snippets (rumors and district ambience)', () => {
  const town = loadTown(undefined, { cast: loadCast() });
  const snippets = JSON.parse(readFileSync(DATA_PATH, 'utf8'));

  it('keeps data/lore-snippets.json and godot/data/lore-snippets.json in exact SHA-256 parity', () => {
    assert.equal(sha256(DATA_PATH), sha256(GODOT_PATH));
  });

  it('provides Dawn, Daylight, and Dusk ambience lines for all 5 town districts', () => {
    assert.equal(snippets.townId, 'bramblewick');
    for (const district of town.districts) {
      const entry = snippets.districtAmbience[district.id];
      assert.ok(entry, `Missing ambience for district "${district.id}"`);
      for (const phase of ['Dawn', 'Daylight', 'Dusk']) {
        assert.ok(
          Array.isArray(entry[phase]) && entry[phase].length >= 2,
          `District "${district.id}" needs >= 2 ambience lines for ${phase}`
        );
        for (const line of entry[phase]) {
          assert.ok(typeof line === 'string' && line.trim().length >= 20);
        }
      }
    }
  });

  it('provides valid JSON-ready Notice Board rumors mapped to real districts', () => {
    assert.ok(Array.isArray(snippets.noticeBoardRumors) && snippets.noticeBoardRumors.length >= 10);
    const ids = new Set();
    for (const r of snippets.noticeBoardRumors) {
      assert.ok(r.id && !ids.has(r.id), `Duplicate or missing rumor id: ${r.id}`);
      ids.add(r.id);
      assert.ok(town.districtsById.has(r.districtId), `Unknown districtId: ${r.districtId}`);
      assert.ok(typeof r.text === 'string' && r.text.trim().length >= 20);
    }
  });
});
