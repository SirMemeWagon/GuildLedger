import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadGoodsCatalog } from '../src/shop/catalog.mjs';
import { createShopState } from '../src/shop/counter.mjs';
import {
  executeDelve,
  loadBodyguards,
  listBodyguards,
  hireBodyguard,
} from '../src/dungeon/index.mjs';

function makeState(catalog, { goldCents = 50000, day = 4 } = {}) {
  const shop = createShopState({ catalog, startingGoldCents: goldCents, day, slot: 'DAYLIGHT' });
  return {
    shop,
    calendar: { day, slot: 'DAYLIGHT', cycle: 1, actionsRemaining: 2, dungeonHints: [] },
  };
}

describe('optional combat and hireable bodyguards', () => {
  it('keeps data/bodyguards.json and godot/data/bodyguards.json in parity', () => {
    const rawData = readFileSync(new URL('../data/bodyguards.json', import.meta.url));
    const rawGodot = readFileSync(new URL('../godot/data/bodyguards.json', import.meta.url));
    assert.deepEqual(rawData, rawGodot);

    const roster = loadBodyguards();
    assert.equal(listBodyguards(roster).length, 3);
  });

  it('keeps combat optional and makes rare Tier 2 resources harder to obtain without fighting or hiring', () => {
    const catalog = loadGoodsCatalog();
    const avoidState = makeState(catalog);
    const avoidRes = executeDelve(avoidState, catalog, 2, { combatMode: 'avoid', hazard: false });
    assert.equal(avoidRes.combatMode, 'avoid');
    assert.equal(avoidRes.combatResolvedBy, 'none');
    assert.equal(avoidRes.rareLootObtained, false);
    assert.ok(!avoidRes.lootGoodIds.includes('moonstone-seal'));

    const fightState = makeState(catalog);
    const fightRes = executeDelve(fightState, catalog, 2, { combatMode: 'fight', hazard: false });
    assert.equal(fightRes.combatMode, 'fight');
    assert.equal(fightRes.combatResolvedBy, 'player');
    assert.ok(fightRes.hazardChance > avoidRes.hazardChance);
    assert.equal(fightRes.rareLootObtained, true);
    assert.ok(fightRes.lootGoodIds.includes('moonstone-seal'));
  });

  it('hires a bodyguard atomically, logs the fee, mitigates risk, secures rare loot, and consumes the contract', () => {
    const catalog = loadGoodsCatalog();
    const roster = loadBodyguards();

    // Rejects missing bodyguard before delve starts.
    const noGuardState = makeState(catalog);
    assert.throws(
      () => executeDelve(noGuardState, catalog, 2, { combatMode: 'bodyguard' }),
      /requires an active, unconsumed paid contract/,
    );

    // Rejects insufficient gold atomically.
    const brokeState = makeState(catalog, { goldCents: 5000 });
    assert.throws(() => hireBodyguard(brokeState, 'shieldbearer', { catalog: roster }), /Insufficient gold/);
    assert.equal(brokeState.shop.goldCents, 5000);
    assert.equal(brokeState.shop.ledger.length, 0);
    assert.equal(brokeState.dungeonBodyguard, undefined);

    // Rejects unknown bodyguard id atomically.
    const state = makeState(catalog, { goldCents: 50000 });
    assert.throws(() => hireBodyguard(state, 'nonexistent-guard', { catalog: roster }), /Unknown bodyguard/);

    // Hire Iron Lantern Shieldbearer (150g) and run Tier 2 delve with bodyguard fighting.
    const hired = hireBodyguard(state, 'shieldbearer', { catalog: roster });
    assert.equal(hired.feeChargedCents, 15000);
    assert.equal(state.shop.goldCents, 35000);
    assert.equal(state.shop.ledger.at(-1).type, 'BODYGUARD_FEE');

    const res = executeDelve(state, catalog, 2, { combatMode: 'bodyguard', hazard: true });
    assert.equal(res.combatMode, 'bodyguard');
    assert.equal(res.combatResolvedBy, 'shieldbearer');
    assert.equal(res.bodyguardId, 'shieldbearer');
    assert.ok(res.hazardChance < 0.15); // 0.25 * 0.35 = 0.0875
    assert.equal(res.rareLootObtained, true);
    assert.ok(res.lootGoodIds.includes('moonstone-seal'));
    assert.ok(res.recoveryCents > 0);
    assert.equal(state.dungeonBodyguard, null);

    // Regression: replaying the returned contract copy must fail BEFORE charging or consuming a slot.
    const goldBeforeReplay = state.shop.goldCents;
    const actionsBeforeReplay = state.calendar.actionsRemaining;
    const ledgerLenBeforeReplay = state.shop.ledger.length;
    assert.throws(
      () =>
        executeDelve(state, catalog, 2, {
          combatMode: 'bodyguard',
          bodyguard: hired.bodyguard,
          consumeSlot: true,
        }),
      /requires an active, unconsumed paid contract/,
    );
    assert.equal(state.shop.goldCents, goldBeforeReplay);
    assert.equal(state.calendar.actionsRemaining, actionsBeforeReplay);
    assert.equal(state.shop.ledger.length, ledgerLenBeforeReplay);

    // Also verify omitting bodyguard after consumption fails cleanly.
    assert.throws(
      () => executeDelve(state, catalog, 2, { combatMode: 'bodyguard' }),
      /requires an active, unconsumed paid contract/,
    );
  });

  it('adds real hazard risk and a rare roll to peaceful avoid + pushRoom3 under live RNG', () => {
    const catalog = loadGoodsCatalog();
    const ordinaryState = makeState(catalog);
    const ordinaryRes = executeDelve(ordinaryState, catalog, 2, {
      combatMode: 'avoid',
      pushRoom3: false,
      rng: () => 0.9,
    });

    const pushState = makeState(catalog);
    const pushMiss = executeDelve(pushState, catalog, 2, {
      combatMode: 'avoid',
      pushRoom3: true,
      rng: () => 0.9,
    });
    assert.ok(pushMiss.hazardChance > ordinaryRes.hazardChance); // 0.40 > 0.25
    assert.equal(pushMiss.rareLootObtained, false);
    assert.ok(!pushMiss.lootGoodIds.includes('moonstone-seal'));

    // With a favorable rare roll (< 0.50), peaceful push still obtains the seal (at higher hazard risk).
    const pushHitState = makeState(catalog);
    let i = 0;
    const rolls = [0.95, 0.2]; // no hazard, rare roll succeeds
    const pushHit = executeDelve(pushHitState, catalog, 2, {
      combatMode: 'avoid',
      pushRoom3: true,
      rng: () => rolls[i++],
    });
    assert.equal(pushHit.hazard, false);
    assert.equal(pushHit.rareLootObtained, true);
    assert.ok(pushHit.lootGoodIds.includes('moonstone-seal'));
  });
});
