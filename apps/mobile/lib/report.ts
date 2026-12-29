import { addDays, addMonths, formatMoney, isEarning, isSpending, money, type Account, type Category, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { cardDueDate, cardName, outstandingOf, type CardSettings } from './cards';
import { activeDeposits, depositEnd, depositHeld, sipValue, stockValue, MARKET_CURRENCY, type Deposit, type Sip, type Stock } from './investments';
import { blockedOn, endsOn, monthlyOn, nextEmi, outstandingMinor, type Loan } from './loans';
import type { Breakdown, OtherAsset, Property } from './assets';
import type { Budget } from './persisted';
import { fyOf, fyRange } from './tax';
import { cleanMerchant } from './present';

export const BANK_DETAILS_KEY = 'bankDetails';
export const REPORTS_KEY = 'reports';

/** What someone needs to send money to an account. Typed by the user, kept on the phone. */
export interface BankDetail {
  holder?: string;
  number?: string;
  ifsc?: string;
  iban?: string;
  swift?: string;
  branch?: string;
}
export type BankDetails = Record<string, BankDetail>;

export type SectionKey = 'summary' | 'networth' | 'spending' | 'income' | 'monthly' | 'budgets' | 'accounts' | 'cards' | 'investments' | 'loans' | 'transactions';
export const SECTIONS: { key: SectionKey; label: string }[] = [
  { key: 'summary', label: 'Summary' },
  { key: 'networth', label: 'Net worth' },
  { key: 'spending', label: 'Spending by category' },
  { key: 'income', label: 'Income by category' },
  { key: 'monthly', label: 'Month by month' },
  { key: 'budgets', label: 'Budgets' },
  { key: 'accounts', label: 'Bank accounts and details' },
  { key: 'cards', label: 'Credit cards' },
  { key: 'investments', label: 'Investments' },
  { key: 'loans', label: 'Card loans' },
  { key: 'transactions', label: 'All transactions' },
];

export type Preset = 'me' | 'ca' | 'claude';
export type SortKey = 'amount' | 'name' | 'date';
export type RangeKey = 'month' | 'last' | '3m' | '6m' | 'year' | 'fy' | 'all' | 'custom';

export interface ReportFilters {
  preset: Preset;
  range: RangeKey;
  from: IsoDate;
  to: IsoDate;
  /** Empty means all. */
  accountIds: string[];
  currencies: CurrencyCode[];
  categoryIds: string[];
  sections: SectionKey[];
  sort: SortKey;
  /** Mask account numbers and IBANs down to the last 4. */
  hideNumbers: boolean;
}

const ALL: SectionKey[] = SECTIONS.map((s) => s.key);
export const PRESET_SECTIONS: Record<Preset, SectionKey[]> = {
  me: ALL.filter((k) => k !== 'transactions'),
  ca: ['summary', 'income', 'spending', 'monthly', 'accounts', 'investments', 'loans', 'transactions'],
  claude: ALL.filter((k) => k !== 'transactions'),
};
export const PRESET_LABEL: Record<Preset, string> = { me: 'For me', ca: 'For my CA', claude: 'For Claude' };

/** First and last day of a range. `first` is the oldest entry date, used by "All time". */
export function rangeFor(key: RangeKey, today: IsoDate, first: IsoDate): { from: IsoDate; to: IsoDate } {
  const ym = today.slice(0, 7);
  switch (key) {
    case 'month':
      return { from: `${ym}-01`, to: today };
    case 'last': {
      const start = addMonths(`${ym}-01`, -1);
      return { from: start, to: addDays(`${ym}-01`, -1) };
    }
    case '3m':
      return { from: addMonths(`${ym}-01`, -2), to: today };
    case '6m':
      return { from: addMonths(`${ym}-01`, -5), to: today };
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today };
    case 'fy': {
      const r = fyRange(fyOf(today));
      return { from: r.start, to: r.end < today ? r.end : today };
    }
    default:
      return { from: first, to: today };
  }
}

export function presetFilters(preset: Preset, today: IsoDate, first: IsoDate): ReportFilters {
  const range: RangeKey = preset === 'ca' ? 'fy' : preset === 'claude' ? '6m' : 'year';
  return { preset, range, ...rangeFor(range, today, first), accountIds: [], currencies: [], categoryIds: [], sections: PRESET_SECTIONS[preset], sort: 'amount', hideNumbers: preset !== 'me' };
}

export const rangeLabel = (f: Pick<ReportFilters, 'from' | 'to'>): string => `${f.from} to ${f.to}`;

/** Digits shown as ••1234 when hidden. */
export const maskNumber = (s: string): string => (s.length <= 4 ? s : `••${s.slice(-4)}`);

export interface AccountView {
  id: string;
  label: string;
  kind: Account['kind'];
  currency: CurrencyCode;
  balanceMinor: number;
  detail: BankDetail;
  /** The lines to send to someone who asks for transfer details. */
  copyText: string;
}

/** The text a person pastes to someone who asks "send me your account details". */
export function transferText(a: Pick<Account, 'institution' | 'currency' | 'last4' | 'kind'>, d: BankDetail, hide: boolean): string {
  const lines: string[] = [];
  if (d.holder) lines.push(`Account holder: ${d.holder}`);
  lines.push(`Bank: ${a.institution}`);
  if (d.branch) lines.push(`Branch: ${d.branch}`);
  const num = d.number ?? (a.last4 ? `••${a.last4}` : '');
  if (num) lines.push(`Account number: ${hide ? maskNumber(num) : num}`);
  if (d.iban) lines.push(`IBAN: ${hide ? maskNumber(d.iban) : d.iban}`);
  if (d.ifsc) lines.push(`IFSC: ${d.ifsc}`);
  if (d.swift) lines.push(`SWIFT: ${d.swift}`);
  lines.push(`Currency: ${a.currency}`);
  return lines.join('\n');
}

export const hasDetail = (d: BankDetail | undefined): boolean => !!d && Object.values(d).some((v) => !!v);

export type Tone = 'green' | 'red' | 'blue' | 'orange' | 'gray';

export type Block =
  | { type: 'kpis'; id: SectionKey; title: string; currency?: CurrencyCode; items: { label: string; value: string; tone?: Tone; sub?: string }[] }
  | { type: 'donut'; id: SectionKey; title: string; currency: CurrencyCode; total: string; items: { label: string; minor: number; display: string; pct: number }[] }
  | { type: 'trend'; id: SectionKey; title: string; currency: CurrencyCode; points: { label: string; inMinor: number; outMinor: number }[] }
  | { type: 'table'; id: SectionKey; title: string; columns: string[]; rows: string[][]; note?: string; right?: number[] }
  | { type: 'accounts'; id: SectionKey; title: string; items: AccountView[] }
  | { type: 'stack'; id: SectionKey; title: string; currency: CurrencyCode; items: { label: string; minor: number; display: string; tone: Tone }[]; totalLabel: string; total: string };

export interface ReportData {
  title: string;
  /** The big line on the cover. Left out, the cover shows the dates. */
  heading?: string;
  /** Who it is from or for, on the cover. Left out, the cover says "Prepared for" the name. */
  byline?: string;
  name: string;
  generatedAt: string;
  filters: ReportFilters;
  filterNotes: string[];
  blocks: Block[];
}

export interface ReportInput {
  name: string;
  now: string;
  today: IsoDate;
  filters: ReportFilters;
  accounts: readonly Account[];
  balances: Record<string, number>;
  entries: readonly Entry[];
  categories: readonly Category[];
  budgets: readonly Budget[];
  cardSettings: CardSettings;
  bankDetails: BankDetails;
  deposits: readonly Deposit[];
  sips: readonly Sip[];
  stocks: readonly Stock[];
  properties: readonly Property[];
  assets: readonly OtherAsset[];
  loans: readonly Loan[];
  netWorth: readonly Breakdown[];
}

const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthShort = (ym: string): string => `${MONTHS[Number(ym.slice(5, 7)) - 1]} ${ym.slice(2, 4)}`;
const dmy = (d: string) => `${d.slice(8, 10)} ${MONTHS[Number(d.slice(5, 7)) - 1]} ${d.slice(0, 4)}`;
const pctOf = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);

function sortRows<T>(rows: T[], by: SortKey, name: (r: T) => string, amount: (r: T) => number): T[] {
  const list = [...rows];
  if (by === 'name') return list.sort((a, b) => name(a).localeCompare(name(b)));
  return list.sort((a, b) => amount(b) - amount(a));
}

/** Months from `from` to `to`, as YYYY-MM. */
function monthsBetween(from: IsoDate, to: IsoDate): string[] {
  const out: string[] = [];
  let ym = from.slice(0, 7);
  const end = to.slice(0, 7);
  while (ym <= end && out.length < 60) {
    out.push(ym);
    ym = addMonths(`${ym}-01`, 1).slice(0, 7);
  }
  return out;
}

export function filterEntries(entries: readonly Entry[], f: ReportFilters): Entry[] {
  return entries.filter((e) => {
    const d = e.occurredAt.slice(0, 10);
    if (d < f.from || d > f.to) return false;
    if (f.accountIds.length && !f.accountIds.includes(e.accountId)) return false;
    if (f.currencies.length && !f.currencies.includes(e.money.currency)) return false;
    if (f.categoryIds.length && !(e.categoryId && f.categoryIds.includes(e.categoryId))) return false;
    return true;
  });
}

/** Everything the report shows, as plain data. The HTML, text and CSV files are all drawn from this. */
export function buildReport(i: ReportInput): ReportData {
  const f = i.filters;
  const want = (k: SectionKey) => f.sections.includes(k);
  const catName = (id?: string) => i.categories.find((c) => c.id === id)?.name ?? 'Other';
  const inCur = (c: CurrencyCode) => !f.currencies.length || f.currencies.includes(c);
  const accounts = i.accounts.filter((a) => (!f.accountIds.length || f.accountIds.includes(a.id)) && inCur(a.currency));
  const entries = filterEntries(i.entries, f);
  const currencies = [...new Set([...accounts.map((a) => a.currency), ...entries.map((e) => e.money.currency)])].sort() as CurrencyCode[];
  const blocks: Block[] = [];

  // Summary, spending and income per currency. Currencies never mix.
  for (const cur of currencies) {
    const mine = entries.filter((e) => e.money.currency === cur);
    let earned = 0;
    let spent = 0;
    let refunds = 0;
    const spendCat = new Map<string, number>();
    const earnCat = new Map<string, number>();
    const byMonth = new Map<string, { i: number; o: number }>();
    for (const e of mine) {
      const ym = e.occurredAt.slice(0, 7);
      const slot = byMonth.get(ym) ?? { i: 0, o: 0 };
      if (isEarning(e)) {
        earned += e.money.minor;
        slot.i += e.money.minor;
        earnCat.set(e.categoryId ?? '', (earnCat.get(e.categoryId ?? '') ?? 0) + e.money.minor);
      } else if (isSpending(e)) {
        const m = -e.money.minor;
        spent += m;
        slot.o += m;
        spendCat.set(e.categoryId ?? '', (spendCat.get(e.categoryId ?? '') ?? 0) + m);
      } else if (e.kind === 'refund' && e.money.minor > 0) refunds += e.money.minor;
      byMonth.set(ym, slot);
    }
    const net = Math.max(0, spent - refunds);
    const saved = earned - net;
    const days = Math.max(1, Math.round((Date.parse(f.to) - Date.parse(f.from)) / 86400000) + 1);

    if (want('summary')) {
      blocks.push({
        type: 'kpis',
        id: 'summary',
        title: `Summary (${cur})`,
        currency: cur,
        items: [
          { label: 'Earned', value: fmt(earned, cur), tone: 'green' },
          { label: 'Spent', value: fmt(net, cur), tone: 'red', ...(refunds ? { sub: `after ${fmt(refunds, cur)} refunds` } : {}) },
          { label: 'Saved', value: fmt(saved, cur), tone: saved >= 0 ? 'blue' : 'red', ...(earned > 0 ? { sub: `${Math.round((saved / earned) * 100)}% of earnings` } : {}) },
          { label: 'Daily spend', value: fmt(Math.round(net / days), cur), tone: 'orange', sub: `${days} days` },
        ],
      });
    }
    const donut = (m: Map<string, number>, total: number, id: SectionKey, title: string) => {
      if (!m.size) return;
      const sorted = sortRows(
        [...m.entries()].map(([k, v]) => ({ label: catName(k || undefined), minor: v })),
        f.sort,
        (r) => r.label,
        (r) => r.minor,
      );
      blocks.push({ type: 'donut', id, title: `${title} (${cur})`, currency: cur, total: fmt(total, cur), items: sorted.map((r) => ({ ...r, display: fmt(r.minor, cur), pct: pctOf(r.minor, total) })) });
    };
    if (want('spending')) donut(spendCat, spent, 'spending', 'Spending by category');
    if (want('spending')) {
      // Where the money went by name: the ten places that took the most.
      const shops = new Map<string, { minor: number; n: number }>();
      for (const e of mine) {
        const name = cleanMerchant(e.merchant)?.trim();
        if (!name || !isSpending(e)) continue;
        const key = name.toUpperCase();
        const slot = shops.get(key) ?? { minor: 0, n: 0 };
        shops.set(key, { minor: slot.minor - e.money.minor, n: slot.n + 1 });
      }
      const top = [...shops.entries()].sort((a, b) => b[1].minor - a[1].minor).slice(0, 10);
      if (top.length > 1)
        blocks.push({
          type: 'table',
          id: 'spending',
          title: `Top places you paid (${cur})`,
          columns: ['Place', 'Payments', 'Total', 'Share'],
          rows: top.map(([name, v]) => [name, String(v.n), fmt(v.minor, cur), `${pctOf(v.minor, spent)}%`]),
          right: [1, 2, 3],
        });
    }
    if (want('income')) donut(earnCat, earned, 'income', 'Income by category');
    if (want('monthly') && mine.length) {
      blocks.push({
        type: 'trend',
        id: 'monthly',
        title: `Month by month (${cur})`,
        currency: cur,
        points: monthsBetween(f.from, f.to).map((ym) => ({ label: monthShort(ym), inMinor: byMonth.get(ym)?.i ?? 0, outMinor: byMonth.get(ym)?.o ?? 0 })),
      });
    }
    if (want('budgets')) {
      const rows = i.budgets
        .filter((b) => b.currency === cur && (!f.categoryIds.length || f.categoryIds.includes(b.categoryId)))
        .map((b) => {
          const used = spendCat.get(b.categoryId) ?? 0;
          return [catName(b.categoryId), fmt(b.limitMinor, cur), fmt(used, cur), `${pctOf(used, b.limitMinor)}%`];
        });
      if (rows.length) blocks.push({ type: 'table', id: 'budgets', title: `Budgets (${cur})`, columns: ['Category', 'Limit', 'Spent', 'Used'], rows, right: [1, 2, 3], note: 'Spent is for the report dates. A budget is monthly.' });
    }
  }

  if (want('networth')) {
    for (const b of i.netWorth.filter((x) => inCur(x.currency))) {
      const items = [
        ...b.assets.map((p) => ({ label: p.label, minor: p.minor, display: fmt(p.minor, b.currency), tone: 'green' as Tone })),
        ...b.liabilities.map((p) => ({ label: p.label, minor: -p.minor, display: `-${fmt(p.minor, b.currency)}`, tone: 'red' as Tone })),
      ];
      if (items.length) blocks.push({ type: 'stack', id: 'networth', title: `Net worth (${b.currency})`, currency: b.currency, items, totalLabel: 'Net worth', total: fmt(b.total, b.currency) });
    }
  }

  if (want('accounts') || want('cards')) {
    const view = (a: Account): AccountView => {
      const d = i.bankDetails[a.id] ?? {};
      return { id: a.id, label: cardName(a), kind: a.kind, currency: a.currency, balanceMinor: i.balances[a.id] ?? 0, detail: d, copyText: transferText(a, d, f.hideNumbers) };
    };
    if (want('accounts')) {
      const banks = accounts.filter((a) => a.kind !== 'card').map(view);
      if (banks.length)
        blocks.push({
          type: 'accounts',
          id: 'accounts',
          title: 'Bank accounts',
          items: banks.map((v) => (f.hideNumbers ? { ...v, detail: { ...v.detail, ...(v.detail.number ? { number: maskNumber(v.detail.number) } : {}), ...(v.detail.iban ? { iban: maskNumber(v.detail.iban) } : {}) } } : v)),
        });
    }
    if (want('cards')) {
      const rows = accounts
        .filter((a) => a.kind === 'card')
        .map((a) => {
          const s = i.cardSettings[a.id] ?? {};
          const owed = outstandingOf(i.balances[a.id] ?? 0);
          const blocked = blockedOn(i.loans, a.id, i.today);
          const due = cardDueDate(s, i.today);
          return [
            cardName(a),
            a.currency,
            fmt(owed, a.currency),
            s.limitMinor ? fmt(s.limitMinor, a.currency) : '',
            blocked ? fmt(blocked, a.currency) : '',
            s.limitMinor ? fmt(Math.max(0, s.limitMinor - owed - blocked), a.currency) : '',
            due ? dmy(due) : '',
            s.minDueMinor ? fmt(s.minDueMinor, a.currency) : '',
          ];
        });
      if (rows.length) blocks.push({ type: 'table', id: 'cards', title: 'Credit cards', columns: ['Card', 'Cur', 'Owed', 'Limit', 'Loans', 'Available', 'Next due', 'Min due'], rows, right: [2, 3, 4, 5, 7] });
    }
  }

  if (want('investments')) {
    const dep = activeDeposits(i.deposits, i.today).filter((d) => inCur(d.currency));
    if (dep.length) {
      const rows = sortRows(
        dep,
        f.sort,
        (d) => d.bank,
        (d) => d.amountMinor,
      ).map((d) => [d.bank, `${d.kind} ${d.type}`, fmt(d.amountMinor, d.currency), `${d.ratePct}%`, dmy(d.startOn), dmy(depositEnd(d)), fmt(depositHeld(d, i.today), d.currency)]);
      blocks.push({ type: 'table', id: 'investments', title: 'Fixed and recurring deposits', columns: ['Bank', 'Type', 'Amount', 'Rate', 'Start', 'Matures', 'Value now'], rows, right: [2, 3, 6] });
    }
    const sip = i.sips.filter((s) => inCur(s.currency));
    if (sip.length) {
      const rows = sortRows(
        sip,
        f.sort,
        (s) => s.name,
        (s) => sipValue(s).value,
      ).map((s) => {
        const v = sipValue(s);
        return [s.name, s.monthlyMinor ? fmt(s.monthlyMinor, s.currency) : '', fmt(s.investedMinor, s.currency), fmt(v.value, s.currency), `${v.gain >= 0 ? '+' : ''}${fmt(v.gain, s.currency)} (${v.gainPct.toFixed(1)}%)`];
      });
      blocks.push({ type: 'table', id: 'investments', title: 'Mutual funds and SIPs', columns: ['Fund', 'Monthly SIP', 'Invested', 'Value', 'Gain'], rows, right: [1, 2, 3, 4] });
    }
    const stk = i.stocks.filter((s) => inCur(MARKET_CURRENCY[s.market]));
    if (stk.length) {
      const rows = sortRows(
        stk,
        f.sort,
        (s) => s.symbol,
        (s) => stockValue(s).value.minor,
      ).map((s) => {
        const v = stockValue(s);
        const c = MARKET_CURRENCY[s.market];
        return [s.name ? `${s.symbol} ${s.name}` : s.symbol, String(s.units), fmt(s.investedMinor, c), fmt(v.value.minor, c), `${v.gain.minor >= 0 ? '+' : ''}${fmt(v.gain.minor, c)} (${v.gainPct.toFixed(1)}%)`];
      });
      blocks.push({ type: 'table', id: 'investments', title: 'Stocks', columns: ['Stock', 'Units', 'Invested', 'Value', 'Gain'], rows, right: [1, 2, 3, 4] });
    }
    const prop = i.properties.filter((p) => inCur(p.currency));
    if (prop.length) {
      const rows = sortRows(
        prop,
        f.sort,
        (p) => p.name,
        (p) => p.valueMinor,
      ).map((p) => [p.name, p.kind, p.location ?? '', fmt(p.valueMinor, p.currency), p.loanMinor ? fmt(p.loanMinor, p.currency) : '']);
      blocks.push({ type: 'table', id: 'investments', title: 'Property', columns: ['Property', 'Type', 'Place', 'Value', 'Loan left'], rows, right: [3, 4] });
    }
    const oth = i.assets.filter((a) => inCur(a.currency));
    if (oth.length) {
      const rows = sortRows(
        oth,
        f.sort,
        (a) => a.name,
        (a) => a.valueMinor,
      ).map((a) => [a.name, a.kind, a.grams ? `${a.grams} g ${a.purity ?? ''}`.trim() : '', a.investedMinor ? fmt(a.investedMinor, a.currency) : '', fmt(a.valueMinor, a.currency)]);
      blocks.push({ type: 'table', id: 'investments', title: 'Gold, silver and other assets', columns: ['Asset', 'Type', 'Weight', 'Invested', 'Value'], rows, right: [3, 4] });
    }
  }

  if (want('loans')) {
    const ls = i.loans.filter((l) => inCur(l.currency));
    if (ls.length) {
      const rows = ls.map((l) => {
        const card = i.accounts.find((a) => a.id === l.cardId);
        return [
          l.name,
          card ? cardName(card) : '',
          fmt(l.emiMinor, l.currency),
          String(l.left),
          fmt(outstandingMinor(l, i.today), l.currency),
          nextEmi(l, i.today) ? dmy(nextEmi(l, i.today)!) : 'Paid off',
          endsOn(l, i.today) ? dmy(endsOn(l, i.today)!) : '',
        ];
      });
      blocks.push({ type: 'table', id: 'loans', title: 'Card loans and EMIs', columns: ['Loan', 'Card', 'EMI', 'Left', 'Outstanding', 'Next', 'Ends'], rows, right: [2, 3, 4] });
      void monthlyOn;
    }
  }

  if (want('transactions') && entries.length) {
    const rows = [...entries]
      .filter((e) => e.kind !== 'opening')
      .sort((a, b) => (f.sort === 'amount' ? Math.abs(b.money.minor) - Math.abs(a.money.minor) : f.sort === 'name' ? (a.merchant ?? '').localeCompare(b.merchant ?? '') : b.occurredAt.localeCompare(a.occurredAt)))
      .map((e) => [
        e.occurredAt.slice(0, 10),
        cardName(i.accounts.find((a) => a.id === e.accountId) ?? { institution: '?', id: '', profileId: '', currency: e.money.currency, kind: 'bank', smsSenders: [] }),
        e.kind,
        e.merchant ?? '',
        catName(e.categoryId),
        (e.money.minor / 100).toFixed(2),
        e.money.currency,
        e.note ?? '',
      ]);
    blocks.push({ type: 'table', id: 'transactions', title: 'All transactions', columns: ['Date', 'Account', 'Kind', 'Merchant', 'Category', 'Amount', 'Cur', 'Note'], rows, right: [5], note: `${rows.length} entries` });
  }

  const notes = [
    `Dates: ${dmy(f.from)} to ${dmy(f.to)}`,
    f.accountIds.length ? `Accounts: ${accounts.map(cardName).join(', ')}` : 'All accounts',
    f.currencies.length ? `Currencies: ${f.currencies.join(', ')}` : 'All currencies',
    f.categoryIds.length ? `Categories: ${f.categoryIds.map((c) => catName(c)).join(', ')}` : 'All categories',
    f.hideNumbers ? 'Account numbers hidden' : 'Account numbers shown',
  ];
  return { title: 'Tijori report', name: i.name, generatedAt: i.now, filters: f, filterNotes: notes, blocks };
}

/* ---------- Text (for pasting into Claude) ---------- */

const cell = (s: string) => s.replace(/\|/g, '/').replace(/\n/g, ' ');

export function reportText(d: ReportData): string {
  const out: string[] = [`# ${d.title}${d.name ? ` for ${d.name}` : ''}`, `Made ${d.generatedAt.slice(0, 16).replace('T', ' ')}`, ...d.filterNotes.map((n) => `- ${n}`), ''];
  for (const b of d.blocks) {
    out.push(`## ${b.title}`);
    if (b.type === 'kpis') out.push(...b.items.map((k) => `- ${k.label}: ${k.value}${k.sub ? ` (${k.sub})` : ''}`));
    else if (b.type === 'donut') out.push(`Total ${b.total}`, ...b.items.map((r) => `- ${r.label}: ${r.display} (${r.pct}%)`));
    else if (b.type === 'trend') out.push('| Month | In | Out |', '| --- | --- | --- |', ...b.points.map((p) => `| ${p.label} | ${fmt(p.inMinor, b.currency)} | ${fmt(p.outMinor, b.currency)} |`));
    else if (b.type === 'stack') out.push(...b.items.map((r) => `- ${r.label}: ${r.display}`), `- ${b.totalLabel}: ${b.total}`);
    else if (b.type === 'accounts') {
      for (const a of b.items) out.push(`### ${a.label} (${a.currency}, balance ${fmt(a.balanceMinor, a.currency)})`, a.copyText, '');
    } else {
      if (b.note) out.push(b.note);
      const rows = b.rows.slice(0, 300);
      out.push(`| ${b.columns.join(' | ')} |`, `| ${b.columns.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`));
      if (b.rows.length > rows.length) out.push(`(${b.rows.length - rows.length} more rows in the CSV)`);
    }
    out.push('');
  }
  return out.join('\n');
}

/* ---------- CSV (for a CA) ---------- */

const csvCell = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** Every table, one after the other, with a title row and a blank line between. Accounts and
 *  trend data are tables too. */
export function reportCsv(d: ReportData): string {
  const out: string[] = [];
  for (const b of d.blocks) {
    out.push(csvCell(b.title));
    if (b.type === 'table') out.push(b.columns.map(csvCell).join(','), ...b.rows.map((r) => r.map(csvCell).join(',')));
    else if (b.type === 'donut') out.push('Category,Amount,Share', ...b.items.map((r) => [r.label, (r.minor / 100).toFixed(2), `${r.pct}%`].map(csvCell).join(',')));
    else if (b.type === 'trend') out.push('Month,In,Out', ...b.points.map((p) => [p.label, (p.inMinor / 100).toFixed(2), (p.outMinor / 100).toFixed(2)].join(',')));
    else if (b.type === 'stack') out.push('Item,Amount', ...b.items.map((r) => [r.label, (r.minor / 100).toFixed(2)].map(csvCell).join(',')), [b.totalLabel, b.total].map(csvCell).join(','));
    else if (b.type === 'kpis') out.push('Item,Value', ...b.items.map((k) => [k.label, k.value].map(csvCell).join(',')));
    else if (b.type === 'accounts')
      out.push(
        'Account,Currency,Balance,Holder,Bank,Branch,Number,IBAN,IFSC,SWIFT',
        ...b.items.map((a) =>
          [a.label, a.currency, (a.balanceMinor / 100).toFixed(2), a.detail.holder ?? '', a.label, a.detail.branch ?? '', a.detail.number ?? '', a.detail.iban ?? '', a.detail.ifsc ?? '', a.detail.swift ?? ''].map(csvCell).join(','),
        ),
      );
    out.push('');
  }
  return out.join('\n');
}

/* ---------- Past reports ---------- */

export interface SavedReport {
  id: string;
  createdAt: string;
  preset: Preset;
  label: string;
  filters: ReportFilters;
  /** Files named `<id>.html`, `<id>.txt`, `<id>.csv` in the reports folder keep the report as made, so the numbers do not move. */
  sections: number;
  /** 'fy' is the kept report of one financial year, 'import' a file brought in from outside. Both stay until deleted. */
  kind?: 'fy' | 'import';
  /** The financial year of an 'fy' report, like '2026-27'. */
  fy?: string;
}

export const MAX_SAVED = 30;
/** Kept reports (financial years and imports) have their own, roomier limit. */
export const MAX_KEPT = 60;

/** Newest first. Ordinary reports roll off after 30. A financial year keeps one report, the latest. */
export function addSaved(list: readonly SavedReport[], r: SavedReport): SavedReport[] {
  const rest = list.filter((x) => x.id !== r.id && !(r.kind === 'fy' && x.kind === 'fy' && x.fy === r.fy));
  const all = [r, ...rest];
  const kept = all.filter((x) => x.kind).slice(0, MAX_KEPT);
  const plain = all.filter((x) => !x.kind).slice(0, MAX_SAVED);
  return all.filter((x) => kept.includes(x) || plain.includes(x));
}

/** Financial years from the first entry to today, newest first. */
export function fyList(first: IsoDate, today: IsoDate, max = 12): string[] {
  const out: string[] = [];
  let fy = fyOf(today);
  const stop = fyOf(first < today ? first : today);
  while (out.length < max) {
    out.push(fy);
    if (fy === stop) break;
    fy = fyOf(addDays(fyRange(fy).start, -1));
  }
  return out;
}

/** The CA report of one financial year: 1 April to 31 March, or to today while the year runs. */
export function fyFilters(fy: string, today: IsoDate, first: IsoDate): ReportFilters {
  const r = fyRange(fy);
  return { ...presetFilters('ca', today, first), range: 'custom', from: r.start, to: r.end < today ? r.end : today, sections: ALL, hideNumbers: true };
}
