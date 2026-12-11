import { balanceOf, formatMoney, type Account, type CurrencyCode, type Entry } from '@tijori/core';
import { billsDueThisMonth, safeToSpend, spentOn } from './safe-spend';
import { budgetRows, budgetTotal, todayIso } from './plans';
import type { Bill } from './bills';
import type { Budget } from './persisted';
import { cardDueDate, outstandingOf, utilisation, type CardSettings } from './cards';
import { shortDate } from './bills';
import { fxRate, per10g } from './market';
import type { MetalRates } from './metals';

/**
 * What the phone's home-screen widgets show, worked out in the app and handed to Android as ready-made words.
 * The widgets cannot run the app's sums themselves, so they show the numbers from the last time the app ran.
 */
export interface WidgetData {
  /** HH:mm the numbers were worked out. */
  at: string;
  today: { spent: string; count: number; safe?: string; perDay?: string; over?: boolean };
  cards: { available: string; owed: string; hasLimit: boolean; due?: string; list: { name: string; available: string; owed: string; color: string }[] };
  rates: { aedInr?: string; goldDubai?: string; goldChandigarh?: string; silverChandigarh?: string };
}

/** The currency most accounts use, cards aside; AED when nothing else stands out. */
export function mainCurrency(accounts: readonly Account[]): CurrencyCode {
  const n = new Map<CurrencyCode, number>();
  for (const a of accounts) if (a.kind !== 'card') n.set(a.currency, (n.get(a.currency) ?? 0) + 1);
  return [...n.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? accounts[0]?.currency ?? 'AED';
}

const fmt = (minor: number, currency: CurrencyCode) => formatMoney({ minor, currency });
const major = (n: number | null, currency: CurrencyCode) => (n === null ? undefined : fmt(Math.round(n * 100), currency));

export function widgetData(input: {
  accounts: readonly Account[];
  entries: readonly Entry[];
  budgets: readonly Budget[];
  bills: readonly Bill[];
  cards: CardSettings;
  rates: MetalRates | null;
  /** Card colours from card-look, by account id. */
  colors?: Record<string, string>;
  now: Date;
  asOf: string;
}): WidgetData {
  const { accounts, entries, now } = input;
  const today = todayIso(now);
  const cur = mainCurrency(accounts);
  const spentToday = spentOn(entries, cur, today);
  const count = entries.filter((e) => e.kind === 'expense' && e.money.currency === cur && e.occurredAt.slice(0, 10) === today).length;
  const total = budgetTotal(budgetRows(input.budgets, entries, cur, now));
  const safe = total.limit ? safeToSpend(total.limit, total.spent, spentToday, billsDueThisMonth(input.bills, cur, today), today) : null;

  const cardAccounts = accounts.filter((a) => a.kind === 'card');
  const cardCur = cardAccounts.find((a) => a.currency === cur)?.currency ?? cardAccounts[0]?.currency ?? cur;
  let owed = 0;
  let available = 0;
  let hasLimit = false;
  let due: string | null = null;
  const list = cardAccounts
    .filter((a) => a.currency === cardCur)
    .map((a) => {
      const o = outstandingOf(balanceOf(a.id, a.currency, entries, input.asOf).minor);
      const s = input.cards[a.id] ?? {};
      const use = utilisation(o, s.limitMinor);
      owed += o;
      if (use) {
        hasLimit = true;
        available += use.availableMinor;
      }
      const d = cardDueDate(s, today);
      if (d && o > 0 && (!due || d < due)) due = d;
      return { name: a.last4 ? `${a.institution} ••${a.last4}` : a.institution, available: use ? fmt(use.availableMinor, a.currency) : 'No limit', owed: fmt(o, a.currency), color: input.colors?.[a.id] ?? '#1E2A4A' };
    });

  const inr = fxRate(input.rates, 'AED', 'INR');
  return {
    at: now.toTimeString().slice(0, 5),
    today: {
      spent: fmt(spentToday, cur),
      count,
      ...(safe ? { safe: fmt(safe.todayMinor, cur), perDay: fmt(safe.perDayMinor, cur), over: safe.over } : {}),
    },
    cards: { available: fmt(available, cardCur), owed: fmt(owed, cardCur), hasLimit, ...(due ? { due: shortDate(due) } : {}), list },
    rates: {
      ...(inr ? { aedInr: `1 AED = Rs ${inr.toFixed(2)}` } : {}),
      ...(major(per10g(input.rates, 'Gold', 'dubai'), 'AED') ? { goldDubai: major(per10g(input.rates, 'Gold', 'dubai'), 'AED')! } : {}),
      ...(major(per10g(input.rates, 'Gold', 'chandigarh'), 'INR') ? { goldChandigarh: major(per10g(input.rates, 'Gold', 'chandigarh'), 'INR')! } : {}),
      ...(major(per10g(input.rates, 'Silver', 'chandigarh', 0.999), 'INR') ? { silverChandigarh: major(per10g(input.rates, 'Silver', 'chandigarh', 0.999), 'INR')! } : {}),
    },
  };
}
