import { addDays, addMonths, daysBetween, money, type CurrencyCode, type IsoDate, type Money } from '@tijori/core';
import type { Attachment } from './assets';
import type { Reminder } from './investments';
import type { IconName, Tone } from './theme';

export const INSURANCE_KEY = 'insurancePolicies';

export type PolicyType = 'Life' | 'Health' | 'Term' | 'Car' | 'Home' | 'Travel' | 'Other';
export const POLICY_TYPES: PolicyType[] = ['Life', 'Health', 'Term', 'Car', 'Home', 'Travel', 'Other'];

/** Icon and tint per policy type. */
export const POLICY_LOOK: Record<PolicyType, { icon: IconName; tone: Tone }> = {
  Life: { icon: 'family', tone: 'blue' },
  Term: { icon: 'family', tone: 'purple' },
  Health: { icon: 'health', tone: 'red' },
  Car: { icon: 'car', tone: 'orange' },
  Home: { icon: 'home2', tone: 'teal' },
  Travel: { icon: 'plane', tone: 'green' },
  Other: { icon: 'doc', tone: 'gray' },
};

export type PremiumFrequency = 'monthly' | 'quarterly' | 'half-yearly' | 'yearly';
export const FREQUENCIES: { key: PremiumFrequency; label: string }[] = [
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'half-yearly', label: 'Half-yearly' },
  { key: 'yearly', label: 'Yearly' },
];

export interface Policy {
  id: string;
  name: string;
  type: PolicyType;
  insurer?: string;
  policyNo?: string;
  currency: CurrencyCode;
  /** Sum assured, cover or IDV. */
  coverMinor: number;
  /** One premium, paid every `frequency`. Zero for a single-premium or paid-up policy. */
  premiumMinor: number;
  frequency: PremiumFrequency;
  startOn?: IsoDate;
  /** The next premium or renewal date the user knows. Later dues step on from it. */
  nextDueOn?: IsoDate;
  /** When cover ends. No premiums after it. */
  endOn?: IsoDate;
  nominee?: string;
  notes?: string;
  docs: Attachment[];
  /** Remind 30 days before each premium and before the policy ends. */
  remind: boolean;
}

export const REMIND_DAYS = 30;

const STEP: Record<PremiumFrequency, number> = { monthly: 1, quarterly: 3, 'half-yearly': 6, yearly: 12 };
export const monthsPerPremium = (f: PremiumFrequency): number => STEP[f];
export const premiumsPerYear = (f: PremiumFrequency): number => 12 / STEP[f];

/** What a policy costs in a year. */
export const yearlyPremium = (p: Pick<Policy, 'premiumMinor' | 'frequency'>): number => Math.max(0, p.premiumMinor) * premiumsPerYear(p.frequency);

/** Still in force today: no end date, or it ends today or later. */
export const isActive = (p: Pick<Policy, 'endOn'>, today: IsoDate): boolean => !p.endOn || p.endOn >= today;

/** The next premium date on or after today, stepping from the known due date (or the start date)
 *  by the premium frequency. Null when there is no date to go from, no premium, or the policy ends first. */
export function nextPremiumDate(p: Policy, today: IsoDate): IsoDate | null {
  if (!(p.premiumMinor > 0)) return null;
  const anchor = p.nextDueOn ?? p.startOn;
  if (!anchor) return null;
  const step = STEP[p.frequency];
  let next = anchor;
  if (anchor < today) {
    // Jump close first, then walk: always from the anchor, so a 31st stays a 31st where it can.
    let k = Math.max(0, Math.floor(daysBetween(anchor, today) / (step * 31)));
    next = addMonths(anchor, k * step);
    while (next < today) next = addMonths(anchor, ++k * step);
  }
  if (p.endOn && next > p.endOn) return null;
  return next;
}

export interface PolicyTotals {
  currency: CurrencyCode;
  coverMinor: number;
  yearlyPremiumMinor: number;
  count: number;
  /** The soonest premium among the active policies. */
  nextDue: { on: IsoDate; policyId: string; minor: number } | null;
}

/** Cover, yearly premiums and the next due premium, per currency. Ended policies are left out. */
export function totalsByCurrency(policies: readonly Policy[], today: IsoDate): PolicyTotals[] {
  const out = new Map<CurrencyCode, PolicyTotals>();
  for (const p of policies) {
    if (!isActive(p, today)) continue;
    const t = out.get(p.currency) ?? { currency: p.currency, coverMinor: 0, yearlyPremiumMinor: 0, count: 0, nextDue: null };
    t.coverMinor += Math.max(0, p.coverMinor);
    t.yearlyPremiumMinor += yearlyPremium(p);
    t.count += 1;
    const next = nextPremiumDate(p, today);
    if (next && (!t.nextDue || next < t.nextDue.on)) t.nextDue = { on: next, policyId: p.id, minor: p.premiumMinor };
    out.set(p.currency, t);
  }
  return [...out.values()];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2027-03-12" as "12 Mar 2027". */
export const shortDate = (d: IsoDate): string => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;

/** Short due line for a list row: "Due today", "Due in 12 days", "Due 12 Mar 2027", "Ended 1 Jan 2026", "Paid up". */
export function dueText(p: Policy, today: IsoDate): string {
  if (!isActive(p, today)) return `Ended ${shortDate(p.endOn!)}`;
  const next = nextPremiumDate(p, today);
  if (!next) return p.premiumMinor > 0 ? 'Add the next due date' : 'Paid up';
  const n = daysBetween(today, next);
  if (n === 0) return 'Due today';
  if (n <= 30) return `Due in ${n} day${n === 1 ? '' : 's'}`;
  return `Due ${shortDate(next)}`;
}

/** What the amount covered is called for each kind of policy. */
export function coverLabel(t: PolicyType): string {
  if (t === 'Life' || t === 'Term') return 'Sum assured';
  if (t === 'Car') return 'IDV';
  return 'Cover';
}

const amountText = (minor: number, c: CurrencyCode) => `${c} ${(money(minor, c).minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

/** Reminders to put on the phone for policies with reminders on: 30 days before each next premium
 *  and on the day, and 30 days before the policy ends. Only those after `now` (local
 *  YYYY-MM-DDTHH:mm, or a plain date for the start of that day). Same shape as remindersFor. */
export function insuranceReminders(policies: readonly Policy[], now: string): Reminder[] {
  const today = now.slice(0, 10);
  const cutoff = now.length === 10 ? `${now}T00:00` : now;
  const out: Reminder[] = [];
  for (const p of policies) {
    if (!p.remind || !isActive(p, today)) continue;
    const next = nextPremiumDate(p, today);
    if (next) {
      const what = `${p.name}: ${amountText(p.premiumMinor, p.currency)} premium`;
      out.push({ id: `ins-${p.id}-early`, at: `${addDays(next, -REMIND_DAYS)}T09:00`, title: `Premium due in ${REMIND_DAYS} days`, text: `${what} is due on ${shortDate(next)}.` });
      out.push({ id: `ins-${p.id}-day`, at: `${next}T09:00`, title: 'Premium due today', text: `${what} is due today.${p.insurer ? ` Pay ${p.insurer} to stay covered.` : ''}` });
    }
    if (p.endOn) out.push({ id: `ins-${p.id}-end`, at: `${addDays(p.endOn, -REMIND_DAYS)}T09:00`, title: `Policy ends in ${REMIND_DAYS} days`, text: `${p.name} ends on ${shortDate(p.endOn)}. Renew it or plan new cover.` });
  }
  return out.filter((r) => r.at > cutoff).sort((a, b) => a.at.localeCompare(b.at));
}

export interface UpcomingPremium {
  id: string;
  on: IsoDate;
  title: string;
  meta: string;
  kind: 'insurance';
  amount: Money;
}

/** Premiums due within `days` (30 by default), soonest first, for an Upcoming list. */
export function upcomingPremiums(policies: readonly Policy[], today: IsoDate, days = 30): UpcomingPremium[] {
  const out: UpcomingPremium[] = [];
  for (const p of policies) {
    if (!isActive(p, today)) continue;
    const next = nextPremiumDate(p, today);
    if (!next) continue;
    const n = daysBetween(today, next);
    if (n > days) continue;
    out.push({ id: p.id, on: next, kind: 'insurance', title: `Premium · ${p.name}`, meta: n === 0 ? 'Today' : `In ${n} day${n === 1 ? '' : 's'} · ${next}`, amount: money(p.premiumMinor, p.currency) });
  }
  return out.sort((a, b) => a.on.localeCompare(b.on));
}

// ---- Reading a policy document ----

export interface PolicyGuess {
  insurer?: string;
  policyNo?: string;
  type?: PolicyType;
  currency?: CurrencyCode;
  coverMinor?: number;
  premiumMinor?: number;
  frequency?: PremiumFrequency;
  startOn?: IsoDate;
  nextDueOn?: IsoDate;
  endOn?: IsoDate;
  nominee?: string;
}

const INSURERS = [
  'LIC',
  'Life Insurance Corporation',
  'HDFC Life',
  'HDFC ERGO',
  'ICICI Prudential',
  'ICICI Lombard',
  'SBI Life',
  'SBI General',
  'Max Life',
  'Axis Max Life',
  'Tata AIA',
  'Tata AIG',
  'Bajaj Allianz',
  'Bajaj Finserv',
  'Kotak Life',
  'Aditya Birla',
  'PNB MetLife',
  'MetLife',
  'Star Health',
  'Niva Bupa',
  'Care Health',
  'ManipalCigna',
  'New India Assurance',
  'United India',
  'National Insurance',
  'Oriental Insurance',
  'Go Digit',
  'Digit',
  'Acko',
  'Reliance General',
  'IFFCO Tokio',
  'Cholamandalam',
  'Royal Sundaram',
  'AXA',
  'Daman',
  'Sukoon',
  'Oman Insurance',
  'Orient Insurance',
  'GIG',
  'Zurich',
  'Allianz',
  'Cigna',
  'Bupa',
  'Aetna',
  'Takaful',
  'Watania',
  'Salama',
  'Abu Dhabi National Insurance',
  'ADNIC',
];

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
const pad = (n: number) => String(n).padStart(2, '0');
const valid = (y: number, m: number, d: number): IsoDate | null => (y >= 1950 && y <= 2150 && m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate() ? `${y}-${pad(m)}-${pad(d)}` : null);

const DATE_RE = /(\d{4})-(\d{1,2})-(\d{1,2})|(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})|(\d{1,2})[\s-]*([A-Za-z]{3,9})[,\s-]*(\d{4})|([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})/g;

/** Every date in a line, in order. Numeric dates are read day first (India and the UAE). */
export function datesIn(line: string): IsoDate[] {
  const out: IsoDate[] = [];
  for (const m of line.matchAll(DATE_RE)) {
    let d: IsoDate | null = null;
    if (m[1]) d = valid(+m[1], +m[2]!, +m[3]!);
    else if (m[4]) d = valid(+m[6]!, +m[5]!, +m[4]);
    else if (m[7]) {
      const mo = MON[m[8]!.slice(0, m[8]!.toLowerCase().startsWith('sept') ? 4 : 3).toLowerCase()];
      d = mo ? valid(+m[9]!, mo, +m[7]) : null;
    } else if (m[10]) {
      const mo = MON[m[10].slice(0, 3).toLowerCase()];
      d = mo ? valid(+m[12]!, mo, +m[11]!) : null;
    }
    if (d) out.push(d);
  }
  return out;
}

const CUR = String.raw`(?:Rs\.?|INR|₹|AED|Dhs?\.?|USD|US\$|\$)?`;
const AMT = String.raw`(\d[\d,]*(?:\.\d{1,2})?)`;
const toMinor = (s: string): number | undefined => {
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : undefined;
};

function currencyOf(text: string): CurrencyCode | undefined {
  const inr = (text.match(/₹|\bRs\.?\s?\d|\bINR\b|\bRupees?\b/gi) ?? []).length;
  const aed = (text.match(/\bAED\b|\bDhs?\.?\s?\d|\bDirhams?\b/gi) ?? []).length;
  const usd = (text.match(/\bUSD\b|US\$|\$\s?\d/g) ?? []).length;
  const best = Math.max(inr, aed, usd);
  if (!best) return undefined;
  return best === inr ? 'INR' : best === aed ? 'AED' : 'USD';
}

function typeOf(text: string): PolicyType | undefined {
  const t = text.toLowerCase();
  if (/\bterm\s+(?:life\s+)?(?:plan|insurance|assurance)|\biprotect|\bclick\s*2\s*protect/.test(t)) return 'Term';
  if (/\bmotor\b|\bvehicle\b|\bcar\b|\bregistration\s+no|\bidv\b/.test(t)) return 'Car';
  if (/\btravel\b|\btrip\b|\boverseas\b/.test(t)) return 'Travel';
  if (/\bhealth\b|\bmediclaim\b|\bmedical\b|\bhospitali[sz]ation\b/.test(t)) return 'Health';
  if (/\bhome\b|\bhousehold\b|\bdwelling\b|\bproperty\b|\bfire\b/.test(t)) return 'Home';
  if (/\blife\b|\bendowment\b|\bulip\b|\bsum assured\b/.test(t)) return 'Life';
  return undefined;
}

function frequencyOf(text: string): PremiumFrequency | undefined {
  const m =
    /(?:mode|frequency|payable|paid)[^\n]{0,40}?\b(monthly|quarterly|half[\s-]?yearly|semi[\s-]?annual(?:ly)?|yearly|annual(?:ly)?)\b/i.exec(text) ?? /\b(monthly|quarterly|half[\s-]?yearly|semi[\s-]?annual(?:ly)?)\s+premium/i.exec(text);
  if (!m) return undefined;
  const w = m[1]!.toLowerCase();
  if (w.startsWith('month')) return 'monthly';
  if (w.startsWith('quarter')) return 'quarterly';
  if (w.startsWith('half') || w.startsWith('semi')) return 'half-yearly';
  return 'yearly';
}

/** Best guesses from the text of a policy document or schedule. Every field is optional: the
 *  form shows what was found and the user fixes the rest. */
export function parsePolicyText(text: string): PolicyGuess {
  const g: PolicyGuess = {};
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const all = lines.join('\n');

  const lower = all.toLowerCase();
  const known = INSURERS.map((name) => ({ name, at: lower.search(new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`)) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at || b.name.length - a.name.length)[0];
  if (known) g.insurer = known.name === 'Life Insurance Corporation' ? 'LIC' : known.name;
  else {
    const co = lines.find((l) => /(insurance|assurance)\b.*\b(co(mpany)?|ltd|limited|plc|pjsc)\b/i.test(l) && l.length <= 80);
    if (co)
      g.insurer = co
        .replace(/\b(limited|ltd\.?|pjsc|plc)\b.*$/i, '')
        .replace(/[,.\s]+$/, '')
        .trim();
  }

  const no = /policy\s*(?:no\.?|number|num|#|id)\s*[:\-.]?\s*([A-Z0-9][A-Z0-9/\-]{4,})/i.exec(all);
  if (no) g.policyNo = no[1]!.replace(/[-/]+$/, '');

  const cover = new RegExp(String.raw`(?:sum\s*(?:assured|insured)|cover(?:age)?\s*(?:amount|limit)?|insured\s*declared\s*value|\bIDV\b)[^\d\n]{0,25}?${CUR}\s*${AMT}`, 'i').exec(all);
  const coverMinor = cover ? toMinor(cover[1]!) : undefined;
  if (coverMinor) g.coverMinor = coverMinor;

  const premium =
    new RegExp(String.raw`(?:total|net|gross|final|installment|instalment)\s*premium(?:\s*(?:amount|payable|paid))?(?:\s*\([^)\n]*\))?\s*[:\-]?\s*${CUR}\s*${AMT}`, 'i').exec(all) ??
    new RegExp(String.raw`premium(?:\s*(?:amount|payable|paid))?(?:\s*\([^)\n]*\))?\s*[:\-]?\s*${CUR}\s*${AMT}`, 'i').exec(all);
  const premiumMinor = premium ? toMinor(premium[1]!) : undefined;
  if (premiumMinor) g.premiumMinor = premiumMinor;

  for (const l of lines) {
    const ds = datesIn(l);
    const first = ds[0];
    const last = ds[ds.length - 1];
    if (!first || !last) continue;
    const t = l.toLowerCase();
    if (/period|valid|from\b.*\bto\b|cover(?:age)?\s*period/.test(t) && ds.length >= 2) {
      g.startOn ??= first;
      g.endOn ??= ds[1] ?? last;
    } else if (/next\s*(?:premium\s*)?due|renewal|due\s*date|premium\s*due/.test(t)) g.nextDueOn ??= first;
    else if (/expir|end\s*date|maturity|valid\s*(?:till|upto|up to|until)|\bto\b|\btill\b/.test(t)) g.endOn ??= last;
    else if (/start|commencement|inception|risk\s*start|issue|effective|\bfrom\b/.test(t)) g.startOn ??= first;
  }

  const nominee = /nominee(?:\s*name)?\s*[:\-]\s*([A-Za-z][A-Za-z .']{1,40}?)(?=\s{2,}|\s*\(|\s*,|\s*\n|\s+relation|$)/im.exec(all);
  if (nominee) g.nominee = nominee[1]!.trim();

  const type = typeOf(all);
  if (type) g.type = type;
  const cur = currencyOf(all);
  if (cur) g.currency = cur;
  const freq = frequencyOf(all);
  if (freq) g.frequency = freq;
  return g;
}

/** How many fields a guess filled, to tell the user. */
export const guessCount = (g: PolicyGuess): number => Object.values(g).filter((v) => v !== undefined).length;
