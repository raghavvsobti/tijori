export type CurrencyCode = 'AED' | 'USD' | 'INR';

export interface Money {
  readonly minor: number;
  readonly currency: CurrencyCode;
}

export class CurrencyMismatchError extends Error {
  constructor(a: CurrencyCode, b: CurrencyCode) {
    super(`Cannot combine ${a} with ${b}; each currency is its own ledger`);
    this.name = 'CurrencyMismatchError';
  }
}

/** Decimal places held in minor units. INR keeps paise internally. */
export const MINOR_DIGITS: Record<CurrencyCode, number> = { AED: 2, USD: 2, INR: 2 };

export function money(minor: number, currency: CurrencyCode): Money {
  if (!Number.isSafeInteger(minor)) throw new RangeError(`minor must be a safe integer, got ${minor}`);
  return { minor, currency };
}

function same(a: Money, b: Money): void {
  if (a.currency !== b.currency) throw new CurrencyMismatchError(a.currency, b.currency);
}

export const add = (a: Money, b: Money): Money => (same(a, b), money(a.minor + b.minor, a.currency));
export const subtract = (a: Money, b: Money): Money => (same(a, b), money(a.minor - b.minor, a.currency));
export const negate = (a: Money): Money => money(-a.minor || 0, a.currency);
export const isZero = (a: Money): boolean => a.minor === 0;

export function sum(items: readonly Money[], currency: CurrencyCode): Money {
  return items.reduce<Money>((acc, m) => add(acc, m), money(0, currency));
}

/** Split by ratios with largest-remainder rounding, so parts always add back to the total. */
export function allocate(total: Money, ratios: readonly number[]): Money[] {
  if (ratios.length === 0 || ratios.some((r) => !(r > 0))) throw new RangeError('ratios must be positive');
  const weight = ratios.reduce((a, r) => a + r, 0);
  const sign = total.minor < 0 ? -1 : 1;
  const abs = Math.abs(total.minor);
  const raw = ratios.map((r) => (abs * r) / weight);
  const floors = raw.map(Math.floor);
  let left = abs - floors.reduce((a, f) => a + f, 0);
  const order = raw.map((v, i) => ({ i, frac: v - Math.floor(v) })).sort((x, y) => y.frac - x.frac || x.i - y.i);
  for (const { i } of order) {
    if (left === 0) break;
    floors[i] = (floors[i] ?? 0) + 1;
    left -= 1;
  }
  return floors.map((f) => money(sign * f || 0, total.currency));
}

/** Parse "9,265.00" or "1,50,000" into minor units. */
export function parseAmount(text: string, currency: CurrencyCode): Money {
  const clean = text.replace(/,/g, '').trim();
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) throw new SyntaxError(`Not an amount: "${text}"`);
  const [whole = '0', frac = ''] = clean.split('.');
  const minor = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  return money(minor, currency);
}

const SYMBOL: Record<CurrencyCode, string> = { AED: 'AED ', USD: '$', INR: 'Rs ' };

export interface FormatOptions {
  /** Show "+" on positive amounts (income, refunds). */
  signed?: boolean;
}

/**
 * How amounts show on screen. `scale` multiplies every amount (demo mode: made-up but consistent numbers, so totals still add up).
 * `mask` hides the digits. Stored data never changes; only formatMoney reads this.
 */
export interface MoneyDisplay {
  scale: number;
  mask: boolean;
}

const REAL: MoneyDisplay = { scale: 1, mask: false };
let display: MoneyDisplay = REAL;

export function setMoneyDisplay(d: MoneyDisplay): void {
  display = d.scale > 0 ? d : REAL;
}

export const moneyDisplay = (): MoneyDisplay => display;

/** Runs `fn` with real amounts, for anything that leaves the screen: exports, reports, notifications. */
export function withRealMoney<T>(fn: () => T): T {
  const before = display;
  display = REAL;
  try {
    return fn();
  } finally {
    display = before;
  }
}

/** What a hidden amount shows. */
export const MASKED = '••••';

export function formatMoney(m: Money, opts: FormatOptions = {}): string {
  const sign = m.minor < 0 ? '−' : opts.signed && m.minor > 0 ? '+' : '';
  if (display.mask) return `${sign}${SYMBOL[m.currency]}${MASKED}`;
  const abs = Math.abs(display.scale === 1 ? m.minor : Math.round(m.minor * display.scale)) / 100;
  const body = m.currency === 'INR' ? Math.round(abs).toLocaleString('en-IN') : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}${SYMBOL[m.currency]}${body}`;
}
