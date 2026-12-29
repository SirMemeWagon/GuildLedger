import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  REQUIRED_BUSINESS_TRACK_IDS,
  loadBusinessTracks,
  listBusinessTracks,
  getBusinessTrack,
  validateBusinessTrackCatalog,
  applyTrackModifiers,
  switchBusinessTrack,
  compareBusinessTracks,
} from '../src/business/index.mjs';

const readJson = (rel) => JSON.parse(readFileSync(new URL('../' + rel, import.meta.url), 'utf8'));

describe('business tracks catalog and parity', () => {
  it('defines all five required tracks and keeps data/ and godot/data/ in sync', () => {
    const rawData = readFileSync(new URL('../data/business-tracks.json', import.meta.url));
    const rawGodot = readFileSync(new URL('../godot/data/business-tracks.json', import.meta.url));
    assert.deepEqual(rawData, rawGodot);

    const catalog = loadBusinessTracks();
    const tracks = listBusinessTracks(catalog);
    assert.equal(tracks.length, 5);
    assert.deepEqual(
      tracks.map((t) => t.id),
      REQUIRED_BUSINESS_TRACK_IDS,
    );
  });

  it('gives every track unique perks, unique drawbacks, and valid Bramblewick cross-references', () => {
    const catalog = loadBusinessTracks();
    const town = readJson('data/town.json');
    const cast = readJson('data/cast.json');
    const goods = readJson('data/goods.json');

    const districtIds = new Set(town.districts.map((d) => d.id));
    const confidantIds = new Set(cast.characters.map((c) => c.id));
    const goodIds = new Set(goods.goods.map((g) => g.id));

    const perkLabels = new Set();
    const drawbackLabels = new Set();

    for (const track of listBusinessTracks(catalog)) {
      assert.ok(districtIds.has(track.districtId), `invalid district ${track.districtId}`);
      assert.ok(confidantIds.has(track.linkedConfidant), `invalid confidant ${track.linkedConfidant}`);
      assert.ok(track.recommendedGoods.length >= 2);
      for (const gid of track.recommendedGoods) {
        assert.ok(goodIds.has(gid), `invalid good ${gid} on track ${track.id}`);
      }
      for (const perk of track.perks) {
        assert.ok(!perkLabels.has(perk.label), `duplicate perk label: ${perk.label}`);
        perkLabels.add(perk.label);
      }
      for (const drawback of track.drawbacks) {
        assert.ok(!drawbackLabels.has(drawback.label), `duplicate drawback label: ${drawback.label}`);
        drawbackLabels.add(drawback.label);
      }
    }
  });

  it('rejects malformed catalogs missing a required track or perks/drawbacks', () => {
    const raw = readJson('data/business-tracks.json');
    const missingOne = { ...raw, tracks: raw.tracks.slice(0, 4) };
    assert.throws(() => validateBusinessTrackCatalog(missingOne), /Missing required business track/);

    const noDrawbacks = structuredClone(raw);
    noDrawbacks.tracks[0].drawbacks = [];
    assert.throws(() => validateBusinessTrackCatalog(noDrawbacks), /at least one drawback/);

    const dupId = structuredClone(raw);
    dupId.tracks[1].id = dupId.tracks[0].id;
    assert.throws(() => validateBusinessTrackCatalog(dupId), /Duplicate business track id/);
  });
});

describe('business track modifier application and atomic switching', () => {
  it('produces distinct perks and drawbacks for each of the five tracks', () => {
    const catalog = loadBusinessTracks();
    const base = {
      wholesaleRatio: 0.82,
      valuationMult: 1.0,
      acceptProb: 0.8,
      priceElasticity: 1.2,
      visitors: 4,
      upkeepPerDayCents: 0,
      auditTargetCents: 100000,
      delveLoot: 1,
      delveHazard: 0.35,
      rareFindChance: 0.15,
      bondGainMult: 1.0,
      stockCap: 20,
    };

    const smith = applyTrackModifiers({ ...base, category: 'smithy' }, getBusinessTrack(catalog, 'smithing'));
    assert.ok(smith.valuationMult > base.valuationMult);
    assert.ok(smith.delveHazard < base.delveHazard);
    assert.ok(smith.upkeepPerDayCents > 0);
    const smithCurios = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'smithing'));
    assert.ok(smithCurios.valuationMult < base.valuationMult);

    const tailor = applyTrackModifiers({ ...base, category: 'apothecary' }, getBusinessTrack(catalog, 'tailoring'));
    assert.ok(tailor.visitors > base.visitors);
    assert.ok(tailor.acceptProb > base.acceptProb);
    assert.ok(tailor.valuationMult < base.valuationMult);
    assert.ok(tailor.priceElasticity > base.priceElasticity);

    const enchant = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'enchanting'));
    assert.ok(enchant.valuationMult > base.valuationMult);
    assert.ok(enchant.rareFindChance > base.rareFindChance);
    assert.ok(enchant.upkeepPerDayCents > smith.upkeepPerDayCents);
    assert.ok(enchant.acceptProb < base.acceptProb);

    const mine = applyTrackModifiers({ ...base, category: 'smithy' }, getBusinessTrack(catalog, 'mining'));
    assert.ok(mine.wholesaleRatio < base.wholesaleRatio);
    assert.ok(mine.delveLoot > base.delveLoot);
    assert.ok(mine.visitors < base.visitors);
    assert.ok(mine.delveHazard > base.delveHazard);

    const jewel = applyTrackModifiers({ ...base, category: 'curios' }, getBusinessTrack(catalog, 'jeweller'));
    assert.ok(jewel.valuationMult > enchant.valuationMult);
    assert.ok(jewel.bondGainMult > base.bondGainMult);
    assert.ok(jewel.wholesaleRatio > base.wholesaleRatio);
    assert.ok(jewel.visitors < base.visitors);
    assert.ok(jewel.priceElasticity > base.priceElasticity);

    const comparison = compareBusinessTracks(catalog);
    assert.equal(comparison.length, 5);
  });

  it('switches tracks atomically and enforces re-specialization fee', () => {
    const catalog = loadBusinessTracks();
    const initial = { goldCents: 15000, businessTrackId: null, businessTrackHistory: [] };

    const first = switchBusinessTrack(initial, 'smithing', catalog);
    assert.equal(first.changed, true);
    assert.equal(first.costCents, 0);
    assert.equal(first.state.businessTrackId, 'smithing');
    assert.equal(first.state.goldCents, 15000);
    assert.equal(initial.businessTrackId, null);

    // Switching to the same track is a no-op.
    const same = switchBusinessTrack(first.state, 'smithing', catalog);
    assert.equal(same.changed, false);
    assert.equal(same.costCents, 0);

    // Switching to jeweller (180g fee) fails atomically when player has 150g.
    assert.throws(() => switchBusinessTrack(first.state, 'jeweller', catalog), /Insufficient gold/);
    assert.equal(first.state.businessTrackId, 'smithing');
    assert.equal(first.state.goldCents, 15000);

    // Switching to tailoring (90g fee) succeeds and deducts 90g.
    const second = switchBusinessTrack(first.state, 'tailoring', catalog);
    assert.equal(second.changed, true);
    assert.equal(second.previousTrackId, 'smithing');
    assert.equal(second.costCents, 9000);
    assert.equal(second.state.businessTrackId, 'tailoring');
    assert.equal(second.state.goldCents, 6000);
    assert.deepEqual(second.state.businessTrackHistory, ['smithing', 'tailoring']);

    // Unknown track fails atomically.
    assert.throws(() => switchBusinessTrack(second.state, 'alchemy', catalog), /Unknown business track/);
  });
});
