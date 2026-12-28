// Verification harness for Guild Ledger Cycle 1 (14-day loop & Audit formula).
// Run: node scripts/verify-cycle-1.mjs
// Pure deterministic model mirroring docs/day-loop-and-audit-calendar.md

export const CYCLE_CONFIG = {
  cycleDays: 14,
  slotsPerDay: 2, // Daylight, Dusk (Day 14 Dusk = Guild Audit)
  startingGold: 300,
  startingStock: [
    { name: 'Herb Tonic', category: 'apothecary', base: 55 },
    { name: 'Herb Tonic', category: 'apothecary', base: 55 },
    { name: 'Iron Dagger', category: 'smithy', base: 85 },
    { name: 'Iron Dagger', category: 'smithy', base: 85 },
    { name: 'Copper Reliquary', category: 'curios', base: 120 },
  ],
  grossTargetBase: 4000,
  escalationFactor: 1.65,
  bondReliefPerRank: 80,
  bondReliefCapFrac: 0.15,
  pawnRate: 0.50,
  honoraryMult: 1.25,
  graceFloorFrac: 0.85,
  wholesaleRatio: 0.82,
  bramR1WholesaleRatio: 0.72, // -10 percentage points wholesale discount
  delveT1Fee: 60,
  delveT1FeeOrinR1: 40,
  delveT2Fee: 150,
  delveT2FeeOrinR1: 110,
  trustThresholds: [0, 2, 5, 9], // cumulative trust for R0, R1, R2, R3
};

// Fixed 14-day Market Trend calendar for the canonical Cycle 1 paper walkthrough.
export const CYCLE_1_TRENDS = [
  { day: 1, category: 'none', mult: 1.0, label: 'Calm Opening' },
  { day: 2, category: 'apothecary', mult: 1.25, label: 'Tonic Surge (+25% Apothecary)' },
  { day: 3, category: 'smithy', mult: 1.25, label: 'Patrol Requisition (+25% Smithy)' },
  { day: 4, category: 'none', mult: 1.0, label: 'Quiet Market (Tier 2 Vault Opens)' },
  { day: 5, category: 'curios', mult: 1.30, label: 'Noble Auction (+30% Curios)' },
  { day: 6, category: 'apothecary', mult: 1.25, label: 'Fever Scare (+25% Apothecary)' },
  { day: 7, category: 'none', mult: 0.85, label: 'Supply Glut (-15% All)' },
  { day: 8, category: 'smithy', mult: 1.25, label: 'Border Muster (+25% Smithy)' },
  { day: 9, category: 'curios', mult: 1.30, label: 'Scholar Visit (+30% Curios)' },
  { day: 10, category: 'apothecary', mult: 1.25, label: 'Guild Run (+25% Apothecary)' },
  { day: 11, category: 'none', mult: 1.0, label: 'Audit Warning: 3 Days Left' },
  { day: 12, category: 'smithy', mult: 1.30, label: 'Caravan Guard (+30% Smithy)' },
  { day: 13, category: 'curios', mult: 1.35, label: 'Eve Festival (+35% Curios)' },
  { day: 14, category: 'all', mult: 1.15, label: 'Audit Rush (+15% All; Dusk = Audit)' },
];

export const PRICING = {
  fair: { mult: 1.05, accept: 0.95 },
  standard: { mult: 1.20, accept: 0.80, seraR2Accept: 0.90 },
  bold: { mult: 1.40, accept: 0.50, seraR2Accept: 0.65 },
};

// Deterministic representative loot pools (expected average yields per delve).
export function getDelveLoot(tier, orinRank, { hazard = false, pushRoom3 = false } = {}) {
  const poolT1 = [
    { name: 'Herb Tonic', category: 'apothecary', base: 55 },
    { name: 'Iron Dagger', category: 'smithy', base: 85 },
    { name: 'Copper Reliquary', category: 'curios', base: 120 },
  ]; // total base = 260g

  const poolT2Safe = [
    { name: 'Sunbloom Elixir', category: 'apothecary', base: 115 },
    { name: 'Warded Blade', category: 'smithy', base: 185 },
    { name: 'Copper Reliquary', category: 'curios', base: 120 },
  ]; // total base = 420g

  const bonusT2Push = { name: 'Moonstone Seal', category: 'curios', base: 230 };
  const orinBonusItem = tier === 2
    ? { name: 'Copper Reliquary', category: 'curios', base: 120 }
    : { name: 'Herb Tonic', category: 'apothecary', base: 55 };

  let items = tier === 2 ? [...poolT2Safe] : [...poolT1];
  if (tier === 2 && pushRoom3 && !hazard) {
    items.push(bonusT2Push);
  }
  if (orinRank >= 2) {
    items.push(orinBonusItem);
  }
  if (hazard && items.length > 1) {
    items.splice(1, 1); // Lose 1 item; floor of 1 guarantees non-empty return
  }
  return items;
}

export function bondRank(trust) {
  let r = 0;
  for (let i = 1; i < CYCLE_CONFIG.trustThresholds.length; i++) {
    if (trust >= CYCLE_CONFIG.trustThresholds[i]) r = i;
  }
  return r;
}

export function computeAudit(cycle, liquidGold, stock, totalBondRanks, { hasBramGrace = false } = {}) {
  const raw = CYCLE_CONFIG.grossTargetBase * Math.pow(CYCLE_CONFIG.escalationFactor, cycle - 1);
  const grossTarget = Math.round(raw / 50) * 50;
  const maxRelief = Math.floor(CYCLE_CONFIG.bondReliefCapFrac * grossTarget);
  const bondRelief = Math.min(totalBondRanks * CYCLE_CONFIG.bondReliefPerRank, maxRelief);
  const due = grossTarget - bondRelief;
  const stockBase = stock.reduce((s, it) => s + it.base, 0);
  const pawnValue = Math.floor(stockBase * CYCLE_CONFIG.pawnRate);

  let grade = 'FAIL';
  if (liquidGold >= Math.ceil(CYCLE_CONFIG.honoraryMult * due)) {
    grade = 'HONORARY PASS';
  } else if (liquidGold >= due) {
    grade = 'CLEAN PASS';
  } else if (liquidGold + pawnValue >= due) {
    grade = 'PROBATION (PAWN)';
  } else if (hasBramGrace && liquidGold >= Math.ceil(CYCLE_CONFIG.graceFloorFrac * due)) {
    grade = 'PROBATION (GRACE)';
  }

  return {
    cycle,
    grossTarget,
    bondRelief,
    due,
    liquidGold,
    stockBase,
    pawnValue,
    surplus: liquidGold - due,
    ratio: Number((liquidGold / due).toFixed(2)),
    grade,
  };
}

function effectiveTrendMult(item, trend) {
  if (trend.category === 'all') return trend.mult;
  if (trend.category === 'none') return trend.mult < 1 ? trend.mult : 1.0;
  return item.category === trend.category ? trend.mult : 1.0;
}

function createState() {
  return {
    gold: CYCLE_CONFIG.startingGold,
    stock: CYCLE_CONFIG.startingStock.map((x) => ({ ...x })),
    trust: { orin: 0, sera: 0, bram: 0 },
    delvedToday: false,
    countersToday: 0,
    visitedToday: new Set(),
    log: [],
  };
}

function totalRanks(state) {
  return bondRank(state.trust.orin) + bondRank(state.trust.sera) + bondRank(state.trust.bram);
}

function runSlot(state, day, slotName, action) {
  const trend = CYCLE_1_TRENDS[day - 1];
  const orinR = bondRank(state.trust.orin);
  const seraR = bondRank(state.trust.sera);
  const bramR = bondRank(state.trust.bram);

  if (action.type === 'REST') {
    state.log.push({ day, slot: slotName, action: 'REST', deltaGold: 0, goldAfter: state.gold, stockCount: state.stock.length, note: 'No action' });
    return;
  }

  if (action.type === 'BUY_WHOLESALE') {
    const ratio = bramR >= 1 ? CYCLE_CONFIG.bramR1WholesaleRatio : CYCLE_CONFIG.wholesaleRatio;
    for (const item of action.items) {
      const cost = Math.round(item.base * ratio);
      if (state.gold >= cost) {
        state.gold -= cost;
        state.stock.push({ ...item });
      }
    }
    if (action.then) return runSlot(state, day, slotName, action.then);
  }

  if (action.type === 'DELVE') {
    if (state.delvedToday) throw new Error(`Day ${day} ${slotName}: cannot DELVE twice in one day`);
    let tier = action.tier || 1;
    if (tier === 2 && day < 4 && orinR < 1) throw new Error(`Day ${day}: Tier 2 locked`);
    let fee = tier === 2
      ? (orinR >= 1 ? CYCLE_CONFIG.delveT2FeeOrinR1 : CYCLE_CONFIG.delveT2Fee)
      : (orinR >= 1 ? CYCLE_CONFIG.delveT1FeeOrinR1 : CYCLE_CONFIG.delveT1Fee);
    let fellBack = false;
    if (state.gold < fee) {
      if (tier === 2) {
        tier = 1;
        fee = orinR >= 1 ? CYCLE_CONFIG.delveT1FeeOrinR1 : CYCLE_CONFIG.delveT1Fee;
        fellBack = true;
      }
      if (state.gold < fee) fee = 0; // Emergency shallow scavenge prevents soft-lock
    }
    state.gold -= fee;
    state.delvedToday = true;
    const loot = (fee === 0 && tier === 1 && orinR === 0)
      ? [{ name: 'Herb Tonic', category: 'apothecary', base: 55 }, { name: 'Iron Dagger', category: 'smithy', base: 85 }]
      : getDelveLoot(tier, orinR, { hazard: !!action.hazard, pushRoom3: !!action.pushRoom3 });
    state.stock.push(...loot);
    const lootVal = loot.reduce((s, it) => s + it.base, 0);
    state.log.push({
      day,
      slot: slotName,
      action: `DELVE T${tier}${action.pushRoom3 ? '+' : ''}${action.hazard ? ' (hazard)' : ''}${fellBack ? ' (fb)' : ''}`,
      deltaGold: -fee,
      goldAfter: state.gold,
      stockCount: state.stock.length,
      note: `-${fee}g fee, +${loot.length} items (${lootVal}g base)`,
    });
    return;
  }

  if (action.type === 'BOND') {
    const npc = action.npc;
    if (state.visitedToday.has(npc)) throw new Error(`Day ${day} ${slotName}: already visited ${npc}`);
    state.visitedToday.add(npc);
    let giftCost = 0;
    let trustGain = 1;
    if (action.gift) {
      giftCost = 40;
      if (state.gold >= giftCost) {
        state.gold -= giftCost;
        trustGain = 2;
      } else {
        giftCost = 0;
      }
    }
    const before = bondRank(state.trust[npc]);
    state.trust[npc] += trustGain;
    const after = bondRank(state.trust[npc]);

    let microGold = 0;
    let microNote = '';
    if (npc === 'orin') {
      state.stock.push({ name: 'Scrap Tonic', category: 'apothecary', base: 30 });
      microNote = '+1 Scrap Tonic (30g base)';
    } else if (npc === 'sera') {
      microNote = 'Next trend revealed + patience';
    } else if (npc === 'bram') {
      microGold = 25;
      state.gold += microGold;
      microNote = '+25g referral fee';
    }
    const rankUp = after > before ? ` [RANK UP ${before}->${after}]` : '';
    state.log.push({
      day,
      slot: slotName,
      action: `BOND ${npc[0].toUpperCase()}${npc.slice(1)}${giftCost ? '+Gift' : ''}`,
      deltaGold: microGold - giftCost,
      goldAfter: state.gold,
      stockCount: state.stock.length,
      note: `trust ${state.trust[npc]}${rankUp}; ${microNote}`,
    });
    return;
  }

  if (action.type === 'COUNTER') {
    const baseCust = state.countersToday === 0 ? 3 : 2;
    const customers = baseCust + (seraR >= 3 ? 1 : 0);
    state.countersToday += 1;
    const stance = PRICING[action.stance || 'standard'];
    const acceptRate = (action.stance === 'standard' && seraR >= 2)
      ? stance.seraR2Accept
      : (action.stance === 'bold' && seraR >= 2 ? stance.seraR2Accept : stance.accept);
    const seraBonus = seraR >= 2 ? 1.10 : 1.00;
    const maxSales = action.salesOverride ?? Math.max(1, Math.round(customers * acceptRate));

    if (!action.naiveOrder) {
      state.stock.sort((a, b) => {
        const av = a.base * effectiveTrendMult(a, trend);
        const bv = b.base * effectiveTrendMult(b, trend);
        return bv - av;
      });
    }

    const sold = [];
    let revenue = 0;
    const count = Math.min(state.stock.length, maxSales);
    for (let i = 0; i < count; i++) {
      const item = state.stock.shift();
      const tMult = effectiveTrendMult(item, trend);
      const price = Math.round(item.base * tMult * stance.mult * seraBonus);
      revenue += price;
      sold.push(`${item.name}(${price}g)`);
    }
    state.gold += revenue;
    state.log.push({
      day,
      slot: slotName,
      action: `COUNTER (${action.stance || 'standard'})`,
      deltaGold: revenue,
      goldAfter: state.gold,
      stockCount: state.stock.length,
      note: sold.length ? `Sold ${sold.length}/${customers}: ${sold.join(', ')}` : 'No stock sold!',
    });
    return;
  }
}

export function simulate(name, plan) {
  const state = createState();
  for (let day = 1; day <= CYCLE_CONFIG.cycleDays; day++) {
    state.delvedToday = false;
    state.countersToday = 0;
    state.visitedToday = new Set();
    const dayPlan = plan[day - 1];
    runSlot(state, day, 'Daylight', dayPlan[0]);
    if (day < CYCLE_CONFIG.cycleDays) {
      runSlot(state, day, 'Dusk', dayPlan[1]);
    }
  }
  const ranks = {
    orin: bondRank(state.trust.orin),
    sera: bondRank(state.trust.sera),
    bram: bondRank(state.trust.bram),
  };
  const audit = computeAudit(1, state.gold, state.stock, totalRanks(state), { hasBramGrace: ranks.bram >= 2 });
  return { name, state, ranks, audit };
}

// --- Player Archetypes ---

// 1. Canonical Sample Player ("Paper Walkthrough" — balanced triad, realistic imperfections:
//    1 hazard loss on Day 6, 1 balk leaving 2 sales on Day 6, pushes Room 3 once on Day 11,
//    builds Orin R2, Sera R2, Bram R1).
const samplePlan = [
  [{ type: 'DELVE', tier: 1 }, { type: 'COUNTER', stance: 'standard' }],                    // D1
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'orin' }],                 // D2 Orin t1
  [{ type: 'DELVE', tier: 1 }, { type: 'BOND', npc: 'orin' }],                              // D3 Orin t2 -> R1
  [{ type: 'DELVE', tier: 2 }, { type: 'BOND', npc: 'sera' }],                              // D4 Sera t1
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera' }],                 // D5 Sera t2 -> R1
  [{ type: 'DELVE', tier: 2, hazard: true }, { type: 'COUNTER', stance: 'standard', salesOverride: 2 }], // D6
  [{ type: 'BOND', npc: 'bram' }, { type: 'BOND', npc: 'orin' }],                           // D7 Bram t1, Orin t3 (skip glut)
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }],     // D8 Sera t4
  [{ type: 'DELVE', tier: 2 }, { type: 'BOND', npc: 'bram' }],                              // D9 Bram t2 -> R1
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera' }],                 // D10 Sera t5 -> R2
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'orin', gift: true }], // D11 Orin t5 -> R2
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'DELVE', tier: 2 }],                    // D12
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'COUNTER', stance: 'fair' }],           // D13
  [{ type: 'COUNTER', stance: 'fair' }],                                                    // D14 AM (PM = AUDIT)
];

// 2. Counter-Only Wholesale Flipper (never delves)
const wholesaleItem = { name: 'Copper Reliquary', category: 'curios', base: 120 };
const counterOnlyPlan = Array.from({ length: 14 }, (_, i) => {
  const day = i + 1;
  const buy = { type: 'BUY_WHOLESALE', items: [wholesaleItem, wholesaleItem], then: { type: 'COUNTER', stance: 'standard' } };
  if (day === 14) return [{ type: 'COUNTER', stance: 'standard' }];
  return [buy, { type: 'COUNTER', stance: 'standard' }];
});

// 3. Hoarder / Pure Delver (only opens counter 3 times)
const pureDelverPlan = Array.from({ length: 14 }, (_, i) => {
  const day = i + 1;
  if (day === 14) return [{ type: 'COUNTER', stance: 'fair' }];
  if (day === 6 || day === 12) return [{ type: 'DELVE', tier: day >= 4 ? 2 : 1 }, { type: 'COUNTER', stance: 'fair' }];
  return [{ type: 'DELVE', tier: day >= 4 ? 2 : 1 }, { type: 'REST' }];
});

// 4. Pure Social (spams bonds to test relief cap)
const pureSocialPlan = Array.from({ length: 14 }, (_, i) => {
  const day = i + 1;
  if (day === 14) return [{ type: 'COUNTER', stance: 'fair' }];
  const npcs = ['orin', 'sera', 'bram'];
  return [{ type: 'BOND', npc: npcs[day % 3] }, { type: 'BOND', npc: npcs[(day + 1) % 3] }];
});

// 5. Timid (T1 only, Fair pricing, no bonds, naive display order)
const timidPlan = Array.from({ length: 14 }, (_, i) => {
  const day = i + 1;
  if (day === 14) return [{ type: 'COUNTER', stance: 'fair', naiveOrder: true }];
  return [{ type: 'DELVE', tier: 1 }, { type: 'COUNTER', stance: 'fair', naiveOrder: true }];
});

// 6. Grinder (T2 safe + Standard pricing, skips ALL bonds)
const grinderNoBondPlan = Array.from({ length: 14 }, (_, i) => {
  const day = i + 1;
  if (day === 14) return [{ type: 'COUNTER', stance: 'standard' }];
  if (day === 7) return [{ type: 'DELVE', tier: 2 }, { type: 'COUNTER', stance: 'fair' }];
  return [{ type: 'DELVE', tier: day >= 4 ? 2 : 1 }, { type: 'COUNTER', stance: 'standard' }];
});

// 7. Optimizer (early Orin R2 + Sera R2/R3, T2 Push, skips Day 7 glut)
const optimizerPlan = [
  [{ type: 'DELVE', tier: 1 }, { type: 'BOND', npc: 'orin', gift: true }],                  // D1 Orin R1
  [{ type: 'DELVE', tier: 2 }, { type: 'BOND', npc: 'orin', gift: true }],                  // D2 Orin t4
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'orin' }],                 // D3 Orin R2
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'sera', gift: true }], // D4 Sera R1
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }],     // D5 Sera t4
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'sera' }],             // D6 Sera R2
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'BOND', npc: 'bram', gift: true }], // D7 Bram R1
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'COUNTER', stance: 'standard' }],   // D8
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }],     // D9 Sera t7
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'BOND', npc: 'sera', gift: true }],     // D10 Sera R3
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'COUNTER', stance: 'standard' }],   // D11
  [{ type: 'DELVE', tier: 2, pushRoom3: true }, { type: 'COUNTER', stance: 'standard' }],   // D12
  [{ type: 'COUNTER', stance: 'standard' }, { type: 'COUNTER', stance: 'standard' }],       // D13
  [{ type: 'COUNTER', stance: 'fair' }],                                                    // D14
];

const results = [
  simulate('1. Sample Player (Balanced)', samplePlan),
  simulate('2. Counter-Only (Wholesale)', counterOnlyPlan),
  simulate('3. Pure Delver (Hoarder)', pureDelverPlan),
  simulate('4. Pure Social (Bond Spam)', pureSocialPlan),
  simulate('5. Timid (T1 + Fair + No Bond)', timidPlan),
  simulate('6. Grinder (T2 Safe + No Bond)', grinderNoBondPlan),
  simulate('7. Optimizer (T2+ + Early R2/R3)', optimizerPlan),
];

console.log('=== GUILD LEDGER — CYCLE 1 VERIFICATION SUMMARY ===\n');
for (const r of results) {
  const a = r.audit;
  console.log(
    `${r.name.padEnd(34)} | Gold: ${String(a.liquidGold).padStart(5)}g | Due: ${String(a.due).padStart(4)}g (Gross ${a.grossTarget} - Relief ${a.bondRelief}) | Stock: ${String(a.stockBase).padStart(4)}g | Ratio: ${a.ratio.toFixed(2)}x | Ranks O${r.ranks.orin}/S${r.ranks.sera}/B${r.ranks.bram} | ${a.grade}`
  );
}

console.log('\n=== DETAILED 14-DAY WALKTHROUGH: 1. Sample Player (Balanced) ===\n');
for (const entry of results[0].state.log) {
  const d = `D${String(entry.day).padStart(2, '0')}`;
  const s = entry.slot === 'Daylight' ? 'AM' : 'PM';
  const sign = entry.deltaGold >= 0 ? '+' : '';
  console.log(`${d} ${s} | ${entry.action.padEnd(20)} | ${(`${sign}${entry.deltaGold}g`).padStart(7)} -> ${String(entry.goldAfter).padStart(4)}g | Stock: ${String(entry.stockCount).padStart(2)} | ${entry.note}`);
}

console.log('\n--- CYCLE 1–4 AUDIT TARGET ESCALATION ---');
for (let c = 1; c <= 4; c++) {
  const a = computeAudit(c, 0, [], 0);
  console.log(`Cycle ${c}: GrossTarget = ${a.grossTarget}g | Max Bond Relief (15%) = ${Math.floor(a.grossTarget * CYCLE_CONFIG.bondReliefCapFrac)}g | Min Possible Due = ${a.grossTarget - Math.floor(a.grossTarget * CYCLE_CONFIG.bondReliefCapFrac)}g`);
}

// Balance assertions
const byName = Object.fromEntries(results.map((r) => [r.name, r]));
const checks = [
  ['Sample player achieves CLEAN PASS (not trivial honorary)', byName['1. Sample Player (Balanced)'].audit.grade === 'CLEAN PASS'],
  ['Sample player margin is healthy but tense (1.02x - 1.24x)', byName['1. Sample Player (Balanced)'].audit.ratio >= 1.02 && byName['1. Sample Player (Balanced)'].audit.ratio <= 1.24],
  ['Counter-only cannot Clean/Honorary pass', !['CLEAN PASS', 'HONORARY PASS'].includes(byName['2. Counter-Only (Wholesale)'].audit.grade)],
  ['Pure Delver cannot Clean/Honorary pass', !['CLEAN PASS', 'HONORARY PASS'].includes(byName['3. Pure Delver (Hoarder)'].audit.grade)],
  ['Pure Social fails (15% relief cap holds)', byName['4. Pure Social (Bond Spam)'].audit.grade === 'FAIL'],
  ['Timid T1-only cannot Clean/Honorary pass', !['CLEAN PASS', 'HONORARY PASS'].includes(byName['5. Timid (T1 + Fair + No Bond)'].audit.grade)],
  ['Grinder (No Bond) only scrapes Probation (bonds matter)', byName['6. Grinder (T2 Safe + No Bond)'].audit.grade === 'PROBATION (PAWN)'],
  ['Optimizer achieves HONORARY PASS', byName['7. Optimizer (T2+ + Early R2/R3)'].audit.grade === 'HONORARY PASS'],
];

// Edge-case formula checks
const reliefCap = computeAudit(1, 0, [], 20);
checks.push(['Bond relief caps at 15% (600g on C1 even with 20 ranks)', reliefCap.bondRelief === 600 && reliefCap.due === 3400]);
checks.push(['Honorary threshold exact (4500g vs 3600g due = HONORARY)', computeAudit(1, 4500, [], 5).grade === 'HONORARY PASS']);
checks.push(['Honorary threshold -1g (4499g vs 3600g due = CLEAN PASS)', computeAudit(1, 4499, [], 5).grade === 'CLEAN PASS']);
checks.push(['Clean pass exact (3600g vs 3600g due = CLEAN PASS)', computeAudit(1, 3600, [], 5).grade === 'CLEAN PASS']);
checks.push(['Shortfall -1g without stock or grace = FAIL', computeAudit(1, 3599, [], 5, { hasBramGrace: false }).grade === 'FAIL']);
checks.push(['Shortfall within 15% with Bram R2 grace = PROBATION (GRACE)', computeAudit(1, 3060, [], 5, { hasBramGrace: true }).grade === 'PROBATION (GRACE)']);
checks.push(['Shortfall below 85% even with Bram R2 grace = FAIL', computeAudit(1, 3059, [], 5, { hasBramGrace: true }).grade === 'FAIL']);
checks.push(['Pawn liquidation covers shortfall at 50% base value', computeAudit(1, 3400, [{ base: 400 }], 5).grade === 'PROBATION (PAWN)']);

// Soft-lock guard: 0 gold, 0 stock can still run Tier 1 emergency scavenge
const brokeState = createState();
brokeState.gold = 0;
brokeState.stock = [];
runSlot(brokeState, 1, 'Daylight', { type: 'DELVE', tier: 1 });
checks.push(['Soft-lock guard: 0g/0-stock T1 delve costs 0g and yields 2 items', brokeState.gold === 0 && brokeState.stock.length === 2]);

// Daily limit guards
let doubleDelveBlocked = false;
try { runSlot(brokeState, 1, 'Dusk', { type: 'DELVE', tier: 1 }); } catch { doubleDelveBlocked = true; }
checks.push(['Daily guard: double DELVE blocked', doubleDelveBlocked]);

brokeState.visitedToday = new Set();
runSlot(brokeState, 2, 'Daylight', { type: 'BOND', npc: 'orin' });
let doubleBondBlocked = false;
try { runSlot(brokeState, 2, 'Dusk', { type: 'BOND', npc: 'orin' }); } catch { doubleBondBlocked = true; }
checks.push(['Daily guard: visiting same Confidant twice blocked', doubleBondBlocked]);

console.log('\n=== BALANCE ASSERTIONS ===');
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'PASS' : 'FAIL'} - ${label}`);
  if (!ok) failed++;
}
process.exit(failed ? 1 : 0);
