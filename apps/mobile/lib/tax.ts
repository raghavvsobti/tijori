import { NEW_REGIME, TDS_PCT, addMonths, daysBetween, incomeTax, taxZone, type Account, type Category, type DepositType, type Entry, type IsoDate, type TaxZone } from '@tijori/core';
import type { Deposit } from './investments';

/*
 * India tax for an NRI, new regime. Verified with web search on 2026-12-07:
 * - Slabs FY 2026-27 (unchanged from FY 2025-26, Budget 2025; Budget 2026 kept them): 0% to 4 L,
 *   5% 4-8 L, 10% 8-12 L, 15% 12-16 L, 20% 16-20 L, 25% 20-24 L, 30% above.
 *   Source: bajajfinserv.in/investments/income-tax-slabs, finlecture.in "Income Tax for NRI FY 2026-27".
 *   The table itself lives in @tijori/core NEW_REGIME (same numbers).
 * - Section 87A rebate (Rs 60,000 up to Rs 12 L, new regime) is for residents only: NRIs get none.
 *   Source: taxmann.com "rebate under section 87A / section 156".
 * - Standard deduction (Rs 75,000 new regime) applies only to salary. Interest income gets none.
 * - Health and education cess: 4% of tax (plus surcharge). Surcharge starts above Rs 50 L: not modelled.
 * - NRE interest is exempt: section 10(4)(ii) of the 1961 Act, Schedule IV (S. No. 1) of the
 *   Income-tax Act 2025. Source: aubsp.com section-wise comparison; sbnri.com NRI taxation guide.
 * - NRO interest TDS for NRIs: 30% plus surcharge plus 4% cess under section 195 (now section 393 of
 *   the 2025 Act) = 31.2% without surcharge. Source: finlecture.in, sbnri.com.
 * - ITR due date for individuals filing ITR-1/ITR-2 (no business income): 31 July after the year ends.
 *   Source: caclubindia.com "Income Tax Act 2025: ITR filing deadlines rationalised for FY 2026-27".
 */
export const NRO_TDS_PCT = 31.2;
export const CESS_PCT = 4;
export const NIL_UP_TO = 4_00_000 * 100;
export const ITR_DUE_MONTH_DAY = '07-31';

/** Years whose slab table equals another one in core: FY 2025-26 had the same slabs as FY 2026-27. */
const SLABS_OF: Record<string, string> = { '2025-26': '2026-27' };

export type TaxClass = 'NRE' | 'NRO' | 'Resident';
export const TAX_SETTINGS_KEY = 'taxSettings';

export interface TaxYearInput {
  /** Rent, salary in India, anything else taxable, in paise. */
  otherMinor?: number;
  /** TDS the payer cut on that other income. */
  otherTdsMinor?: number;
  /** TDS the user typed for a source, overriding the estimate. Keys: 'nroFd', 'savings'. */
  tds?: Partial<Record<'nroFd' | 'savings', number>>;
  /** Total TDS as per AIS / Form 26AS. */
  aisTdsMinor?: number;
}

export interface TaxSettings {
  /** Bank accounts whose interest is tax-free (NRE) or taxable (NRO, Resident). Unset: guessed. */
  accounts?: Record<string, TaxClass>;
  years?: Record<string, TaxYearInput>;
}

// ---------- Financial year ----------

/** '2026-27' for any date from 1 Apr 2026 to 31 Mar 2027. */
export function fyOf(date: IsoDate): string {
  const y = Number(date.slice(0, 4));
  const start = Number(date.slice(5, 7)) >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
}

export function fyRange(fy: string): { start: IsoDate; end: IsoDate } {
  const y = Number(fy.slice(0, 4));
  return { start: `${y}-04-01`, end: `${y + 1}-03-31` };
}

/** 'FY 2026–27'. */
export const fyLabel = (fy: string): string => `FY ${fy.replace('-', '–')}`;

export function shiftFy(fy: string, n: number): string {
  return fyOf(`${Number(fy.slice(0, 4)) + n}-04-01`);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Filing deadline for the year's return, ISO and as '31 Jul 2027'. */
export function filingDue(fy: string): { on: IsoDate; label: string } {
  const y = Number(fy.slice(0, 4)) + 1;
  const [m, d] = ITR_DUE_MONTH_DAY.split('-').map(Number) as [number, number];
  return { on: `${y}-${ITR_DUE_MONTH_DAY}`, label: `${d} ${MONTHS[m - 1]} ${y}` };
}

// ---------- Tax ----------

export interface ZoneInfo {
  zone: TaxZone;
  /** '0%', '5%', '10%', '15–30%'. */
  rate: string;
  /** '₹0 to ₹4 L', 'Above ₹12 L'. */
  range: string;
}

const ZONES: Record<TaxZone, Omit<ZoneInfo, 'zone'>> = {
  green: { rate: '0%', range: 'Up to ₹4 L' },
  yellow: { rate: '5%', range: '₹4 L to ₹8 L' },
  orange: { rate: '10%', range: '₹8 L to ₹12 L' },
  red: { rate: '15–30%', range: 'Above ₹12 L' },
};

export function zoneOf(taxableMinor: number): ZoneInfo {
  const zone = taxZone(taxableMinor);
  return { zone, ...ZONES[zone] };
}

/** Where the income sits on a 0 to 16 L bar, 0 to 1. The four zones take a quarter each. */
export const zoneBarPos = (taxableMinor: number): number => Math.max(0, Math.min(1, taxableMinor / (16 * 1_00_000 * 100)));

/** Tax an NRI pays on taxable INR income (paise), new regime, cess included, no rebate. */
export function nriTax(taxableMinor: number, fy: string): { total: number; cess: number; baseTax: number } {
  const year = NEW_REGIME[fy] ? fy : (SLABS_OF[fy] ?? fy);
  if (!NEW_REGIME[year]) throw new RangeError(`No slab table for FY ${fy}`);
  const r = incomeTax(Math.max(0, taxableMinor), { fy: year, residency: 'nri' });
  return { total: r.total, cess: r.cess, baseTax: r.baseTax };
}

export const hasSlabs = (fy: string): boolean => !!NEW_REGIME[fy] || !!(SLABS_OF[fy] && NEW_REGIME[SLABS_OF[fy]!]);

// ---------- Interest accrual ----------

/** Years from the start: scaled so that at maturity the interest matches depositMaturity exactly. */
function yearsAt(d: Deposit, date: IsoDate): number {
  const maturesOn = addMonths(d.startOn, d.termMonths);
  const termDays = Math.max(1, daysBetween(d.startOn, maturesOn));
  const days = daysBetween(d.startOn, date);
  if (days <= termDays) return (days / termDays) * (d.termMonths / 12);
  return d.termMonths / 12 + (days - termDays) / 365;
}

/** Interest earned from the start up to (not including) `date`, in minor units. Quarterly compounding,
 *  as the deposit screens use. Stops at maturity unless the deposit auto-renews (then it keeps going at
 *  the same rate, a fair guess for a renewal). */
export function accruedInterest(d: Deposit, date: IsoDate): number {
  if (date <= d.startOn) return 0;
  const term = d.termMonths / 12;
  const t = d.autoRenew ? yearsAt(d, date) : Math.min(term, yearsAt(d, date));
  const q = 1 + d.ratePct / 400;
  if (d.kind === 'FD') return Math.round(d.amountMinor * (q ** (4 * t) - 1));
  let interest = 0;
  for (let k = 0; k < d.termMonths; k++) {
    const paidAt = k / 12;
    if (paidAt >= t) break;
    interest += d.amountMinor * (q ** (4 * (t - paidAt)) - 1);
  }
  return Math.round(interest);
}

/** Interest that accrues in the financial year (accrual basis, as the Indian return wants). */
export function interestInFy(d: Deposit, fy: string): number {
  const { start, end } = fyRange(fy);
  const next = `${Number(end.slice(0, 4))}-04-01`;
  return Math.max(0, accruedInterest(d, next) - accruedInterest(d, start));
}

// ---------- Classification ----------

export const depositClass = (d: Deposit): TaxClass => (d.type === 'NRE' ? 'NRE' : d.type === 'NRO' ? 'NRO' : 'Resident');
export const classToType = (c: TaxClass): DepositType => (c === 'Resident' ? 'Local' : c);

/** Guess from the account's name: NRE or FCNR is tax-free, anything else taxable (NRO). */
export function guessClass(text: string): TaxClass {
  if (/\b(nre|fcnr)\b/i.test(text)) return 'NRE';
  if (/\bnro\b/i.test(text)) return 'NRO';
  return 'NRO';
}

export function accountClass(a: Account, s: TaxSettings): TaxClass {
  return s.accounts?.[a.id] ?? guessClass(`${a.institution} ${a.last4 ?? ''}`);
}

const INTEREST_TEXT = /\binterest\b|\bint\.?\s?(pd|paid|cr|credit|credited)\b/i;

/** A savings-interest credit: INR income in an interest category, or whose text says interest. */
export function isInterestEntry(e: Entry, categories: readonly Category[]): boolean {
  if (e.kind !== 'income' || e.money.currency !== 'INR' || e.money.minor <= 0) return false;
  const cat = categories.find((c) => c.id === e.categoryId);
  if (e.categoryId && (/interest/i.test(e.categoryId) || (cat && /interest/i.test(cat.name)))) return true;
  return INTEREST_TEXT.test(`${e.merchant ?? ''} ${e.note ?? ''}`);
}

// ---------- The year's picture ----------

export type SourceId = 'nroFd' | 'savings' | 'nreFd' | 'nreSavings' | 'other';

export interface DepositLine {
  deposit: Deposit;
  cls: TaxClass;
  interest: number;
}

export interface TaxSource {
  id: SourceId;
  label: string;
  amount: number;
  taxable: boolean;
  /** TDS for the source: the user's figure, else the estimate. */
  tds: number;
  tdsEstimate: number;
  tdsTyped: boolean;
  note: string;
}

export interface TaxYear {
  fy: string;
  sources: TaxSource[];
  deposits: DepositLine[];
  savingsEntries: { entry: Entry; cls: TaxClass }[];
  taxable: number;
  exempt: number;
  zone: ZoneInfo;
  tax: number;
  cess: number;
  /** TDS added up from the sources. */
  tdsSources: number;
  /** AIS/26AS figure when typed, else the sources' total: what the refund is worked from. */
  tdsUsed: number;
  ais: { typed: boolean; diff: number; matches: boolean };
  /** Positive: refund. Negative: tax still to pay. */
  balance: number;
  /** Paise left before tax starts (0 once past 4 L). */
  toNil: number;
  due: { on: IsoDate; label: string };
}

export interface GatherInput {
  fy: string;
  deposits: readonly Deposit[];
  entries: readonly Entry[];
  accounts: readonly Account[];
  categories: readonly Category[];
  settings: TaxSettings;
}

const pct = (minor: number, p: number) => Math.round((minor * p) / 100);
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** Everything the Tax screen shows for one financial year. */
export function taxYear(input: GatherInput): TaxYear {
  const { fy, settings } = input;
  const { start, end } = fyRange(fy);
  const y = settings.years?.[fy] ?? {};

  const deposits: DepositLine[] = input.deposits
    .filter((d) => d.currency === 'INR')
    .map((d) => ({ deposit: d, cls: depositClass(d), interest: interestInFy(d, fy) }))
    .filter((l) => l.interest > 0);
  const nro = deposits.filter((l) => l.cls !== 'NRE');
  const nre = deposits.filter((l) => l.cls === 'NRE');
  const nroInterest = nro.reduce((s, l) => s + l.interest, 0);
  const nroTdsEst = nro.reduce((s, l) => s + pct(l.interest, l.cls === 'NRO' ? NRO_TDS_PCT : TDS_PCT.Local), 0);

  const byId = new Map(input.accounts.map((a) => [a.id, a]));
  const savingsEntries = input.entries
    .filter((e) => e.occurredAt.slice(0, 10) >= start && e.occurredAt.slice(0, 10) <= end && isInterestEntry(e, input.categories))
    .map((entry) => {
      const a = byId.get(entry.accountId);
      return { entry, cls: a ? accountClass(a, settings) : ('NRO' as TaxClass) };
    });
  const savTaxable = savingsEntries.filter((s) => s.cls !== 'NRE');
  const savExempt = savingsEntries.filter((s) => s.cls === 'NRE');
  const savingsInterest = savTaxable.reduce((s, x) => s + x.entry.money.minor, 0);
  const savingsTdsEst = savTaxable.reduce((s, x) => s + pct(x.entry.money.minor, x.cls === 'NRO' ? NRO_TDS_PCT : 0), 0);

  const nreInterest = nre.reduce((s, l) => s + l.interest, 0) + savExempt.reduce((s, x) => s + x.entry.money.minor, 0);
  const other = Math.max(0, y.otherMinor ?? 0);

  const src = (id: 'nroFd' | 'savings', label: string, amount: number, est: number, note: string): TaxSource => {
    const typed = y.tds?.[id];
    return { id, label, amount, taxable: true, tds: typed ?? est, tdsEstimate: est, tdsTyped: typed !== undefined, note };
  };
  const sources: TaxSource[] = [
    src('nroFd', 'NRO FD interest', nroInterest, nroTdsEst, nro.length ? `${plural(nro.length, 'deposit')} · taxable, bank cuts ${NRO_TDS_PCT}% TDS` : 'No NRO deposits this year'),
    src('savings', 'Savings interest', savingsInterest, savingsTdsEst, savTaxable.length ? `${plural(savTaxable.length, 'credit')} · NRO savings, taxable` : 'No interest credits found'),
    { id: 'nreFd', label: 'NRE FD interest', amount: nreInterest, taxable: false, tds: 0, tdsEstimate: 0, tdsTyped: false, note: 'Tax-free for NRIs · not counted' },
  ];
  if (other > 0 || (y.otherTdsMinor ?? 0) > 0)
    sources.push({ id: 'other', label: 'Other taxable income', amount: other, taxable: true, tds: y.otherTdsMinor ?? 0, tdsEstimate: 0, tdsTyped: true, note: 'Added by you' });

  const taxable = sources.filter((s) => s.taxable).reduce((s, x) => s + x.amount, 0);
  const t = nriTax(taxable, fy);
  const tdsSources = sources.reduce((s, x) => s + x.tds, 0);
  const aisTyped = y.aisTdsMinor !== undefined;
  const tdsUsed = aisTyped ? y.aisTdsMinor! : tdsSources;
  const diff = aisTyped ? y.aisTdsMinor! - tdsSources : 0;
  return {
    fy,
    sources,
    deposits,
    savingsEntries,
    taxable,
    exempt: nreInterest,
    zone: zoneOf(taxable),
    tax: t.total,
    cess: t.cess,
    tdsSources,
    tdsUsed,
    ais: { typed: aisTyped, diff, matches: aisTyped && Math.abs(diff) < 100 },
    balance: tdsUsed - t.total,
    toNil: Math.max(0, NIL_UP_TO - taxable),
    due: filingDue(fy),
  };
}

export interface TaxYearPatch {
  otherMinor?: number | undefined;
  otherTdsMinor?: number | undefined;
  tds?: Partial<Record<'nroFd' | 'savings', number | undefined>>;
  aisTdsMinor?: number | undefined;
}

/** Settings with one year's input changed. An undefined value clears it (back to the estimate). */
export function withYear(s: TaxSettings, fy: string, patch: TaxYearPatch): TaxSettings {
  const prev = s.years?.[fy] ?? {};
  const merged: Record<string, unknown> = { ...prev, ...patch };
  const tds: Record<string, number | undefined> = { ...(prev.tds ?? {}), ...(patch.tds ?? {}) };
  for (const k of Object.keys(tds)) if (tds[k] === undefined) delete tds[k];
  merged.tds = tds;
  for (const k of Object.keys(merged)) if (merged[k] === undefined) delete merged[k];
  return { ...s, years: { ...(s.years ?? {}), [fy]: merged as TaxYearInput } };
}

/** Settings with one bank account marked NRE, NRO or Resident. */
export const withAccount = (s: TaxSettings, accountId: string, cls: TaxClass): TaxSettings => ({ ...s, accounts: { ...(s.accounts ?? {}), [accountId]: cls } });
