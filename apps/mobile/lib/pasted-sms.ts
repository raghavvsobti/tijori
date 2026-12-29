import { cardPayment, genericProfile, knownCategory, parseBankSms, suggestCategory, type Account, type BankProfile, type Category, type CategoryRule, type CurrencyCode, type Entry, type Money } from '@tijori/core';
import { foreignNote, inCurrency, type Candidate } from '@tijori/capture';
import { suggestWithRules, type CategoryKeywordRule } from './category-rules';
import { parseBankDate, readFdMessage, DEFAULT_FD_WORDS } from './fd-sms';

export interface PasteContext {
  accounts: readonly Account[];
  categories: readonly Category[];
  entries: readonly Entry[];
  /** Payments Tijori read and is still asking about. */
  waiting: readonly Candidate[];
  profiles: readonly BankProfile[];
  rules?: readonly CategoryRule[];
  keywordRules?: readonly CategoryKeywordRule[];
  rate?: (from: CurrencyCode, to: CurrencyCode) => number | null;
  /** Local time now, "YYYY-MM-DDTHH:MM". */
  now: string;
}

/** Messages that are not a plain spend or income. Tijori's own message reader knows what to do with each. */
export type SpecialKind = 'deposit' | 'card-bill' | 'cash';

export type PasteResult =
  | {
      type: 'filled';
      kind: 'expense' | 'income';
      account: Account;
      /** False when the message names no account Tijori has, so the first fitting one was taken. */
      sure: boolean;
      amountMinor: number;
      merchant?: string;
      categoryId?: string;
      /** The day in the message. Missing when it gives none. */
      date?: string;
      time?: string;
      /** Set when the amount was converted from another currency. */
      note?: string;
      /** Something in Tijori that looks like the same payment. */
      same?: { merchant?: string; date: string; waiting: boolean };
    }
  | { type: 'special'; kind: SpecialKind; account: Account; sender: string; at: string }
  | { type: 'none'; reason: 'code' | 'upcoming' | 'no-rate' | 'unreadable' };

const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const DATES = [/(?<!\d)\d{4}-\d{2}-\d{2}(?!\d)/g, /(?<![\d.,])\d{1,2}([-/.])\d{1,2}\1(?:\d{4}|\d{2})(?![\d])/g, new RegExp(String.raw`(?<!\d)\d{1,2}[- ]?(?:${MON})[a-z]*[- ,]{0,2}(?:\d{4}|\d{2})(?!\d)`, 'gi')];

const dayNumber = (day: string): number => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/** The day the payment was made: the latest day in the message that is not in the future and not over a year old. */
export function messageDate(body: string, today: string): string | undefined {
  const days: string[] = [];
  for (const rx of DATES) {
    for (const m of body.matchAll(rx)) {
      // "27Dec26" reads the same as "27-Dec-26".
      const day = parseBankDate(m[0].replace(/^(\d{1,2})[- ]?([a-z]{3})[a-z]*[- ,]*(\d{2,4})$/i, '$1-$2-$3'));
      if (!day || Number.isNaN(dayNumber(day)) || new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day) continue;
      if (day <= today && dayNumber(today) - dayNumber(day) <= 366) days.push(day);
    }
  }
  return days.sort().at(-1);
}

/** The time of day in the message, as HH:MM. */
export function messageTime(body: string): string | undefined {
  const m = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?(?:\s?([ap])\.?m\b)?(?![\d:])/i.exec(body);
  if (!m) return undefined;
  let h = Number(m[1]);
  if (m[3]?.toLowerCase() === 'p' && h < 12) h += 12;
  if (m[3]?.toLowerCase() === 'a' && h === 12) h = 0;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

/** The account a message is about. Its last digits decide, then the bank's name. */
export function accountIn(body: string, accounts: readonly Account[]): Account | undefined {
  const usable = accounts.filter((a) => a.kind !== 'cash' && a.kind !== 'pot');
  const digits = usable.filter((a) => a.last4 && new RegExp(String.raw`(?:[xX*•.]|\b(?:ending|ends|card|a\/c|ac|acct|account|no)\b[^\d\n]{0,16})\d{0,12}${a.last4}(?!\d)`, 'i').test(body));
  const card = /\bcredit\s*card\b/i.test(body);
  const prefer = (list: readonly Account[]) => list.find((a) => (a.kind === 'card') === card) ?? list[0];
  if (digits.length) return prefer(digits);
  const names = (a: Account) => [a.institution, a.institution.replace(/\s+bank$/i, '')].filter((n) => n.trim().length >= 3);
  return prefer(usable.filter((a) => names(a).some((n) => new RegExp(String.raw`(?<![a-z])${n.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![a-z])`, 'i').test(body))));
}

/** Reads a bank message the person pasted, for one the phone never gave to Tijori. Nothing is saved here. */
export function readPasted(text: string, ctx: PasteContext): PasteResult {
  const body = text.trim();
  const today = ctx.now.slice(0, 10);
  const named = accountIn(body, ctx.accounts);
  const others = ctx.accounts.filter((a) => a.kind !== 'cash' && a.kind !== 'pot');
  const read = (account: Account) => {
    // An account set up without SMS names still gets the general patterns.
    const sender = account.smsSenders[0] ?? 'PASTED';
    const profiles = account.smsSenders.length ? ctx.profiles : [genericProfile(account.institution, [sender], account.currency)];
    return parseBankSms({ id: 'pasted', sender, body, receivedAt: ctx.now }, profiles);
  };
  let account = named ?? others[0] ?? ctx.accounts[0];
  if (!account) return { type: 'none', reason: 'unreadable' };
  let parsed = read(account);
  // No account is named: one in the currency of the message is the better guess.
  if (!named && parsed.type === 'transaction' && parsed.amount.currency !== account.currency) {
    const currency = parsed.amount.currency;
    const fits = others.find((a) => a.currency === currency);
    if (fits) {
      account = fits;
      parsed = read(fits);
    }
  }

  const date = messageDate(body, today);
  const time = messageTime(body);
  const at = date && date !== today ? `${date}T${time ?? '12:00'}` : time && `${today}T${time}` <= ctx.now ? `${today}T${time}` : ctx.now;

  if (parsed.type === 'otp') return { type: 'none', reason: 'code' };
  if (parsed.type === 'upcoming') return { type: 'none', reason: 'upcoming' };
  const sender = account.smsSenders[0];
  if (sender) {
    // The dates in a deposit message are its start and end, so the message is taken as sent today.
    if (readFdMessage(body, DEFAULT_FD_WORDS, account.currency)) return { type: 'special', kind: 'deposit', account, sender, at: ctx.now };
    if (parsed.type === 'transaction' && !parsed.isRefund && cardPayment(body)) return { type: 'special', kind: 'card-bill', account, sender, at };
    if (parsed.type === 'transaction' && parsed.isAtm && ctx.accounts.some((a) => a.kind === 'cash' && a.currency === account.currency)) return { type: 'special', kind: 'cash', account, sender, at };
  }
  if (parsed.type !== 'transaction' || parsed.amount.minor === 0) return { type: 'none', reason: 'unreadable' };

  let amount: Money = parsed.amount;
  let note: string | undefined;
  if (amount.currency !== account.currency) {
    const own = inCurrency(amount, account.currency, ctx);
    if (!own) return { type: 'none', reason: 'no-rate' };
    note = foreignNote(amount);
    amount = own;
  }

  const kind = parsed.direction === 'debit' ? 'expense' : 'income';
  const minor = kind === 'expense' ? -amount.minor : amount.minor;
  const merchant = parsed.merchant;
  const usual = suggestCategory({ accountId: account.id, ...(merchant ? { merchant } : {}) }, [...(ctx.rules ?? [])], [...ctx.entries]).categoryId ?? (minor < 0 ? knownCategory(merchant) : undefined);
  const picked = suggestWithRules({ merchant, body, minor, suggested: usual }, ctx.keywordRules ?? [], ctx.categories);
  const categoryId = ctx.categories.some((c) => c.id === picked && c.kind === kind) ? picked : undefined;

  const day = date ?? today;
  // With no day in the message it may be a few days old.
  const reach = date ? 1 : 4;
  const id = account.id;
  const near = (x: { accountId: string; money: Money; occurredAt: string }) => x.accountId === id && x.money.minor === minor && Math.abs(dayNumber(x.occurredAt.slice(0, 10)) - dayNumber(day)) <= reach;
  const saved = ctx.entries.find((e) => near(e) && e.kind !== 'opening' && e.kind !== 'adjustment');
  const asked = saved ? undefined : ctx.waiting.find(near);
  const twin = saved ?? asked;

  return {
    type: 'filled',
    kind,
    account,
    sure: !!named,
    amountMinor: amount.minor,
    ...(merchant ? { merchant } : {}),
    ...(categoryId ? { categoryId } : {}),
    ...(date ? { date } : {}),
    ...(time ? { time } : {}),
    ...(note ? { note } : {}),
    ...(twin ? { same: { ...(twin.merchant ? { merchant: twin.merchant } : {}), date: twin.occurredAt.slice(0, 10), waiting: !!asked } } : {}),
  };
}
