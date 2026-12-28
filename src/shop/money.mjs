// Exact integer-cent accounting helpers for Guild Ledger.
// All internal gold accounting is stored in integer cents (1g = 100 cents)
// to eliminate binary floating-point rounding drift.

export const CENTS_PER_GOLD = 100;

export function assertCents(value, label = 'amountCents') {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new TypeError(`${label} must be a safe integer (cents), got ${String(value)}`);
  }
  return value;
}

export function assertPositiveInt(value, label = 'value') {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) {
    throw new TypeError(`${label} must be a positive safe integer, got ${String(value)}`);
  }
  return value;
}

export function assertNonNegativeInt(value, label = 'value') {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new TypeError(`${label} must be a non-negative safe integer, got ${String(value)}`);
  }
  return value;
}

/**
 * Convert a gold amount (number or decimal string like "12.34") into exact integer cents.
 * Rejects sub-cent precision rather than silently dropping fractions unless allowRounding=true.
 */
export function toCents(gold, { allowRounding = false } = {}) {
  if (typeof gold === 'string') {
    const trimmed = gold.trim().replace(/g$/i, '');
    const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(trimmed);
    if (!match) {
      throw new TypeError(`Invalid gold string: "${gold}"`);
    }
    const sign = match[1] === '-' ? -1 : 1;
    const whole = Number(match[2]);
    const fracRaw = match[3] || '';
    if (fracRaw.length > 2 && !allowRounding) {
      throw new RangeError(`Gold amount "${gold}" exceeds cent precision (max 2 decimal places)`);
    }
    const frac = fracRaw.length <= 2
      ? Number(fracRaw.padEnd(2, '0'))
      : Math.round(Number(`${fracRaw.slice(0, 2)}.${fracRaw.slice(2)}`));
    const cents = sign * (whole * CENTS_PER_GOLD + frac);
    return assertCents(cents === 0 ? 0 : cents, 'gold');
  }

  if (typeof gold !== 'number' || !Number.isFinite(gold)) {
    throw new TypeError(`Gold amount must be a finite number or decimal string, got ${String(gold)}`);
  }

  const scaled = gold * CENTS_PER_GOLD;
  const rounded = Math.round(scaled);
  if (!allowRounding && Math.abs(scaled - rounded) > 1e-6) {
    throw new RangeError(`Gold amount ${gold} exceeds cent precision (max 2 decimal places)`);
  }
  return assertCents(rounded === 0 ? 0 : rounded, 'gold');
}

/**
 * Convert integer cents to a numeric gold value rounded to 2 decimal places.
 */
export function fromCents(cents) {
  assertCents(cents, 'cents');
  return Number((cents / CENTS_PER_GOLD).toFixed(2));
}

/**
 * Format integer cents as a fixed 2-decimal gold string, e.g. "123.45g" or "-4.50g".
 */
export function formatGold(cents, { suffix = 'g' } = {}) {
  assertCents(cents, 'cents');
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / CENTS_PER_GOLD);
  const rem = String(abs % CENTS_PER_GOLD).padStart(2, '0');
  return `${sign}${whole}.${rem}${suffix}`;
}

/**
 * Multiply an integer-cent amount by a finite non-negative multiplier and round to nearest cent.
 */
export function applyMultiplierCents(cents, multiplier) {
  assertCents(cents, 'cents');
  if (typeof multiplier !== 'number' || !Number.isFinite(multiplier) || multiplier < 0) {
    throw new TypeError(`Multiplier must be a finite non-negative number, got ${String(multiplier)}`);
  }
  // Small epsilon stabilizes exact halves represented slightly below (e.g. 1.005 * 100).
  const result = Math.round(cents * multiplier + Number.EPSILON * Math.abs(cents) * multiplier);
  return assertCents(result === 0 ? 0 : result, 'multipliedCents');
}
