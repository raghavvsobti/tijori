import type { IsoDate, IsoDateTime } from './types';

/** Parse as UTC so results never depend on the machine's time zone. */
const toMs = (at: IsoDateTime | IsoDate): number => Date.parse(at.length === 10 ? `${at}T00:00Z` : `${at}Z`);

export const minutesBetween = (a: IsoDateTime, b: IsoDateTime): number => (toMs(b) - toMs(a)) / 60_000;
export const daysBetween = (a: IsoDate, b: IsoDate): number => Math.round((toMs(b) - toMs(a)) / 86_400_000);

export function addDays(d: IsoDate, n: number): IsoDate {
  return new Date(toMs(d) + n * 86_400_000).toISOString().slice(0, 10);
}

export function addMonths(d: IsoDate, n: number): IsoDate {
  const [y, m, day] = d.split('-').map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  return `${ny}-${String(nm).padStart(2, '0')}-${String(Math.min(day, daysInMonth(ny, nm))).padStart(2, '0')}`;
}

export const daysInMonth = (year: number, month: number): number => new Date(Date.UTC(year, month, 0)).getUTCDate();
export const monthOf = (d: IsoDate | IsoDateTime): string => d.slice(0, 7);
