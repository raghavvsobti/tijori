import type { Account, Category, Entry } from '@tijori/core';
import { outstanding } from '@tijori/core';
import { ASSETS_KEY, PROPERTIES_KEY, breakdown, currenciesHeld, isMetal, type Holdings, type OtherAsset, type Property } from '../../../apps/mobile/lib/assets';
import { DEPOSITS_KEY, MARKET_CURRENCY, SIPS_KEY, STOCKS_KEY, depositMaturity, depositNow, depositProgress, nextSipDate, sipValue, stockValue, termLabel, type Deposit, type Sip, type Stock } from '../../../apps/mobile/lib/investments';
import { LOANS_KEY, endsOn, nextEmi, outstandingMinor, type Loan } from '../../../apps/mobile/lib/loans';
import type { Person } from '../../../apps/mobile/lib/persisted';
import { INVOICES_KEY, INVOICE_PROFILE_KEY, draftInvoice, emptyProfile, formatAmount, parseAmount, presetFor, totals, type Invoice, type InvoiceProfile } from '../../../apps/mobile/lib/invoice/model';

/** One decrypted row of the family Tijori. */
export interface Rec {
  kind: string;
  id: string;
  json: string;
}

export interface Budget {
  categoryId: string;
  currency: string;
  limitMinor: number;
}

const parse = <T>(json: string | undefined, fallback: T): T => {
  if (!json) return fallback;
  try {
    return JSON.parse(json) as T;
  } catch {
    return fallback;
  }
};
const two = (n: number) => String(n).padStart(2, '0');
export const today = (d = new Date()): string => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const nowStamp = (d = new Date()): string => `${today(d)}T${two(d.getHours())}:${two(d.getMinutes())}`;
const money = (minor: number, currency: string): string => formatAmount(minor, currency);
const label = (a: Account): string => `${a.institution}${a.last4 ? ` ••${a.last4}` : ''}`;

export class BookError extends Error {}

/**
 * The family's ledger, decrypted, in this process's memory only. Everything Claude asks is answered from here.
 * A change returns the rows to save: the caller seals and sends them. Nothing here deletes.
 */
export class Book {
  private rows = new Map<string, Rec>();
  constructor(recs: readonly Rec[]) {
    for (const r of recs) this.rows.set(`${r.kind}:${r.id}`, r);
  }
  apply(recs: readonly Rec[]): void {
    for (const r of recs) this.rows.set(`${r.kind}:${r.id}`, r);
  }
  remove(kind: string, id: string): void {
    this.rows.delete(`${kind}:${id}`);
  }
  private of<T>(kind: string): T[] {
    const out: T[] = [];
    for (const r of this.rows.values()) if (r.kind === kind) out.push(parse<T>(r.json, null as T));
    return out.filter(Boolean);
  }
  accounts = (): Account[] => this.of<Account>('account');
  categories = (): Category[] => this.of<Category>('category');
  entries = (): Entry[] => this.of<Entry>('entry');
  setting<T>(key: string, fallback: T): T {
    return parse<T>(this.rows.get(`setting:${key}`)?.json, fallback);
  }
  settingKeys(): string[] {
    return [...this.rows.values()].filter((r) => r.kind === 'setting').map((r) => r.id);
  }

  private catName(id: string | undefined): string {
    return id ? (this.categories().find((c) => c.id === id)?.name ?? id) : 'No category';
  }
  private findAccount(q: string): Account {
    const all = this.accounts();
    const s = q.trim().toLowerCase();
    const hits = all.filter((a) => a.id === q || label(a).toLowerCase().includes(s) || (a.last4 && s.includes(a.last4)));
    if (hits.length === 1) return hits[0]!;
    throw new BookError(hits.length === 0 ? `No account matches "${q}". Accounts: ${all.map(label).join(', ') || 'none'}.` : `"${q}" matches several accounts: ${hits.map(label).join(', ')}. Say which.`);
  }
  private findCategory(q: string, kind: 'expense' | 'income'): Category {
    const all = this.categories().filter((c) => c.kind === kind);
    const s = q.trim().toLowerCase();
    const hit = all.find((c) => c.id === q || c.name.toLowerCase() === s) ?? all.find((c) => c.name.toLowerCase().includes(s));
    if (hit) return hit;
    throw new BookError(`No ${kind} category matches "${q}". Categories: ${all.map((c) => c.name).join(', ')}.`);
  }

  listAccounts() {
    const last = new Map<string, number>();
    // the balance of an account is the sum of everything filed in it
    for (const e of this.entries()) last.set(e.accountId, (last.get(e.accountId) ?? 0) + e.money.minor);
    return this.accounts().map((a) => ({ id: a.id, name: label(a), kind: a.kind, currency: a.currency, balance: money(last.get(a.id) ?? 0, a.currency) }));
  }

  listEntries(f: { from?: string; to?: string; account?: string; category?: string; text?: string; kind?: string; limit?: number; offset?: number }) {
    const acct = f.account ? this.findAccount(f.account).id : null;
    const text = f.text?.trim().toLowerCase();
    const cat = f.category?.trim().toLowerCase();
    const accounts = new Map(this.accounts().map((a) => [a.id, label(a)] as const));
    const all = this.entries()
      .filter((e) => (!f.from || e.occurredAt.slice(0, 10) >= f.from) && (!f.to || e.occurredAt.slice(0, 10) <= f.to))
      .filter((e) => !acct || e.accountId === acct)
      .filter((e) => !f.kind || e.kind === f.kind)
      .filter((e) => !cat || this.catName(e.categoryId).toLowerCase().includes(cat))
      .filter((e) => !text || `${e.merchant ?? ''} ${e.note ?? ''}`.toLowerCase().includes(text))
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const limit = Math.max(1, Math.min(200, f.limit ?? 50));
    const offset = Math.max(0, f.offset ?? 0);
    return {
      total: all.length,
      offset,
      returned: Math.min(limit, Math.max(0, all.length - offset)),
      entries: all.slice(offset, offset + limit).map((e) => ({
        id: e.id,
        date: e.occurredAt,
        kind: e.kind,
        amount: money(e.money.minor, e.money.currency),
        merchant: e.merchant ?? '',
        category: this.catName(e.categoryId),
        account: accounts.get(e.accountId) ?? e.accountId,
        ...(e.note ? { note: e.note } : {}),
      })),
    };
  }

  spending(f: { from?: string; to?: string; group_by?: 'category' | 'merchant' | 'month' | 'day' }) {
    const from = f.from ?? `${today().slice(0, 7)}-01`;
    const to = f.to ?? today();
    const by = f.group_by ?? 'category';
    const sums = new Map<string, { currency: string; key: string; minor: number; count: number }>();
    const totalBy = new Map<string, number>();
    for (const e of this.entries()) {
      const day = e.occurredAt.slice(0, 10);
      if (e.kind !== 'expense' || day < from || day > to) continue;
      const key = by === 'category' ? this.catName(e.categoryId) : by === 'merchant' ? e.merchant || 'Unknown' : by === 'month' ? day.slice(0, 7) : day;
      const k = `${e.money.currency}|${key}`;
      const row = sums.get(k) ?? { currency: e.money.currency, key, minor: 0, count: 0 };
      row.minor += Math.abs(e.money.minor);
      row.count += 1;
      sums.set(k, row);
      totalBy.set(e.money.currency, (totalBy.get(e.money.currency) ?? 0) + Math.abs(e.money.minor));
    }
    return {
      from,
      to,
      group_by: by,
      totals: [...totalBy].map(([c, m]) => money(m, c)),
      rows: [...sums.values()].sort((a, b) => (by === 'month' || by === 'day' ? a.key.localeCompare(b.key) : b.minor - a.minor)).map((r) => ({ [by]: r.key, spent: money(r.minor, r.currency), payments: r.count })),
    };
  }

  summary() {
    const month = today().slice(0, 7);
    const flow = new Map<string, { spent: number; earned: number }>();
    for (const e of this.entries()) {
      if (!e.occurredAt.startsWith(month)) continue;
      const f = flow.get(e.money.currency) ?? { spent: 0, earned: 0 };
      if (e.kind === 'expense') f.spent += Math.abs(e.money.minor);
      if (e.kind === 'income') f.earned += Math.abs(e.money.minor);
      flow.set(e.money.currency, f);
    }
    const invoices = this.setting<Invoice[]>(INVOICES_KEY, []);
    const owed = new Map<string, number>();
    for (const i of invoices) if (i.status === 'unpaid') owed.set(i.currency, (owed.get(i.currency) ?? 0) + totals(i).total);
    return {
      month,
      accounts: this.listAccounts().map((a) => ({ name: a.name, balance: a.balance })),
      this_month: [...flow].map(([c, f]) => ({ currency: c, spent: money(f.spent, c), money_in: money(f.earned, c) })),
      budgets: this.listBudgets(),
      net_worth: this.netWorth().map((n) => n.net_worth),
      unpaid_invoices: [...owed].map(([c, m]) => money(m, c)),
      entries_in_book: this.entries().length,
    };
  }

  listBudgets() {
    const month = today().slice(0, 7);
    return this.setting<Budget[]>('budgets', []).map((b) => {
      const spent = this.entries()
        .filter((e) => e.kind === 'expense' && e.categoryId === b.categoryId && e.money.currency === b.currency && e.occurredAt.startsWith(month))
        .reduce((s, e) => s + Math.abs(e.money.minor), 0);
      return { category: this.catName(b.categoryId), limit: money(b.limitMinor, b.currency), spent: money(spent, b.currency), left: money(b.limitMinor - spent, b.currency) };
    });
  }

  // ---- wealth: deposits, investments, property, loans, money lent and owed ----

  private holdings(): Holdings {
    return {
      deposits: this.setting<Deposit[]>(DEPOSITS_KEY, []),
      sips: this.setting<Sip[]>(SIPS_KEY, []),
      stocks: this.setting<Stock[]>(STOCKS_KEY, []),
      properties: this.setting<Property[]>(PROPERTIES_KEY, []),
      assets: this.setting<OtherAsset[]>(ASSETS_KEY, []),
      people: this.setting<Person[]>('giveTake', []),
      loans: this.setting<Loan[]>(LOANS_KEY, []),
    };
  }
  private balances(): Map<string, number> {
    const bal = new Map<string, number>();
    for (const e of this.entries()) bal.set(e.accountId, (bal.get(e.accountId) ?? 0) + e.money.minor);
    return bal;
  }

  netWorth() {
    const h = this.holdings();
    const day = today();
    const bal = this.balances();
    const cash = new Map<string, number>();
    const cards = new Map<string, number>();
    for (const a of this.accounts()) {
      const b = bal.get(a.id) ?? 0;
      if (a.kind === 'card') cards.set(a.currency, (cards.get(a.currency) ?? 0) + Math.max(0, -b));
      else cash.set(a.currency, (cash.get(a.currency) ?? 0) + b);
    }
    const currencies = currenciesHeld([...new Set(this.accounts().map((a) => a.currency))], h);
    return currencies.map((c) => {
      const b = breakdown(c, cash.get(c) ?? 0, h, day, cards.get(c) ?? 0);
      return {
        currency: c,
        net_worth: money(b.total, c),
        assets: Object.fromEntries(b.assets.map((p) => [p.label, money(p.minor, c)])),
        liabilities: Object.fromEntries(b.liabilities.map((p) => [p.label, money(p.minor, c)])),
      };
    });
  }

  listDeposits() {
    const day = today();
    return this.setting<Deposit[]>(DEPOSITS_KEY, []).map((d) => {
      const now = depositNow(d, day).term;
      const p = depositProgress(d, day);
      const m = depositMaturity(now);
      return {
        bank: d.bank,
        kind: d.kind,
        ...(d.ref ? { ref: d.ref } : {}),
        amount: money(d.amountMinor, d.currency),
        ...(d.kind === 'RD' ? { per: 'month' } : {}),
        rate: `${d.ratePct}%`,
        term: termLabel(d),
        started: now.startOn,
        matures_on: p.maturesOn,
        days_left: p.daysLeft,
        maturity_value: money(m.maturityValue.minor, d.currency),
        interest: money(m.interest.minor, d.currency),
        auto_renew: d.autoRenew,
        ...(p.renewals ? { renewed_times: p.renewals } : {}),
      };
    });
  }

  listInvestments() {
    const day = today();
    const funds = this.setting<Sip[]>(SIPS_KEY, []).map((s) => {
      const v = sipValue(s);
      return {
        name: s.name,
        ...(s.platform ? { platform: s.platform } : {}),
        invested: money(s.investedMinor, s.currency),
        value: money(v.value, s.currency),
        gain: money(v.gain, s.currency),
        gain_pct: `${v.gainPct.toFixed(1)}%`,
        ...(s.monthlyMinor > 0 ? { sip: money(s.monthlyMinor, s.currency), next_sip: nextSipDate(s, day) } : {}),
        ...(s.units ? { units: s.units } : {}),
        ...(s.navDate ? { nav_date: s.navDate } : {}),
      };
    });
    const stocks = this.setting<Stock[]>(STOCKS_KEY, []).map((s) => {
      const v = stockValue(s);
      const c = MARKET_CURRENCY[s.market];
      return {
        symbol: s.symbol,
        ...(s.name ? { name: s.name } : {}),
        market: s.market,
        units: s.units,
        price: money(s.priceMinor, c),
        invested: money(s.investedMinor, c),
        value: money(v.value.minor, c),
        gain: money(v.gain.minor, c),
        gain_pct: `${v.gainPct.toFixed(1)}%`,
        ...(s.priceAt ? { price_at: s.priceAt } : {}),
      };
    });
    return { mutual_funds: funds, stocks };
  }

  listAssets() {
    return {
      property: this.setting<Property[]>(PROPERTIES_KEY, []).map((p) => ({
        name: p.name,
        kind: p.kind,
        ...(p.location ? { location: p.location } : {}),
        value: money(p.valueMinor, p.currency),
        ...(p.boughtMinor ? { bought_for: money(p.boughtMinor, p.currency) } : {}),
        ...(p.loanMinor ? { loan_left: money(p.loanMinor, p.currency) } : {}),
      })),
      other: this.setting<OtherAsset[]>(ASSETS_KEY, []).map((a) => ({
        name: a.name,
        kind: a.kind,
        value: money(a.valueMinor, a.currency),
        ...(a.investedMinor ? { invested: money(a.investedMinor, a.currency) } : {}),
        ...(isMetal(a.kind) && a.grams ? { grams: a.grams } : {}),
      })),
    };
  }

  listLoans() {
    const day = today();
    return this.setting<Loan[]>(LOANS_KEY, []).map((l) => {
      const card = l.cardId ? this.accounts().find((a) => a.id === l.cardId) : undefined;
      return {
        name: l.name,
        ...(card ? { on_card: label(card) } : {}),
        emi: money(l.emiMinor, l.currency),
        left_to_pay: money(outstandingMinor(l, day), l.currency),
        next_emi: nextEmi(l, day) ?? 'none',
        ends_on: endsOn(l, day) ?? 'ended',
        ...(l.ratePct ? { rate: `${l.ratePct}%` } : {}),
      };
    });
  }

  listGiveTake() {
    return this.setting<Person[]>('giveTake', []).map((p) => ({
      name: p.name,
      direction: p.direction === 'give' ? 'you lent, they owe you' : 'you borrowed, you owe them',
      amount: money(p.money.minor, p.money.currency),
      left: money(outstanding(p).minor, p.money.currency),
      ...(p.dueOn ? { due: p.dueOn } : {}),
      ...(p.note ? { note: p.note } : {}),
    }));
  }

  listInvoices(f: { status?: 'paid' | 'unpaid' }) {
    return this.setting<Invoice[]>(INVOICES_KEY, [])
      .filter((i) => !f.status || i.status === f.status)
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((i) => ({ number: i.number, client: i.to.name, date: i.date, due: i.due ?? '', status: i.status, total: money(totals(i).total, i.currency), lines: i.items.length }));
  }

  // ---- changes. Each returns the rows to save and a sentence saying what was done. ----

  addEntry(a: { account: string; kind: 'expense' | 'income'; amount: number; merchant?: string; category?: string; date?: string; note?: string }, id: string): { recs: Rec[]; said: string } {
    if (!(a.amount > 0)) throw new BookError('The amount must be more than zero.');
    if (a.date && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(a.date)) throw new BookError('Write the date as 2026-12-14 or 2026-12-14T19:30.');
    const acct = this.findAccount(a.account);
    const cat = a.category ? this.findCategory(a.category, a.kind) : null;
    const minor = parseAmount(String(a.amount), acct.currency) * (a.kind === 'expense' ? -1 : 1);
    const at = a.date ? (a.date.length === 10 ? `${a.date}T12:00` : a.date) : nowStamp();
    const e: Entry = {
      id,
      accountId: acct.id,
      kind: a.kind,
      money: { minor, currency: acct.currency },
      occurredAt: at as Entry['occurredAt'],
      source: 'manual',
      ...(a.merchant ? { merchant: a.merchant } : {}),
      ...(cat ? { categoryId: cat.id } : {}),
      ...(a.note ? { note: a.note } : {}),
    };
    return {
      recs: [{ kind: 'entry', id, json: JSON.stringify(e) }],
      said: `Added ${a.kind} of ${money(Math.abs(minor), acct.currency)}${a.merchant ? ` at ${a.merchant}` : ''} to ${label(acct)}${cat ? `, under ${cat.name}` : ''}, on ${at.replace('T', ' ')}.`,
    };
  }

  updateEntry(a: { id: string; category?: string; merchant?: string; note?: string }): { recs: Rec[]; said: string } {
    const e = this.entries().find((x) => x.id === a.id);
    if (!e) throw new BookError(`No entry has the id "${a.id}". List entries first to get ids.`);
    if (e.kind !== 'expense' && e.kind !== 'income' && a.category) throw new BookError(`A ${e.kind} entry has no category to change.`);
    const next: Entry = { ...e };
    const did: string[] = [];
    if (a.category !== undefined) {
      const cat = this.findCategory(a.category, e.kind as 'expense' | 'income');
      next.categoryId = cat.id;
      did.push(`category to ${cat.name}`);
    }
    if (a.merchant !== undefined) {
      next.merchant = a.merchant;
      did.push(`name to ${a.merchant}`);
    }
    if (a.note !== undefined) {
      next.note = a.note;
      did.push('note');
    }
    if (did.length === 0) throw new BookError('Say what to change: category, merchant or note.');
    return { recs: [{ kind: 'entry', id: e.id, json: JSON.stringify(next) }], said: `Changed ${did.join(', ')} on the entry of ${money(e.money.minor, e.money.currency)} from ${e.occurredAt.slice(0, 10)}.` };
  }

  setBudget(a: { category: string; currency: string; limit: number }): { recs: Rec[]; said: string } {
    if (!(a.limit > 0)) throw new BookError('The limit must be more than zero.');
    const cat = this.findCategory(a.category, 'expense');
    const cur = a.currency.toUpperCase();
    const limitMinor = parseAmount(String(a.limit), cur);
    const rest = this.setting<Budget[]>('budgets', []).filter((b) => !(b.categoryId === cat.id && b.currency === cur));
    return { recs: [{ kind: 'setting', id: 'budgets', json: JSON.stringify([...rest, { categoryId: cat.id, currency: cur, limitMinor }]) }], said: `Budget for ${cat.name} is now ${money(limitMinor, cur)} a month.` };
  }

  createInvoice(
    a: {
      client_name: string;
      client_email?: string;
      client_phone?: string;
      client_address?: string;
      client_tax_id?: string;
      country?: string;
      currency?: string;
      items: { description: string; quantity?: number; price: number }[];
      tax_rate?: number;
      due?: string;
      notes?: string;
      date?: string;
    },
    id: string,
  ): { recs: Rec[]; said: string } {
    const profile = this.setting<InvoiceProfile>(INVOICE_PROFILE_KEY, emptyProfile());
    if (!profile.me.name.trim()) throw new BookError('Your own details are not set yet. Open Tijori, go to Invoices, My details, and fill them in once.');
    if (!a.client_name?.trim()) throw new BookError('The client needs a name.');
    if (!a.items?.length) throw new BookError('An invoice needs at least one line.');
    const all = this.setting<Invoice[]>(INVOICES_KEY, []);
    const date = a.date ?? today();
    const inv = draftInvoice(a.country ? { ...profile, country: a.country.toUpperCase() } : profile, all, date, id, new Date().toISOString());
    if (a.country && presetFor(a.country.toUpperCase()).code === 'XX' && a.country.toUpperCase() !== 'XX') throw new BookError(`"${a.country}" is not a country Tijori has tax rules for. Use a two-letter code such as AE, IN, SA, GB, US.`);
    if (a.currency) inv.currency = a.currency.toUpperCase();
    inv.to = { name: a.client_name.trim(), email: a.client_email ?? '', phone: a.client_phone ?? '', address: a.client_address ?? '', taxId: a.client_tax_id ?? '' };
    inv.items = a.items.map((it) => {
      if (!(it.price >= 0) || !it.description?.trim()) throw new BookError('Each line needs a description and a price.');
      return { desc: it.description.trim(), qty: it.quantity && it.quantity > 0 ? it.quantity : 1, rate: parseAmount(String(it.price), inv.currency) };
    });
    if (a.tax_rate !== undefined) {
      if (a.tax_rate < 0 || a.tax_rate > 100) throw new BookError('The tax rate is a percent between 0 and 100.');
      inv.taxRate = a.tax_rate;
      inv.taxMode = a.tax_rate > 0 ? 'single' : 'none';
      if (!inv.taxName) inv.taxName = 'Tax';
    }
    if (a.due) inv.due = a.due;
    if (a.notes !== undefined) inv.notes = a.notes;
    const t = totals(inv);
    if (t.subtotal <= 0) throw new BookError('The lines add up to nothing.');
    return {
      recs: [{ kind: 'setting', id: INVOICES_KEY, json: JSON.stringify([inv, ...all]) }],
      said: `Made invoice ${inv.number} for ${inv.to.name}: ${money(t.total, inv.currency)}${t.tax > 0 ? ` including ${t.taxes.map((x) => `${x.label} ${money(x.amount, inv.currency)}`).join(' and ')}` : ', no tax'}. Open Tijori, Invoices, to see the PDF and send it.`,
    };
  }

  markInvoicePaid(a: { number: string; paid?: boolean }): { recs: Rec[]; said: string } {
    const all = this.setting<Invoice[]>(INVOICES_KEY, []);
    const hit = all.find((i) => i.number.toLowerCase() === a.number.trim().toLowerCase());
    if (!hit) throw new BookError(`No invoice has the number "${a.number}". Numbers: ${all.map((i) => i.number).join(', ') || 'none'}.`);
    const paid = a.paid !== false;
    const next = all.map((i) => {
      if (i !== hit) return i;
      const n: Invoice = { ...i, status: paid ? 'paid' : 'unpaid', updatedAt: new Date().toISOString() };
      if (paid) n.paidOn = today();
      else delete n.paidOn;
      return n;
    });
    return { recs: [{ kind: 'setting', id: INVOICES_KEY, json: JSON.stringify(next) }], said: `Invoice ${hit.number} is now marked ${paid ? 'paid' : 'unpaid'}.` };
  }
}
