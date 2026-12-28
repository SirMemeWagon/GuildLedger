// CLI Monte Carlo RNG verification & Cycle 2 balance pass for Guild Ledger.
// Run: npm run verify:monte-carlo

import { executeDelve, getFloorAccess } from '../src/dungeon/delve.mjs';
import { formatGold, loadGoodsCatalog } from '../src/shop/index.mjs';
import { AUDIT_GRADES, computeGrossTargetCents, createSimulationState } from '../src/sim/index.mjs';
import {
  SAMPLE_PLAYER_CYCLE_1_PLAN,
  runMonteCarlo,
  runSpecCounterShiftRng,
  simulateCycle1Run,
  simulateTwoCycleRun,
} from '../src/sim/monte-carlo.mjs';
import { createSeededRng } from '../src/sim/rng.mjs';

const SEEDS = 1000;
const catalog = loadGoodsCatalog();
const mc = runMonteCarlo({ seeds: SEEDS, startSeed: 1, catalog });

const pct = (r) => `${(r * 100).toFixed(1)}%`;

console.log(`=== GUILD LEDGER — ${SEEDS}-SEED MONTE CARLO RNG CHECK ===\n`);

console.log('--- CYCLE 1 (Gross Target: 4,000.00g) ---');
console.log(
  `Clean Pass (Clean + Honorary): ${mc.cycle1.cleanCount}/${SEEDS} (${pct(mc.cycle1.cleanRate)}) [target >= 65.0%]`
);
console.log(
  `Survival (Clean + Probation):  ${mc.cycle1.cleanCount + mc.cycle1.probationCount}/${SEEDS} (${pct(mc.cycle1.survivalRate)}) [target >= 85.0%]`
);
console.log(
  `Grades: HONORARY=${mc.cycle1.grades[AUDIT_GRADES.HONORARY_PASS]} | CLEAN=${mc.cycle1.grades[AUDIT_GRADES.CLEAN_PASS]} | PAWN=${mc.cycle1.grades[AUDIT_GRADES.PROBATION_PAWN]} | GRACE=${mc.cycle1.grades[AUDIT_GRADES.PROBATION_GRACE]} | FAIL=${mc.cycle1.grades[AUDIT_GRADES.FAIL]}`
);
console.log(
  `Liquid Gold: mean ${formatGold(mc.cycle1.goldCents.mean)} | p10 ${formatGold(mc.cycle1.goldCents.p10)} | p50 ${formatGold(mc.cycle1.goldCents.p50)} | p90 ${formatGold(mc.cycle1.goldCents.p90)} (due median ${formatGold(mc.cycle1.dueCents.p50)})`
);
console.log(
  `Ratio: mean ${mc.cycle1.ratio.mean.toFixed(2)}x | p10 ${mc.cycle1.ratio.p10.toFixed(2)}x | p50 ${mc.cycle1.ratio.p50.toFixed(2)}x | p90 ${mc.cycle1.ratio.p90.toFixed(2)}x`
);
console.log(
  `Telemetry: avg hazards ${mc.cycle1.avgHazards} | avg sales ${mc.cycle1.avgSales} | avg balks ${mc.cycle1.avgBalks} | emergency scavenges ${mc.cycle1.emergencyScavenges}`
);

// Sensitivity check on Cycle 1 push count
const planPush2 = SAMPLE_PLAYER_CYCLE_1_PLAN.map((d, i) =>
  i === 8 ? [{ type: 'DELVE', tier: 2, pushRoom3: true }, d[1]] : d
);
const planPush3 = SAMPLE_PLAYER_CYCLE_1_PLAN.map((d, i) =>
  i === 8 || i === 11
    ? d.map((a) => (a.type === 'DELVE' ? { ...a, pushRoom3: true } : a))
    : d
);
const mcPush2 = runMonteCarlo({ seeds: SEEDS, catalog, plan1: planPush2 });
const mcPush3 = runMonteCarlo({ seeds: SEEDS, catalog, plan1: planPush3 });

console.log('\n--- CYCLE 1 SENSITIVITY (4,000.00g Target) ---');
console.log(
  `Sample + D09 push (2 pushes):     clean ${pct(mcPush2.cycle1.cleanRate)} | survival ${pct(mcPush2.cycle1.survivalRate)} | mean ${formatGold(mcPush2.cycle1.goldCents.mean)}`
);
console.log(
  `Sample + D09/D12 push (3 pushes): clean ${pct(mcPush3.cycle1.cleanRate)} | survival ${pct(mcPush3.cycle1.survivalRate)} | mean ${formatGold(mcPush3.cycle1.goldCents.mean)}`
);

const c2TargetCents = computeGrossTargetCents(2);
console.log(`\n--- CYCLE 2 BALANCE PASS (Gross Target: ${formatGold(c2TargetCents)}, Real C1 Carryover) ---`);
console.log(`Entered Cycle 2: ${mc.cycle2.count}/${SEEDS} (${pct(mc.cycle2.enteredRate)})`);
console.log(
  `Carryover Avg: gold ${formatGold(mc.cycle2.carryover.avgGoldCents)} | stock base ${formatGold(mc.cycle2.carryover.avgStockBaseCents)} | bond ranks ${mc.cycle2.carryover.avgBondRanks}`
);
console.log(
  `Conditional Clean Pass: ${mc.cycle2.cleanCount}/${mc.cycle2.count} (${pct(mc.cycle2.cleanRate)}) | Overall Clean: ${pct(mc.cycle2.overallCleanRate)}`
);
console.log(
  `Conditional Survival:   ${mc.cycle2.cleanCount + mc.cycle2.probationCount}/${mc.cycle2.count} (${pct(mc.cycle2.survivalRate)}) | Overall Survival: ${pct(mc.cycle2.overallSurvivalRate)}`
);
console.log(
  `Grades: HONORARY=${mc.cycle2.grades[AUDIT_GRADES.HONORARY_PASS]} | CLEAN=${mc.cycle2.grades[AUDIT_GRADES.CLEAN_PASS]} | PAWN=${mc.cycle2.grades[AUDIT_GRADES.PROBATION_PAWN]} | GRACE=${mc.cycle2.grades[AUDIT_GRADES.PROBATION_GRACE]} | FAIL=${mc.cycle2.grades[AUDIT_GRADES.FAIL]}`
);
console.log(
  `Liquid Gold: mean ${formatGold(mc.cycle2.goldCents.mean)} | p10 ${formatGold(mc.cycle2.goldCents.p10)} | p50 ${formatGold(mc.cycle2.goldCents.p50)} | p90 ${formatGold(mc.cycle2.goldCents.p90)} (due median ${formatGold(mc.cycle2.dueCents.p50)})`
);
console.log(
  `Ratio: mean ${mc.cycle2.ratio.mean.toFixed(2)}x | p10 ${mc.cycle2.ratio.p10.toFixed(2)}x | p50 ${mc.cycle2.ratio.p50.toFixed(2)}x | p90 ${mc.cycle2.ratio.p90.toFixed(2)}x`
);
console.log(
  `Telemetry: avg hazards ${mc.cycle2.avgHazards} | avg sales ${mc.cycle2.avgSales} | avg balks ${mc.cycle2.avgBalks} | emergency scavenges ${mc.cycle2.emergencyScavenges}`
);

// Split Cycle 2 outcomes by Cycle 1 grade
const fromClean = { total: 0, hon: 0, clean: 0, prob: 0, fail: 0, scavs: 0 };
const fromPawn = { total: 0, hon: 0, clean: 0, prob: 0, fail: 0, scavs: 0 };
for (let s = 1; s <= SEEDS; s++) {
  const r = simulateTwoCycleRun(s, { catalog });
  if (!r.cycle2) continue;
  const b = r.cycle1.audit.grade === AUDIT_GRADES.PROBATION_PAWN ? fromPawn : fromClean;
  b.total += 1;
  b.scavs += r.cycle2.telemetry.emergencyScavenges;
  const g = r.cycle2.audit.grade;
  if (g === AUDIT_GRADES.HONORARY_PASS) b.hon += 1;
  else if (g === AUDIT_GRADES.CLEAN_PASS) b.clean += 1;
  else if (g.startsWith('PROBATION')) b.prob += 1;
  else b.fail += 1;
}
console.log(
  `  From C1 CLEAN (${fromClean.total}): HON=${fromClean.hon} | CLEAN=${fromClean.clean} | PROB=${fromClean.prob} | FAIL=${fromClean.fail} | scavs=${fromClean.scavs}`
);
console.log(
  `  From C1 PAWN  (${fromPawn.total}): HON=${fromPawn.hon} | CLEAN=${fromPawn.clean} | PROB=${fromPawn.prob} | FAIL=${fromPawn.fail} | scavs=${fromPawn.scavs}`
);

// Edge-case checks
const replayA = simulateCycle1Run(42, { catalog });
const replayB = simulateCycle1Run(42, { catalog });

const balkState = createSimulationState({
  catalog,
  startingStock: { 'herb-tonic': 1 },
  startingGoldCents: 0,
});
const balkShift = runSpecCounterShiftRng(balkState, catalog, {
  stance: 'standard',
  rng: () => 0.99,
  consumeSlot: false,
});

// Verify T2 RNG hazard rate (~25%), varied dropped items, and no pushRoom3 double-penalty
let t2Hazards = 0;
let pushKeptOnHazard = 0;
const droppedSet = new Set();
const rng = createSeededRng(777);
for (let i = 0; i < 400; i++) {
  const s = createSimulationState({ catalog, day: 4, startingGoldCents: 20000 });
  const r = executeDelve(s, catalog, 2, { pushRoom3: true, rng, consumeSlot: false });
  if (r.hazard) {
    t2Hazards += 1;
    droppedSet.add(r.droppedGoodId);
    if (r.lootGoodIds.includes('moonstone-seal')) pushKeptOnHazard += 1;
  }
}
const t2HazardRate = t2Hazards / 400;
const t2Access = getFloorAccess(createSimulationState({ catalog, day: 4 }), 2);
const pawnRecoveryRate = fromPawn.total > 0 ? (fromPawn.total - fromPawn.fail) / fromPawn.total : 0;

const checks = [
  ['Cycle 1 gross target is 4,000.00g', computeGrossTargetCents(1) === 400000],
  ['Cycle 2 gross target is 7,600.00g (1.90x escalation)', c2TargetCents === 760000],
  ['Cycle 1 Clean Pass rate >= 65% (canonical 1-push plan)', mc.cycle1.cleanRate >= 0.65],
  ['Cycle 1 Survival (incl. Probation) >= 85% (canonical 1-push plan)', mc.cycle1.survivalRate >= 0.85],
  ['Cycle 2 Conditional Clean Pass >= 75% & Survival >= 85%', mc.cycle2.cleanRate >= 0.75 && mc.cycle2.survivalRate >= 0.85],
  ['Cycle 2 Probation entrants recover >= 50% (no death spiral)', pawnRecoveryRate >= 0.5],
  ['100% ledger reconciliation across all 1,000 runs', mc.allReconciled],
  ['Seeded runs are bit-exact reproducible', replayA.audit.liquidGoldCents === replayB.audit.liquidGoldCents && replayA.rngCalls === replayB.rngCalls],
  ['Counter balk keeps item on shelf & consumes slot', balkShift.sales === 0 && balkShift.balks === 3 && balkState.shop.stock['herb-tonic'] === 1],
  ['Delve T2 RNG hazard rate tracks 25% & drops varied safe items', t2Access.hazardChance === 0.25 && t2HazardRate >= 0.18 && t2HazardRate <= 0.32 && droppedSet.size >= 2],
  ['Live RNG hazard does not double-penalize pushRoom3 moonstone-seal', t2Hazards > 0 && pushKeptOnHazard === t2Hazards],
  ['Cycle 2 carryover runs complete with 0 crashes/stalls & 0 Probation emergency scavenges', mc.cycle2.count > 0 && fromPawn.scavs === 0 && mc.cycle2.count === fromClean.total + fromPawn.total],
];

console.log('\n=== EDGE-CASE & BALANCE ASSERTIONS ===');
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${label}`);
  if (!ok) failed += 1;
}
process.exit(failed ? 1 : 0);
