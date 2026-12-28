// Deterministic seeded PRNG (Mulberry32) and percentile helpers for Guild Ledger.
// Used by live COUNTER/DELVE RNG and headless Monte Carlo verification.

/**
 * Create a reproducible pseudo-random number generator yielding floats in [0, 1).
 */
export function createSeededRng(seed = 1) {
  let state = (Number(seed) >>> 0) || 0x9e3779b9;
  let calls = 0;

  function next() {
    calls += 1;
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  next.seed = seed >>> 0;
  next.getCalls = () => calls;
  return next;
}

/**
 * Compute a linear-interpolated percentile from a numeric array (does not mutate input).
 */
export function percentile(values, p) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const clamped = Math.max(0, Math.min(1, p));
  const idx = (sorted.length - 1) * clamped;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  const weight = idx - lo;
  return sorted[lo] * (1 - weight) + sorted[hi] * weight;
}

/**
 * Compute mean of a numeric array.
 */
export function mean(values) {
  if (!Array.isArray(values) || values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) sum += values[i];
  return sum / values.length;
}
