import { parseAmount, type CurrencyCode, type IsoDate } from '@tijori/core';

/** What banks call a fixed deposit. Liv (Emirates NBD) calls it a Goal. */
export const DEFAULT_FD_WORDS = ['fixed deposit', 'FD', 'term deposit', 'TD', 'deposit account'];

export function defaultFdWords(institution: string): string[] {
  return /\bliv\b/i.test(institution) ? ['Goal', 'Goal account', ...DEFAULT_FD_WORDS] : DEFAULT_FD_WORDS;
}

export type FdEvent = 'opened' | 'matured' | 'renewed';

export interface FdMessage {
  event: FdEvent;
  amountMinor?: number;
  ratePct?: number;
  maturesOn?: IsoDate;
  /** Last 4 digits of the deposit number, when the message has one. */
  ref?: string;
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
const two = (n: number) => String(n).padStart(2, '0');

const DATE = String.raw`(\d{4}-\d{2}-\d{2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{2,4}|\d{1,2}[- ](?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[- ,]+\d{2,4})`;

/** Day-first dates in the forms banks use: 14-12-2026, 14/12/26, 14-Dec-2026, 14 Dec 26, 2026-12-14. */
export function parseBankDate(t: string): IsoDate | undefined {
  const s = t.trim().toLowerCase();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(s);
  if (m) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${y}-${two(Number(m[2]))}-${two(Number(m[1]))}` : undefined;
  }
  m = /^(\d{1,2})[- ]([a-z]{3})[a-z]*[- ,]+(\d{2,4})$/.exec(s);
  if (m && MONTHS[m[2]!]) {
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${two(MONTHS[m[2]!]!)}-${two(Number(m[1]))}`;
  }
  return undefined;
}

const escapeRx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const MONEY = String.raw`(?:₹|Rs\.?|INR|AED|Dhs?\.?|USD|US\$|\$)\s?(\d[\d,]*(?:\.\d{1,2})?)`;

/** Reads an FD message for a bank whose deposits go by `words`. Null for anything else. */
export function readFdMessage(body: string, words: readonly string[], currency: CurrencyCode): FdMessage | null {
  const named = words.some((w) => new RegExp(`(^|[^a-z])${escapeRx(w)}([^a-z]|$)`, 'i').test(body));
  if (!named) return null;
  const event: FdEvent | null = /\b(renew(?:ed|al)|rolled over|auto[- ]?renew)/i.test(body)
    ? 'renewed'
    : /\b(matured|has matured|maturity proceeds|closed|redeemed|prematurely|withdrawn from)\b/i.test(body)
      ? 'matured'
      : /\b(opened|created|booked|placed|started|set up|successfully (?:opened|created)|is now active|activated)\b/i.test(body)
        ? 'opened'
        : null;
  if (!event) return null;
  const out: FdMessage = { event };
  const money = new RegExp(MONEY, 'i').exec(body);
  if (money) {
    try {
      out.amountMinor = parseAmount(money[1]!, currency).minor;
    } catch {
      /* not an amount */
    }
  }
  const rate = /(\d{1,2}(?:\.\d{1,2})?)\s?%/.exec(body);
  if (rate) out.ratePct = Number(rate[1]);
  // The maturity date sits after "matur…" or "due"; otherwise the latest date in the message.
  const near = new RegExp(String.raw`(?:matur\w*|due)\D{0,20}?${DATE}`, 'i').exec(body);
  const all = [...body.matchAll(new RegExp(DATE, 'gi'))].map((x) => parseBankDate(x[1]!)).filter((d): d is IsoDate => !!d);
  const maturity = (near && parseBankDate(near[1]!)) || (event === 'opened' && all.length ? all.sort().at(-1) : undefined);
  if (maturity) out.maturesOn = maturity;
  const ref = /(?:no\.?|number|a\/c|acct|account|#)\s*[:.]?\s*[xX*]*(\d{3,})/i.exec(body);
  if (ref) out.ref = ref[1]!.slice(-4);
  return out;
}

/** Whole months between two dates, at least 1. */
export function monthsBetween(from: IsoDate, to: IsoDate): number {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const days = td! - fd!;
  const m = (ty! - fy!) * 12 + (tm! - fm!) + (days >= 15 ? 1 : days <= -15 ? -1 : 0);
  return Math.max(1, m);
}
