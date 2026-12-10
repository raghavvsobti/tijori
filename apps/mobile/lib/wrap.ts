import { addDays, formatMoney, isEarning, isSpending, money, type Category, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';
import { shortDate } from './bills';
import { entryTitle } from './present';

export interface WrapSlide {
  key: string;
  eyebrow: string;
  big: string;
  line: string;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthTitle = (month: string): string => `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
export const shiftMonth = (month: string, by: number): string => {
  const d = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};

export interface WrapStats {
  spentMinor: number;
  prevSpentMinor: number;
  inMinor: number;
  count: number;
  top?: { name: string; minor: number; pct: number };
  biggest?: { title: string; minor: number; day: IsoDate };
  /** Days with no spending, up to today for the running month. */
  noSpendDays: number;
  longestRun: number;
  days: number;
}

/** One month in one currency, as numbers. Transfers and investments are not spending. `month` is "YYYY-MM". */
export function wrapStats(entries: readonly Entry[], categories: Category[], currency: CurrencyCode, month: string, today: IsoDate): WrapStats {
  const mine = entries.filter((e) => e.money.currency === currency);
  const inMonth = (e: Entry, m: string) => e.occurredAt.startsWith(m);
  const spends = mine.filter((e) => isSpending(e) && inMonth(e, month));
  const spentMinor = spends.reduce((s, e) => s - e.money.minor, 0);
  const prevSpentMinor = mine.filter((e) => isSpending(e) && inMonth(e, shiftMonth(month, -1))).reduce((s, e) => s - e.money.minor, 0);
  const inMinor = mine.filter((e) => isEarning(e) && inMonth(e, month)).reduce((s, e) => s + e.money.minor, 0);

  const byCat = new Map<string, number>();
  for (const e of spends) byCat.set(e.categoryId ?? '', (byCat.get(e.categoryId ?? '') ?? 0) - e.money.minor);
  const topCat = [...byCat.entries()].sort((a, b) => b[1] - a[1])[0];
  const big = [...spends].sort((a, b) => a.money.minor - b.money.minor)[0];

  const first = `${month}-01`;
  const lastOfMonth = addDays(`${shiftMonth(month, 1)}-01`, -1);
  const last = today < lastOfMonth ? today : lastOfMonth;
  const spendDays = new Set(spends.map((e) => e.occurredAt.slice(0, 10)));
  let noSpendDays = 0;
  let run = 0;
  let longestRun = 0;
  let days = 0;
  for (let d = first; d <= last; d = addDays(d, 1)) {
    days++;
    if (spendDays.has(d)) run = 0;
    else {
      noSpendDays++;
      run++;
      if (run > longestRun) longestRun = run;
    }
  }
  return {
    spentMinor,
    prevSpentMinor,
    inMinor,
    count: spends.length,
    ...(topCat && spentMinor ? { top: { name: categories.find((c) => c.id === topCat[0])?.name ?? 'Uncategorized', minor: topCat[1], pct: Math.round((topCat[1] / spentMinor) * 100) } } : {}),
    ...(big ? { biggest: { title: entryTitle(big, categories), minor: -big.money.minor, day: big.occurredAt.slice(0, 10) } } : {}),
    noSpendDays,
    longestRun,
    days: Math.max(0, days),
  };
}

/** The month as a short story: one card per fact. Cards with nothing to say are left out. */
export function wrapSlides(s: WrapStats, currency: CurrencyCode, month: string): WrapSlide[] {
  const fmt = (m: number) => formatMoney(money(m, currency));
  const out: WrapSlide[] = [{ key: 'cover', eyebrow: `${currency} · month wrap`, big: monthTitle(month), line: s.count ? `${s.count} payment${s.count === 1 ? '' : 's'} went through your tijori.` : 'A quiet month. Nothing spent yet.' }];
  if (!s.count) return out;
  const diff = s.prevSpentMinor ? Math.round(((s.spentMinor - s.prevSpentMinor) / s.prevSpentMinor) * 100) : null;
  out.push({
    key: 'spent',
    eyebrow: 'You spent',
    big: fmt(s.spentMinor),
    line: diff === null ? 'Your first full month here.' : diff === 0 ? 'The same as the month before.' : `${Math.abs(diff)}% ${diff < 0 ? 'less' : 'more'} than the month before.`,
  });
  if (s.top) out.push({ key: 'top', eyebrow: 'Most of it went to', big: s.top.name, line: `${fmt(s.top.minor)}, which is ${s.top.pct}% of your spending.` });
  if (s.biggest) out.push({ key: 'biggest', eyebrow: 'Biggest single payment', big: fmt(s.biggest.minor), line: `${s.biggest.title}, on ${shortDate(s.biggest.day)}.` });
  out.push({
    key: 'quiet',
    eyebrow: 'Days you spent nothing',
    big: `${s.noSpendDays} of ${s.days}`,
    line: s.longestRun > 1 ? `Your longest run was ${s.longestRun} days in a row.` : s.noSpendDays ? 'One at a time counts too.' : 'Money went out every day.',
  });
  if (s.inMinor) {
    const kept = s.inMinor - s.spentMinor;
    out.push(
      kept >= 0
        ? { key: 'kept', eyebrow: 'You kept', big: fmt(kept), line: `${Math.round((kept / s.inMinor) * 100)}% of the ${fmt(s.inMinor)} that came in.` }
        : { key: 'kept', eyebrow: 'You spent more than came in', big: fmt(-kept), line: `${fmt(s.inMinor)} came in, ${fmt(s.spentMinor)} went out.` },
    );
  }
  return out;
}
