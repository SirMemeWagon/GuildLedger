import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { addTrust, loadCast, playSceneChoice, syncBondEffects } from '../src/bonds/index.mjs';
import { loadGoodsCatalog } from '../src/shop/index.mjs';
import { LOCKED_SPEC_PRESET, consumeAction, createSimulationState, ACTION_TYPES } from '../src/sim/index.mjs';
import {
  findNpcLocation,
  getDistrict,
  getDistrictConnections,
  getLocation,
  getLocationOccupants,
  getTownSnapshot,
  isLocationUnlocked,
  listAvailableNpcSlots,
  listDistrictLocations,
  loadTown,
  populateNpc,
  validateTown,
} from '../src/town/index.mjs';

const cast = loadCast();
const catalog = loadGoodsCatalog();
const town = loadTown(undefined, { cast });

describe('town catalog, connectivity, and cast alignment', () => {
  it('loads Bramblewick with 5 connected districts, 12 venues, 5 Confidants, and 20 residents', () => {
    assert.equal(town.id, 'bramblewick');
    assert.equal(town.districts.length, 5);
    assert.equal(town.locations.length, 12);
    assert.equal(town.npcs.length, 25);

    const square = getDistrict(town, 'guild-square');
    assert.equal(square.name, 'Guild Square');
    assert.equal(getDistrictConnections(town, 'guild-square').length, 4);
    assert.equal(listDistrictLocations(town, 'vault-steps').length, 3);
  });

  it('places every cast character and maps every cast scene location to a real venue alias', () => {
    const allAliases = new Set(town.locations.flatMap((l) => l.sceneAliases));
    for (const ch of cast.characters) {
      const npc = town.npcsById.get(ch.id);
      assert.ok(npc, `Cast character ${ch.id} should exist in town`);
      assert.equal(npc.kind, 'confidant');
      for (const scene of ch.scenes) {
        assert.ok(
          allAliases.has(scene.location),
          `Scene "${scene.id}" location "${scene.location}" not mapped to any venue sceneAliases`
        );
        const overrideLocId = npc.sceneOverrides[scene.id];
        assert.ok(overrideLocId, `Scene "${scene.id}" should have a venue override`);
        getLocation(town, overrideLocId);
      }
    }
  });

  it('rejects unreachable districts, duplicate ids, invalid coordinates, and over-capacity schedules', () => {
    assert.throws(
      () =>
        validateTown({
          id: 'bad',
          defaultDistrictId: 'a',
          districts: [
            { id: 'a', name: 'A', map: { x: 10, y: 10 }, connections: [] },
            { id: 'b', name: 'B', map: { x: 90, y: 90 }, connections: [] },
          ],
          locations: [{ id: 'loc-a', districtId: 'a', name: 'Loc A', map: { x: 10, y: 10 }, npcCapacity: 2 }],
        }),
      /unreachable district/
    );

    assert.throws(
      () =>
        validateTown({
          id: 'bad-coords',
          districts: [{ id: 'a', name: 'A', map: { x: 120, y: 10 }, connections: [] }],
          locations: [{ id: 'loc-a', districtId: 'a', name: 'Loc A', map: { x: 10, y: 10 } }],
        }),
      /within \[0, 100\]/
    );

    assert.throws(
      () =>
        validateTown({
          id: 'over-cap',
          slots: ['Daylight'],
          districts: [{ id: 'a', name: 'A', map: { x: 10, y: 10 }, connections: [] }],
          locations: [{ id: 'loc-a', districtId: 'a', name: 'Loc A', map: { x: 10, y: 10 }, npcCapacity: 1 }],
          npcs: [
            { id: 'n1', name: 'One', homeLocationId: 'loc-a' },
            { id: 'n2', name: 'Two', homeLocationId: 'loc-a' },
          ],
        }),
      /exceeds npcCapacity/
    );
  });
});

describe('town scheduling, unlock gates, and live population', () => {
  it('moves Confidants and residents between Daylight and Dusk slots', () => {
    const state = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });
    syncBondEffects(state, cast);

    assert.equal(findNpcLocation(town, 'orin', state, { cast }).locationId, 'quartermaster-bench');
    assert.equal(findNpcLocation(town, 'sera', state, { cast }).locationId, 'coffee-stall');
    assert.equal(findNpcLocation(town, 'doran', state, { cast }).locationId, 'customs-gate');
    assert.equal(findNpcLocation(town, 'hob-bellows', state, { cast }).locationId, 'market-awnings');

    // Advance Daylight -> Dusk on Day 1.
    consumeAction(state, { type: ACTION_TYPES.REST });
    assert.equal(state.calendar.slot, 'Dusk');
    assert.equal(findNpcLocation(town, 'orin', state, { cast }).locationId, 'cellar-gate');
    assert.equal(findNpcLocation(town, 'sera', state, { cast }).locationId, 'market-awnings');
    assert.equal(findNpcLocation(town, 'doran', state, { cast }).locationId, 'wagon-yard');
    assert.equal(findNpcLocation(town, 'hob-bellows', state, { cast }).locationId, 'player-shop');
    assert.equal(findNpcLocation(town, 'nell-wick', state, { cast }).locationId, 'cellar-gate');
  });

  it('gates Tier 2 vault-landing and Ashcroft library and moves Confidants for pending scenes', () => {
    const state = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });
    syncBondEffects(state, cast);

    const vaultLoc = getLocation(town, 'vault-landing');
    const houseLoc = getLocation(town, 'ashcroft-house');
    assert.equal(isLocationUnlocked(vaultLoc, state, { cast }), false);
    assert.equal(isLocationUnlocked(houseLoc, state, { cast }), false);

    // Raise Bram to R2 -> Ashcroft Library unlocks & bram-scene-02 override applies.
    // Jump directly to trust 5 (both scene 1 and scene 2 pending; scene 1 is first at gilded-quill).
    addTrust(state, cast, 'bram', 5);
    assert.equal(isLocationUnlocked(houseLoc, state, { cast }), true);
    assert.equal(findNpcLocation(town, 'bram', state, { cast }).pendingSceneId, 'bram-scene-01');
    assert.equal(findNpcLocation(town, 'bram', state, { cast }).locationId, 'gilded-quill');

    // Play bram-scene-01 so bram-scene-02 becomes next pending scene -> moves to ashcroft-house!
    playSceneChoice(state, cast, catalog, 'bram-scene-01', 'beat-corvus');
    const bramNext = findNpcLocation(town, 'bram', state, { cast });
    assert.equal(bramNext.pendingSceneId, 'bram-scene-02');
    assert.equal(bramNext.locationId, 'ashcroft-house');

    // Raise Tamsin to R2 with Tier 2 still locked -> stays at her Daylight schedule (market-awnings).
    addTrust(state, cast, 'tamsin', 5);
    playSceneChoice(state, cast, catalog, 'tamsin-scene-01', 'watch-creditor');
    assert.equal(findNpcLocation(town, 'tamsin', state, { cast }).locationId, 'market-awnings');

    // Raise Orin to R1 -> unlocks Tier 2 -> Tamsin moves to vault-landing for tamsin-scene-02!
    addTrust(state, cast, 'orin', 2);
    assert.equal(isLocationUnlocked(vaultLoc, state, { cast }), true);
    assert.equal(findNpcLocation(town, 'tamsin', state, { cast }).locationId, 'vault-landing');
  });

  it('produces complete town snapshots and supports populating new NPCs safely', () => {
    const state = createSimulationState({ catalog, ...LOCKED_SPEC_PRESET });
    syncBondEffects(state, cast);

    const snap = getTownSnapshot(town, state, { cast });
    assert.equal(snap.totalNpcs, 25);
    assert.equal(snap.confidantCount, 5);
    assert.equal(snap.residentCount, 20);
    assert.equal(snap.districts.length, 5);
    assert.equal(getLocationOccupants(town, 'coffee-stall', state, { cast }).length, 2);

    const slots = listAvailableNpcSlots(town);
    const marketSlots = slots.find((s) => s.locationId === 'market-awnings');
    assert.ok(marketSlots.bySlot.Daylight.open >= 1);

    // Populate a new visiting NPC without mutating original town.
    const expanded = populateNpc(
      town,
      {
        id: 'fen-alchemist',
        name: 'Fen Aldridge',
        title: 'Itinerant Herbalist',
        kind: 'visitor',
        role: 'merchant',
        homeLocationId: 'market-awnings',
        schedule: { Daylight: 'market-awnings', Dusk: 'wagon-yard' },
        idleLine: 'Fresh sunbloom petals—only while the south road holds.',
      },
      { cast }
    );
    assert.equal(town.npcs.length, 25);
    assert.equal(expanded.npcs.length, 26);
    assert.equal(findNpcLocation(expanded, 'fen-alchemist', state, { cast }).locationId, 'market-awnings');
  });
});

describe('Bramblewick personal stories', () => {
  it('offers six single adult women, six single adult men and thirteen friendship paths', () => {
    const singles = town.npcs.filter(npc => npc.romanceEligible);
    assert.equal(singles.length, 12);
    for (const gender of ['woman', 'man']) {
      assert.equal(singles.filter(npc => npc.gender === gender).length, 6);
    }
    for (const npc of town.npcs) {
      assert.equal(npc.romanceEligible, npc.age >= 18 && npc.relationship === 'single', npc.id);
    }
  });

  it('gives everyone a distinct story with two different questions and answers', () => {
    const titles = new Set();
    for (const { id, story } of town.npcs) {
      assert.ok(story.title && story.opening && story.backstory, id);
      assert.ok(!titles.has(story.title), id);
      titles.add(story.title);
      for (const key of ['ask', 'reply']) {
        assert.equal(new Set(story.choices.map(c => c[key]?.trim()).filter(Boolean)).size, 2, id);
      }
    }
  });
});
