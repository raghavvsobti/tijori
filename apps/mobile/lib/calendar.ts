import { addDays, addMonths, type IsoDate } from '@tijori/core';

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const two = (n: number) => String(n).padStart(2, '0');
export const isoOf = (y: number, m: number, d: number): IsoDate => `${y}-${two(m + 1)}-${two(d)}`;
export const isIso = (s: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const weekday = (d: IsoDate): number => new Date(`${d}T00:00:00Z`).getUTCDay();
const daysIn = (y: number, m: number): number => new Date(Date.UTC(y, m + 1, 0)).getUTCDate();

/** One month as weeks of seven, Sunday first. Days of other months are null. */
export function monthGrid(year: number, month: number): (IsoDate | null)[][] {
  if (!Number.isInteger(year) || year < 1 || !Number.isInteger(month) || month < 0 || month > 11) return [];
  const lead = weekday(isoOf(year, month, 1));
  const cells: (IsoDate | null)[] = [...Array<null>(lead).fill(null), ...Array.from({ length: daysIn(year, month) }, (_, i) => isoOf(year, month, i + 1))];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}

/** "Fri, 11 Dec 2026" for the field, "Friday, 11 December 2026" when `long`. */
export function niceDate(d: IsoDate, long = false): string {
  const day = Number(d.slice(8, 10));
  const m = MONTH_NAMES[Number(d.slice(5, 7)) - 1]!;
  const w = DAY_NAMES[weekday(d)]!;
  return long ? `${w}, ${day} ${m} ${d.slice(0, 4)}` : `${w.slice(0, 3)}, ${day} ${m.slice(0, 3)} ${d.slice(0, 4)}`;
}

/** Whether a day can be picked between the limits. */
export const allowed = (d: IsoDate, min?: IsoDate, max?: IsoDate): boolean => (!min || d >= min) && (!max || d <= max);

export interface Quick {
  label: string;
  date: IsoDate;
}

/** Shortcuts under the calendar: looking back when only past days are allowed, ahead when only future ones are, both otherwise. */
export function quickDates(today: IsoDate, min?: IsoDate, max?: IsoDate): Quick[] {
  const back = [
    { label: 'Today', date: today },
    { label: 'Yesterday', date: addDays(today, -1) },
    { label: 'A week ago', date: addDays(today, -7) },
    { label: 'A month ago', date: addMonths(today, -1) },
  ];
  const ahead = [
    { label: 'Today', date: today },
    { label: 'In a week', date: addDays(today, 7) },
    { label: 'In a month', date: addMonths(today, 1) },
    { label: 'In a year', date: addMonths(today, 12) },
  ];
  const pastOnly = !!max && max <= today;
  const futureOnly = !!min && min >= today;
  const list = pastOnly ? back : futureOnly ? ahead : [back[0]!, back[1]!, ahead[1]!, ahead[2]!];
  return list.filter((q) => allowed(q.date, min, max));
}

/** "14 Jun 2027": short, for lists. */
export const dayMonthYear = (d: IsoDate): string => `${Number(d.slice(8, 10))} ${MONTH_NAMES[Number(d.slice(5, 7)) - 1]!.slice(0, 3)} ${d.slice(0, 4)}`;

/** "in 3 days", "in 5 months", "in 1 year 2 months", or "today". */
export function timeUntil(from: IsoDate, to: IsoDate): string {
  const days = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000);
  if (days === 0) return 'today';
  const n = Math.abs(days);
  const part = (v: number, w: string) => `${v} ${w}${v === 1 ? '' : 's'}`;
  let text: string;
  if (n < 45) text = part(n, 'day');
  else {
    const months = Math.round(n / 30.44);
    text = months < 12 ? part(months, 'month') : [part(Math.floor(months / 12), 'year'), months % 12 ? part(months % 12, 'month') : ''].filter(Boolean).join(' ');
  }
  return days > 0 ? `in ${text}` : `${text} ago`;
}
