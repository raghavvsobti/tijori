import { GIVE_TAKE_CATEGORY_ID, balanceOf, isEarning, isSpending, type Account, type Category, type CurrencyCode, type Entry } from '@tijori/core';
import type { Breakdown } from '../assets';
import type { Goal } from '../goals';
import { loggedMinor } from '../goals';
import type { Deposit } from '../investments';
import type { Budget, Person } from '../persisted';
import type { HoldingRow } from '../portfolio';
import { accountLabel } from '../present';
import { recentShops } from '../shop';
import type { UpcomingRow } from '../upcoming';
import type { ToolCall, ToolDef } from './types';

/** Everything Khazanchi may look at, read fresh for each question. */
export interface Book {
  /** Local date and time, `YYYY-MM-DDTHH:mm`. */
  now: string;
  accounts: readonly Account[];
  categories: readonly Category[];
  entries: readonly Entry[];
  budgets: readonly Budget[];
  people: readonly Person[];
  goals: readonly Goal[];
  holdings: readonly HoldingRow[];
  deposits: readonly Deposit[];
  netWorth: Readonly<Record<string, Breakdown>>;
  upcoming: readonly UpcomingRow[];
}

export interface EntryDraft {
  kind: 'expense' | 'income';
  /** Always positive. The sign comes from the kind when it is saved. */
  minor: number;
  currency: CurrencyCode;
  accountId: string;
  categoryId: string;
  merchant?: string;
  date: string;
  note?: string;
}

/** Something Khazanchi shows inside its reply. Entries and budgets wait for a tap before anything is saved. */
export type Card =
  | { type: 'entry'; id: string; status: 'pending' | 'saved' | 'cancelled' | 'edited'; draft: EntryDraft; entryId?: string }
  | { type: 'budget'; id: string; status: 'pending' | 'saved' | 'cancelled'; categoryId: string; currency: CurrencyCode; limitMinor: number }
  | { type: 'chart'; id: string; title: string; unit: string; points: { label: string; value: number }[] };

export interface Outcome {
  result: string;
  cards?: Card[];
}

const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
const num = (description: string) => ({ type: 'number', description });
const DATE = 'A date as YYYY-MM-DD.';

export const TOOLS: ToolDef[] = [
  {
    name: 'get_overview',
    description: 'Balances of every account, net worth by currency with its parts, and money spent and earned this month and last month. Start here for "how am I doing" questions.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'find_entries',
    description: 'Lists single transactions that match. Use it to find a payment, see what a total is made of, or look at one shop. Returns the newest first unless sort is "largest".',
    parameters: {
      type: 'object',
      properties: {
        from: str(`First day to include. ${DATE} Leave out for no start.`),
        to: str(`Last day to include. ${DATE} Leave out for today.`),
        kind: str('Which money moves to list.', { enum: ['expense', 'income', 'transfer', 'any'] }),
        category: str('Category name, as in the list you were given.'),
        merchant: str('Part of a shop or person name.'),
        account: str('Account name, as in the list you were given.'),
        min_amount: num('Only amounts at or above this.'),
        max_amount: num('Only amounts at or below this.'),
        sort: str('Order of the rows.', { enum: ['newest', 'largest'] }),
        limit: num('How many rows to return. 25 if left out, 100 at most.'),
      },
    },
  },
  {
    name: 'spending_summary',
    description: 'Adds up spending or income between two dates and groups it. Use it for totals, top categories, top shops, and month by month trends. Transfers between own accounts are never counted.',
    parameters: {
      type: 'object',
      properties: {
        from: str(`First day. ${DATE}`),
        to: str(`Last day. ${DATE}`),
        kind: str('Spending or income. Spending if left out.', { enum: ['expense', 'income'] }),
        group_by: str('How to group the total.', { enum: ['category', 'merchant', 'day', 'week', 'month', 'account'] }),
        category: str('Only this category.'),
      },
      required: ['from', 'to', 'group_by'],
    },
  },
  {
    name: 'get_budgets',
    description: 'Every monthly budget with its limit, what is spent so far this month, and what is left.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'get_investments',
    description: 'Shares, mutual funds and deposits the user holds: value now, money put in, gain, and the change today when known.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'get_goals_and_dues',
    description: 'Savings goals with progress, money lent or borrowed with people (Give & take), and bills and payments due in the next 30 days.',
    parameters: { type: 'object', properties: {} },
  },
  {
    name: 'propose_entry',
    description:
      'Prepares one expense or income for the ledger and shows it to the user as a card with Save and Cancel. Nothing is saved until the user taps Save, so never say it is saved. Call it once for each entry. Ask the user first when the amount is missing.',
    parameters: {
      type: 'object',
      properties: {
        kind: str('Money out or money in.', { enum: ['expense', 'income'] }),
        amount: num('The amount as a positive number, like 45 or 1250.50.'),
        category: str('Category name from the list you were given. Pick the closest one.'),
        account: str('Account name from the list you were given. Leave out to use the usual account.'),
        merchant: str('Shop, person or payer, like "Car wash".'),
        date: str(`When it happened. ${DATE} Today if left out. Never a future date.`),
        note: str('A short note, only when the user gave one.'),
      },
      required: ['kind', 'amount', 'category'],
    },
  },
  {
    name: 'propose_budget',
    description: 'Prepares a monthly budget for one spending category and shows it as a card with Save and Cancel. Nothing is saved until the user taps Save.',
    parameters: {
      type: 'object',
      properties: {
        category: str('Spending category name from the list you were given.'),
        limit: num('The monthly limit as a positive number.'),
        currency: str('Currency code. Leave out to use the main currency.', { enum: ['AED', 'INR', 'USD'] }),
      },
      required: ['category', 'limit'],
    },
  },
  {
    name: 'show_chart',
    description: 'Draws a bar chart inside the chat. Use it when a picture makes numbers easier to compare, with 2 to 12 bars. Get the numbers from another tool first.',
    parameters: {
      type: 'object',
      properties: {
        title: str('A short title, like "Spending by category, December".'),
        unit: str('What the numbers are, like AED or %.'),
        points: {
          type: 'array',
          description: 'The bars, in the order to draw them.',
          items: { type: 'object', properties: { label: str('Short bar label.'), value: num('Bar value.') }, required: ['label', 'value'] },
        },
      },
      required: ['title', 'points'],
    },
  },
];

// ---------- helpers ----------

const amt = (minor: number): number => Math.round(minor) / 100;
const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));
const text = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const norm = (s: string): string =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
let cardSeq = 0;
const cardId = (): string => `kc_${Date.now().toString(36)}_${(cardSeq++).toString(36)}`;

/** Finds the item a loosely typed name means: the exact name first, then a name that starts with it, then one that holds it. */
export function byName<T>(items: readonly T[], name: string, label: (t: T) => string): T | undefined {
  const want = norm(name);
  if (!want) return undefined;
  const named = items.map((t) => ({ t, n: norm(label(t)) }));
  return (named.find((x) => x.n === want) ?? named.find((x) => x.n.startsWith(want)) ?? named.find((x) => x.n.includes(want)) ?? named.find((x) => x.n && want.includes(x.n)))?.t;
}

const usable = (categories: readonly Category[], kind: 'expense' | 'income'): Category[] => categories.filter((c) => c.kind === kind && c.id !== GIVE_TAKE_CATEGORY_ID);
const names = (list: readonly { name: string }[]): string => list.map((c) => c.name).join(', ');

/** The currency most accounts use. */
export function mainCurrency(accounts: readonly Account[]): CurrencyCode {
  const count = new Map<CurrencyCode, number>();
  for (const a of accounts) count.set(a.currency, (count.get(a.currency) ?? 0) + 1);
  return [...count.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'AED';
}

function addTo(map: Map<string, { total: number; count: number }>, key: string, minor: number): void {
  const row = map.get(key) ?? { total: 0, count: 0 };
  row.total += minor;
  row.count += 1;
  map.set(key, row);
}

const weekOf = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return `week of ${d.toISOString().slice(0, 10)}`;
};

function monthTotals(b: Book, ym: string): Record<string, { spent: number; earned: number }> {
  const out: Record<string, { spent: number; earned: number }> = {};
  for (const e of b.entries) {
    if (e.occurredAt.slice(0, 7) !== ym) continue;
    const row = (out[e.money.currency] ??= { spent: 0, earned: 0 });
    if (isSpending(e)) row.spent += amt(-e.money.minor);
    else if (isEarning(e)) row.earned += amt(e.money.minor);
  }
  for (const row of Object.values(out)) {
    row.spent = Math.round(row.spent * 100) / 100;
    row.earned = Math.round(row.earned * 100) / 100;
  }
  return out;
}

const lastMonth = (ym: string): string => {
  const y = Number(ym.slice(0, 4));
  const m = Number(ym.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
};

// ---------- the tools ----------

function overview(b: Book) {
  const asOf = `${b.now}:59`;
  const ym = b.now.slice(0, 7);
  return {
    today: b.now.slice(0, 10),
    accounts: b.accounts.map((a) => ({
      name: accountLabel(a),
      kind: a.kind,
      currency: a.currency,
      balance: amt(balanceOf(a.id, a.currency, b.entries, asOf).minor),
      ...(a.kind === 'card' ? { note: 'A negative balance on a card is money owed.' } : {}),
    })),
    net_worth: Object.values(b.netWorth).map((n) => ({
      currency: n.currency,
      total: amt(n.total),
      assets: n.assets.map((p) => ({ what: p.label, amount: amt(p.minor) })),
      owed: n.liabilities.map((p) => ({ what: p.label, amount: amt(p.minor) })),
    })),
    this_month: monthTotals(b, ym),
    last_month: monthTotals(b, lastMonth(ym)),
  };
}

function findEntries(b: Book, a: Record<string, unknown>) {
  const today = b.now.slice(0, 10);
  const from = isDay(a.from) ? a.from : '0000-01-01';
  const to = isDay(a.to) ? a.to : today;
  const kind = text(a.kind) || 'any';
  const category = text(a.category) ? byName(b.categories, text(a.category), (c) => c.name) : undefined;
  if (text(a.category) && !category) return { error: `No category called "${text(a.category)}". Categories: ${names(b.categories)}.` };
  const account = text(a.account) ? byName(b.accounts, text(a.account), accountLabel) : undefined;
  if (text(a.account) && !account) return { error: `No account called "${text(a.account)}". Accounts: ${b.accounts.map(accountLabel).join(', ')}.` };
  const shop = norm(text(a.merchant));
  const min = typeof a.min_amount === 'number' ? a.min_amount * 100 : -Infinity;
  const max = typeof a.max_amount === 'number' ? a.max_amount * 100 : Infinity;
  const hits = b.entries.filter((e) => {
    const day = e.occurredAt.slice(0, 10);
    if (day < from || day > to) return false;
    if (e.kind === 'opening' || e.kind === 'adjustment') return false;
    if (kind === 'expense' && !isSpending(e)) return false;
    if (kind === 'income' && !isEarning(e)) return false;
    if (kind === 'transfer' && e.kind !== 'transfer') return false;
    if (category && e.categoryId !== category.id) return false;
    if (account && e.accountId !== account.id) return false;
    if (shop && !norm(`${e.merchant ?? ''} ${e.note ?? ''}`).includes(shop)) return false;
    const size = Math.abs(e.money.minor);
    return size >= min && size <= max;
  });
  const sorted = [...hits].sort((x, y) => (a.sort === 'largest' ? Math.abs(y.money.minor) - Math.abs(x.money.minor) : y.occurredAt.localeCompare(x.occurredAt)));
  const limit = Math.max(1, Math.min(100, typeof a.limit === 'number' ? Math.floor(a.limit) : 25));
  const totals: Record<string, number> = {};
  for (const e of hits) totals[e.money.currency] = Math.round(((totals[e.money.currency] ?? 0) + amt(e.money.minor)) * 100) / 100;
  const catName = new Map(b.categories.map((c) => [c.id, c.name]));
  const accName = new Map(b.accounts.map((x) => [x.id, accountLabel(x)]));
  return {
    found: hits.length,
    shown: Math.min(limit, hits.length),
    signed_totals: totals,
    note: 'Amounts are signed: money out is negative.',
    rows: sorted.slice(0, limit).map((e) => ({
      date: e.occurredAt.slice(0, 10),
      amount: amt(e.money.minor),
      currency: e.money.currency,
      kind: e.kind,
      ...(e.merchant ? { merchant: e.merchant } : {}),
      ...(e.categoryId && catName.get(e.categoryId) ? { category: catName.get(e.categoryId) } : {}),
      account: accName.get(e.accountId) ?? 'Unknown account',
      ...(e.note ? { note: e.note } : {}),
    })),
  };
}

function summary(b: Book, a: Record<string, unknown>) {
  if (!isDay(a.from) || !isDay(a.to)) return { error: 'Give from and to as YYYY-MM-DD.' };
  const from = a.from;
  const to = a.to;
  const income = a.kind === 'income';
  const group = text(a.group_by) || 'category';
  const only = text(a.category) ? byName(b.categories, text(a.category), (c) => c.name) : undefined;
  if (text(a.category) && !only) return { error: `No category called "${text(a.category)}". Categories: ${names(b.categories)}.` };
  const catName = new Map(b.categories.map((c) => [c.id, c.name]));
  const accName = new Map(b.accounts.map((x) => [x.id, accountLabel(x)]));
  const per = new Map<string, Map<string, { total: number; count: number }>>();
  for (const e of b.entries) {
    const day = e.occurredAt.slice(0, 10);
    if (day < from || day > to) continue;
    if (income ? !isEarning(e) : !isSpending(e)) continue;
    if (only && e.categoryId !== only.id) continue;
    const key =
      group === 'merchant'
        ? e.merchant?.trim() || 'No name'
        : group === 'day'
          ? day
          : group === 'week'
            ? weekOf(day)
            : group === 'month'
              ? day.slice(0, 7)
              : group === 'account'
                ? (accName.get(e.accountId) ?? 'Unknown account')
                : ((e.categoryId && catName.get(e.categoryId)) ?? 'No category');
    const map = per.get(e.money.currency) ?? new Map<string, { total: number; count: number }>();
    addTo(map, key, Math.abs(e.money.minor));
    per.set(e.money.currency, map);
  }
  const byTime = group === 'day' || group === 'week' || group === 'month';
  return {
    from,
    to,
    kind: income ? 'income' : 'expense',
    by_currency: [...per.entries()].map(([currency, map]) => {
      const rows = [...map.entries()].map(([label, v]) => ({ label, total: amt(v.total), count: v.count }));
      rows.sort((x, y) => (byTime ? x.label.localeCompare(y.label) : y.total - x.total));
      const total = amt([...map.values()].reduce((s, v) => s + v.total, 0));
      return { currency, total, count: rows.reduce((s, r) => s + r.count, 0), groups: rows.slice(0, 40), ...(rows.length > 40 ? { more_groups: rows.length - 40 } : {}) };
    }),
  };
}

function budgets(b: Book) {
  const ym = b.now.slice(0, 7);
  const catName = new Map(b.categories.map((c) => [c.id, c.name]));
  const d = new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0).getDate();
  return {
    month: ym,
    days_left: d - Number(b.now.slice(8, 10)),
    budgets: b.budgets.map((bg) => {
      const spent = b.entries.filter((e) => isSpending(e) && e.categoryId === bg.categoryId && e.money.currency === bg.currency && e.occurredAt.slice(0, 7) === ym).reduce((s, e) => s - e.money.minor, 0);
      return { category: catName.get(bg.categoryId) ?? 'Unknown', currency: bg.currency, limit: amt(bg.limitMinor), spent: amt(spent), left: amt(bg.limitMinor - spent) };
    }),
  };
}

function investments(b: Book) {
  const totals: Record<string, { value: number; invested: number; today: number }> = {};
  for (const h of b.holdings) {
    const t = (totals[h.currency] ??= { value: 0, invested: 0, today: 0 });
    t.value += h.current;
    t.invested += h.invested;
    t.today += h.day ?? 0;
  }
  return {
    totals: Object.entries(totals).map(([currency, t]) => ({ currency, value: amt(t.value), invested: amt(t.invested), gain: amt(t.value - t.invested), change_today: amt(t.today) })),
    holdings: [...b.holdings]
      .sort((x, y) => y.current - x.current)
      .slice(0, 80)
      .map((h) => ({
        name: h.name,
        kind: h.kind === 'stock' ? 'share' : 'mutual fund',
        currency: h.currency,
        units: Math.round(h.units * 1000) / 1000,
        value: amt(h.current),
        invested: amt(h.invested),
        gain: amt(h.returns),
        gain_pct: Math.round(h.returnsPct * 100) / 100,
        ...(h.day != null ? { change_today: amt(h.day), change_today_pct: Math.round((h.dayPct ?? 0) * 100) / 100 } : {}),
      })),
    deposits: b.deposits.map((d) => ({ bank: d.bank, kind: d.kind, currency: d.currency, amount: amt(d.amountMinor), rate_pct: d.ratePct, started: d.startOn, months: d.termMonths })),
    note: 'Prices are the last ones Tijori fetched. This is information, not financial advice.',
  };
}

function goalsAndDues(b: Book) {
  return {
    goals: b.goals.map((g) => ({ name: g.name, currency: g.currency, target: amt(g.targetMinor), saved_in_log: amt(loggedMinor(g)), ...(g.targetOn ? { by: g.targetOn } : {}) })),
    give_and_take: b.people.map((p) => {
      const paid = p.payments.reduce((s, m) => s + m.minor, 0);
      return {
        name: p.name,
        direction: p.direction === 'give' ? 'they owe the user' : 'the user owes them',
        currency: p.money.currency,
        amount: amt(p.money.minor),
        paid_back: amt(paid),
        left: amt(p.money.minor - paid),
        ...(p.dueOn ? { due: p.dueOn } : {}),
      };
    }),
    due_soon: b.upcoming
      .slice(0, 40)
      .map((u) => ({
        on: u.on,
        name: u.name,
        type: u.tag,
        ...(u.amountMinor != null ? { amount: amt(u.amountMinor) } : {}),
        currency: u.currency,
        money: u.direction === 'in' ? 'coming in' : 'going out',
        ...(u.overdue ? { overdue: true } : {}),
      })),
  };
}

function proposeEntry(b: Book, a: Record<string, unknown>): Outcome {
  const kind = a.kind === 'income' ? 'income' : a.kind === 'expense' ? 'expense' : null;
  if (!kind) return { result: 'Error: kind must be expense or income.' };
  const amount = typeof a.amount === 'number' ? a.amount : Number(String(a.amount ?? '').replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0) return { result: 'Error: amount must be a positive number. Ask the user for the amount.' };
  if (!b.accounts.length) return { result: 'Error: the user has no accounts yet. Ask them to add one in Tijori first.' };
  const cats = usable(b.categories, kind);
  const wanted = text(a.category);
  const giveTake = b.categories.find((c) => c.id === GIVE_TAKE_CATEGORY_ID);
  if (wanted && giveTake && norm(wanted) === norm(giveTake.name)) return { result: 'Error: Give & take entries need a person. Tell the user to add this one from the New log screen (the + button) and pick the person there.' };
  const merchant = text(a.merchant);
  const known = merchant && kind === 'expense' ? recentShops(b.entries, 200).find((s) => norm(s.merchant) === norm(merchant))?.categoryId : undefined;
  const category = (wanted ? byName(cats, wanted, (c) => c.name) : undefined) ?? cats.find((c) => c.id === known);
  if (!category) return { result: `Error: pick a category from this list and call again: ${names(cats)}.` };
  const today = b.now.slice(0, 10);
  const date = text(a.date) || today;
  if (!isDay(date) || date > today) return { result: `Error: date must be YYYY-MM-DD and not after today (${today}).` };
  let account = text(a.account) ? byName(b.accounts, text(a.account), accountLabel) : undefined;
  if (text(a.account) && !account) return { result: `Error: no account called "${text(a.account)}". Accounts: ${b.accounts.map(accountLabel).join(', ')}.` };
  // No account named: the one this shop was last paid from, else the first bank or card, else whatever exists.
  if (!account && merchant) {
    const last = [...b.entries].filter((e) => norm(e.merchant ?? '') === norm(merchant)).sort((x, y) => y.occurredAt.localeCompare(x.occurredAt))[0];
    account = b.accounts.find((x) => x.id === last?.accountId);
  }
  account ??= b.accounts.find((x) => x.kind !== 'cash') ?? b.accounts[0]!;
  const note = text(a.note);
  const draft: EntryDraft = { kind, minor: Math.round(amount * 100), currency: account.currency, accountId: account.id, categoryId: category.id, date, ...(merchant ? { merchant } : {}), ...(note ? { note } : {}) };
  return {
    result: `Shown to the user as a card: ${kind} ${account.currency} ${amount} in "${category.name}" from "${accountLabel(account)}" on ${date}. It is NOT saved yet. The user must tap Save on the card. Tell them to check it and tap Save.`,
    cards: [{ type: 'entry', id: cardId(), status: 'pending', draft }],
  };
}

function proposeBudget(b: Book, a: Record<string, unknown>): Outcome {
  const cats = usable(b.categories, 'expense');
  const category = byName(cats, text(a.category), (c) => c.name);
  if (!category) return { result: `Error: pick a spending category from this list and call again: ${names(cats)}.` };
  const limit = typeof a.limit === 'number' ? a.limit : Number(a.limit);
  if (!Number.isFinite(limit) || limit <= 0) return { result: 'Error: limit must be a positive number.' };
  const currency = (['AED', 'INR', 'USD'] as const).find((c) => c === a.currency) ?? mainCurrency(b.accounts);
  return {
    result: `Shown to the user as a card: a monthly budget of ${currency} ${limit} for "${category.name}". It is NOT saved yet. The user must tap Save on the card.`,
    cards: [{ type: 'budget', id: cardId(), status: 'pending', categoryId: category.id, currency, limitMinor: Math.round(limit * 100) }],
  };
}

function showChart(a: Record<string, unknown>): Outcome {
  const raw = Array.isArray(a.points) ? a.points : [];
  const points = raw
    .map((p) => ({ label: text((p as { label?: unknown })?.label).slice(0, 24), value: Number((p as { value?: unknown })?.value) }))
    .filter((p) => p.label && Number.isFinite(p.value))
    .slice(0, 12);
  if (points.length < 2) return { result: 'Error: a chart needs at least 2 points, each with a label and a number.' };
  return { result: 'The chart is on the screen. Do not repeat every number in words.', cards: [{ type: 'chart', id: cardId(), title: text(a.title) || 'Chart', unit: text(a.unit), points }] };
}

const MAX_RESULT = 14_000;
const pack = (v: unknown): string => {
  const s = JSON.stringify(v);
  return s.length > MAX_RESULT ? `${s.slice(0, MAX_RESULT)} ...(cut short. Ask for fewer rows or a shorter period.)` : s;
};

/** Runs one tool the model asked for. Never throws: a problem comes back as words the model can act on. */
export function runTool(b: Book, call: ToolCall): Outcome {
  try {
    switch (call.name) {
      case 'get_overview':
        return { result: pack(overview(b)) };
      case 'find_entries':
        return { result: pack(findEntries(b, call.args)) };
      case 'spending_summary':
        return { result: pack(summary(b, call.args)) };
      case 'get_budgets':
        return { result: pack(budgets(b)) };
      case 'get_investments':
        return { result: pack(investments(b)) };
      case 'get_goals_and_dues':
        return { result: pack(goalsAndDues(b)) };
      case 'propose_entry':
        return proposeEntry(b, call.args);
      case 'propose_budget':
        return proposeBudget(b, call.args);
      case 'show_chart':
        return showChart(call.args);
      default:
        return { result: `Error: there is no tool called ${call.name}.` };
    }
  } catch (e) {
    return { result: `Error: ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** A short line that tells the person what Khazanchi is doing while a tool runs. */
export function toolLabel(name: string): string {
  switch (name) {
    case 'get_overview':
      return 'Looking at your accounts';
    case 'find_entries':
      return 'Going through your entries';
    case 'spending_summary':
      return 'Adding up the numbers';
    case 'get_budgets':
      return 'Checking your budgets';
    case 'get_investments':
      return 'Looking at your investments';
    case 'get_goals_and_dues':
      return 'Checking goals and dues';
    case 'propose_entry':
      return 'Preparing the entry';
    case 'propose_budget':
      return 'Preparing the budget';
    case 'show_chart':
      return 'Drawing a chart';
    default:
      return 'Working';
  }
}

/** What Khazanchi is told before every chat. It names accounts and categories so entries land in the right place; no amounts are in here. */
export function systemPrompt(b: Book, o: { userName?: string; voice?: boolean } = {}): string {
  const day = new Date(`${b.now.slice(0, 10)}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long' });
  return [
    `You are Khazanchi, the money assistant inside Tijori, a personal money app. A khazanchi is a trusted treasurer. You help ${o.userName?.trim() || 'the user'} with their own money: you answer questions, add entries, make reports, and help them plan.`,
    `Now: ${b.now.replace('T', ' ')} (${day}), the user's local time. Main currency: ${mainCurrency(b.accounts)}.`,
    `Accounts: ${b.accounts.map((a) => `${accountLabel(a)} (${a.kind}, ${a.currency})`).join('; ') || 'none yet'}.`,
    `Spending categories: ${names(usable(b.categories, 'expense')) || 'none'}.`,
    `Income categories: ${names(usable(b.categories, 'income')) || 'none'}.`,
    'Rules:',
    "- Every number about the user's money must come from a tool. Never guess or invent an amount. If a tool has no data, say so.",
    '- Use the fewest tool calls that answer the question. Work out dates yourself from "Now".',
    '- To add an expense or income, call propose_entry. The user sees a card and saves it with a tap. Never say an entry or budget is saved. Say it is ready to check.',
    '- If the amount is missing or unclear, ask one short question before calling propose_entry.',
    '- You cannot edit or delete entries, move money, or change accounts. Say so and point to the right screen in Tijori.',
    '- Write in very easy words and short sentences. Lead with the answer. Use the same language as the user, including Hinglish.',
    '- Show money with its currency code and thousands separators, like AED 1,250.50.',
    '- Use a short list or a small table when it helps. Use show_chart for comparisons. Keep replies short unless the user asks for a full report.',
    '- When you talk about investments, buying or selling, add one line: this is information, not financial advice.',
    '- Stay on money and Tijori. Politely decline other topics.',
    ...(o.voice ? ['- The user is listening, not reading. Answer in 1 to 3 short spoken sentences. No lists, tables or symbols.'] : []),
  ].join('\n');
}
