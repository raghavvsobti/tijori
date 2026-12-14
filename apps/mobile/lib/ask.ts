import { formatMoney, isEarning, isSpending, type Category, type CurrencyCode, type Entry, type IsoDate } from '@tijori/core';

/** A plain answer to a question typed in Search, worked out on this phone from the person's own entries. */
export interface Answer {
  /** What was understood, like "Spent on Fuel · last month". */
  title: string;
  /** The headline, like "AED 310.00". */
  value: string;
  /** One line of colour: how many payments, the average, the shop. */
  detail: string;
  /** The entries behind the answer, newest first. */
  entries: Entry[];
}

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const pad = (n: number): string => String(n).padStart(2, '0');
const iso = (d: Date): IsoDate => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const at = (day: IsoDate, add = 0): Date => new Date(Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + add));
const monthSpan = (y: number, m: number): [IsoDate, IsoDate] => [iso(new Date(Date.UTC(y, m, 1))), iso(new Date(Date.UTC(y, m + 1, 0)))];

interface Period {
  from: IsoDate;
  to: IsoDate;
  label: string;
}

/** The dates a question talks about. This month when it names none. */
export function periodOf(q: string, today: IsoDate): Period {
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const monday = (offsetWeeks: number): Date => {
    const d = at(today);
    return at(today, -((d.getUTCDay() + 6) % 7) + offsetWeeks * 7);
  };
  const days = /(?:last|past) (\d{1,3}) days?/.exec(q);
  if (days) return { from: iso(at(today, 1 - Number(days[1]))), to: today, label: `last ${days[1]} days` };
  if (/\btoday\b/.test(q)) return { from: today, to: today, label: 'today' };
  if (/\byesterday\b/.test(q)) return { from: iso(at(today, -1)), to: iso(at(today, -1)), label: 'yesterday' };
  if (/\bthis week\b/.test(q)) return { from: iso(monday(0)), to: today, label: 'this week' };
  if (/\blast week\b/.test(q)) return { from: iso(monday(-1)), to: iso(new Date(monday(0).getTime() - 86_400_000)), label: 'last week' };
  if (/\blast month\b/.test(q)) {
    const [from, to] = monthSpan(y, m - 1);
    return { from, to, label: 'last month' };
  }
  if (/\bthis year\b/.test(q)) return { from: `${y}-01-01`, to: today, label: 'this year' };
  if (/\blast year\b/.test(q)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31`, label: 'last year' };
  if (/\b(all time|ever|so far|in total)\b/.test(q)) return { from: '0000-01-01', to: today, label: 'all time' };
  const named = MONTHS.findIndex((name) => new RegExp(`\\b(${name}|${name.slice(0, 3)})\\b`).test(q));
  if (named >= 0) {
    // A month still ahead this year means that month last year.
    const year = named > m ? y - 1 : y;
    const [from, to] = monthSpan(year, named);
    return { from, to: to > today ? today : to, label: `${MONTHS[named]![0]!.toUpperCase()}${MONTHS[named]!.slice(1)} ${year}` };
  }
  const [from] = monthSpan(y, m);
  return { from, to: today, label: 'this month' };
}

const ASKS = /\b(how much|how many|how often|spen[dt]|spending|paid|pay|cost|total|biggest|largest|highest|most expensive|average|per day|daily|earn(ed)?|income|salary|received|came in|times)\b/;

/**
 * Answers a question like "how much on fuel last month", "biggest spend this week" or "how many times at Starbucks".
 * Null when the words are not a question it knows, so plain search goes on as before.
 */
export function ask(question: string, entries: readonly Entry[], categories: readonly Category[], today: IsoDate): Answer | null {
  const q = ` ${question
    .toLowerCase()
    .replace(/[?.,!]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
  if (!ASKS.test(q)) return null;
  const period = periodOf(q, today);
  const income = /\b(earn(ed)?|income|salary|received|came in)\b/.test(q);
  const inDates = entries.filter((e) => e.occurredAt.slice(0, 10) >= period.from && e.occurredAt.slice(0, 10) <= period.to && (income ? isEarning(e) : isSpending(e)));

  // What it is about: a category by name, or a shop the person has paid before.
  const category = categories.find((c) => c.name.length > 2 && q.includes(` ${c.name.toLowerCase()} `));
  const shops = [...new Set(entries.map((e) => e.merchant?.trim()).filter((s): s is string => !!s))].sort((a, b) => b.length - a.length);
  const shop = category
    ? undefined
    : shops.find((s) => {
        const first = s
          .toLowerCase()
          .split(/[^a-z0-9]+/)
          .find((w) => w.length > 2);
        return q.includes(` ${s.toLowerCase()} `) || (!!first && q.includes(` ${first} `));
      });
  const shopKey = shop
    ?.toLowerCase()
    .split(/[^a-z0-9]+/)
    .find((w) => w.length > 2);
  const about = inDates.filter((e) => (category ? e.categoryId === category.id : shopKey ? (e.merchant ?? '').toLowerCase().includes(shopKey) : true));
  const subject = category ? ` on ${category.name}` : shop ? ` at ${shop}` : '';

  // One currency per answer: the one with the most matching entries.
  const counts = new Map<CurrencyCode, number>();
  for (const e of about) counts.set(e.money.currency, (counts.get(e.money.currency) ?? 0) + 1);
  const currency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const list = about.filter((e) => e.money.currency === currency).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
  const verb = income ? 'Received' : 'Spent';
  if (!currency || list.length === 0) return { title: `${verb}${subject} · ${period.label}`, value: 'Nothing', detail: 'No entries match in these dates.', entries: [] };

  const total = list.reduce((n, e) => n + Math.abs(e.money.minor), 0);
  const money = (minor: number): string => formatMoney({ minor, currency });
  const times = `${list.length} ${list.length === 1 ? 'payment' : 'payments'}`;

  if (/\b(biggest|largest|highest|most expensive)\b/.test(q)) {
    const top = [...list].sort((a, b) => Math.abs(b.money.minor) - Math.abs(a.money.minor))[0]!;
    return {
      title: `Biggest${income ? ' income' : ' spend'}${subject} · ${period.label}`,
      value: money(Math.abs(top.money.minor)),
      detail: `${top.merchant ?? 'No name'} on ${top.occurredAt.slice(8, 10)}/${top.occurredAt.slice(5, 7)}. ${times} in all.`,
      entries: [top],
    };
  }
  if (/\b(how many times|how often|times)\b/.test(q)) {
    return { title: `Times${subject} · ${period.label}`, value: String(list.length), detail: `${money(total)} in all, ${money(Math.round(total / list.length))} each time on average.`, entries: list };
  }
  if (/\b(average|per day|daily)\b/.test(q)) {
    const from = period.from < list[list.length - 1]!.occurredAt.slice(0, 10) && period.label !== 'all time' ? period.from : list[list.length - 1]!.occurredAt.slice(0, 10);
    const span = Math.max(1, Math.round((at(period.to).getTime() - at(from).getTime()) / 86_400_000) + 1);
    return { title: `Average a day${subject} · ${period.label}`, value: money(Math.round(total / span)), detail: `${money(total)} over ${span} ${span === 1 ? 'day' : 'days'}, ${times}.`, entries: list };
  }
  return {
    title: `${verb}${subject} · ${period.label}`,
    value: money(total),
    detail: list.length === 1 ? `1 payment, ${list[0]!.merchant ?? 'no name'}.` : `${times}, ${money(Math.round(total / list.length))} each on average.`,
    entries: list,
  };
}

/** Questions to show as examples, built from the person's own categories and shops. */
export function askExamples(entries: readonly Entry[], categories: readonly Category[]): string[] {
  const used = new Set(entries.map((e) => e.categoryId));
  const cat = categories.find((c) => c.kind === 'expense' && used.has(c.id))?.name.toLowerCase() ?? 'groceries';
  const shop = entries.find((e) => e.merchant && isSpending(e))?.merchant;
  return [`How much on ${cat} last month`, 'Biggest spend this week', ...(shop ? [`How many times at ${shop.split(' ')[0]}`] : []), 'Average per day this month'];
}
