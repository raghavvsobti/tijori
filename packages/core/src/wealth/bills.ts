import type { IsoDate } from '../ledger/types';
import { addDays, daysInMonth } from '../ledger/time';

export interface BillSchedule {
  /** 1–31; clamps to the last day of shorter months. */
  dueDay: number;
  remindDaysBefore: number;
}

const dueIn = (year: number, month: number, day: number): IsoDate =>
  `${year}-${String(month).padStart(2, '0')}-${String(Math.min(day, daysInMonth(year, month))).padStart(2, '0')}`;

export function nextDue(bill: BillSchedule, today: IsoDate): IsoDate {
  const [y, m] = today.split('-').map(Number) as [number, number];
  const thisMonth = dueIn(y, m, bill.dueDay);
  if (thisMonth >= today) return thisMonth;
  return m === 12 ? dueIn(y + 1, 1, bill.dueDay) : dueIn(y, m + 1, bill.dueDay);
}

export const reminderDate = (bill: BillSchedule, today: IsoDate): IsoDate => addDays(nextDue(bill, today), -bill.remindDaysBefore);
