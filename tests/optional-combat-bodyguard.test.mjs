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

    // Regression: omitted combatMode must match explicit combatMode: 'avoid' identically.
    const omittedState = makeState(catalog);
    const omittedRes = executeDelve(omittedState, catalog, 2, {
      pushRoom3: true,
      rng: () => 0.99,
    });
    const explicitState = makeState(catalog);
    const explicitRes = executeDelve(explicitState, catalog, 2, {
      combatMode: 'avoid',
      pushRoom3: true,
      rng: () => 0.99,
    });
    assert.equal(omittedRes.combatMode, explicitRes.combatMode);
    assert.equal(omittedRes.hazardChance, 0.4);
    assert.equal(omittedRes.hazardChance, explicitRes.hazardChance);
    assert.equal(omittedRes.rareLootObtained, false);
    assert.equal(omittedRes.rareLootObtained, explicitRes.rareLootObtained);
  });

  it('rejects bodyguard contracts missing IDs, missing BODYGUARD_FEE payment, or reusing a spent payment', () => {
    const catalog = loadGoodsCatalog();
    const roster = loadBodyguards();
    const guard = roster.byId.get('shieldbearer');

    // 1. Copy with contractId and ledgerEntryId stripped placed on fresh state.
    const forgedState = makeState(catalog);
    forgedState.dungeonBodyguard = { ...guard };
    const gold0 = forgedState.shop.goldCents;
    const slot0 = forgedState.calendar.actionsRemaining;
    assert.throws(
      () => executeDelve(forgedState, catalog, 2, { combatMode: 'bodyguard', consumeSlot: true }),
      /must include both contractId and ledgerEntryId/,
    );
    assert.equal(forgedState.shop.goldCents, gold0);
    assert.equal(forgedState.calendar.actionsRemaining, slot0);

    // 2. Contract with IDs but no matching BODYGUARD_FEE ledger entry.
    const unpaidState = makeState(catalog);
    unpaidState.dungeonBodyguard = {
      ...guard,
      contractId: 'fake-contract-1',
      ledgerEntryId: 'tx-9999',
      consumed: false,
    };
    assert.throws(
      () => executeDelve(unpaidState, catalog, 2, { combatMode: 'bodyguard', consumeSlot: true }),
      /no matching paid BODYGUARD_FEE/,
    );
    assert.equal(unpaidState.shop.goldCents, 50000);

    // 3. Reusing the exact same paid ledgerEntryId after a legitimate run.
    const reuseState = makeState(catalog);
    const hired = hireBodyguard(reuseState, 'shieldbearer', { catalog: roster });
    assert.equal(hired.ledgerRecord.contractId, hired.bodyguard.contractId);
    executeDelve(reuseState, catalog, 2, { combatMode: 'bodyguard' });

    // Attempt to forge a new contract pointing at the already-consumed payment.
    reuseState.dungeonBodyguard = {
      ...guard,
      contractId: 'reused-contract-2',
      ledgerEntryId: hired.ledgerRecord.id,
      consumed: false,
    };
    const goldAfterFirst = reuseState.shop.goldCents;
    assert.throws(
      () => executeDelve(reuseState, catalog, 2, { combatMode: 'bodyguard', consumeSlot: true }),
      /payment ledger entry has already been consumed/,
    );
    assert.equal(reuseState.shop.goldCents, goldAfterFirst);
  });
});
