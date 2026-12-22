import { addDays, addMonths, type IsoDate } from '@tijori/core';
import { planReminders, type NotifySettings } from './notify-settings';

export interface RoutineReminder {
  id: string;
  at: string;
  title: string;
  text: string;
  /** Screen a tap opens. */
  link: string;
}

const dow = (d: IsoDate) => new Date(`${d}T00:00Z`).getUTCDay();

/**
 * Recaps and the daily broker sync, a week ahead (the app plans again each time it opens).
 * `syncedToday`: both brokers already synced today, so today's sync reminder is skipped.
 */
export function routineReminders(now: string, s: NotifySettings, o: { hasBrokers: boolean; syncedToday: boolean; hasHoldings?: boolean }): RoutineReminder[] {
  const today = now.slice(0, 10);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const future = (r: RoutineReminder) => r.at > now;
  const daily = days.map((d) => ({ id: `recap-day-${d}`, at: `${d}T21:00`, title: 'Your day in Tijori', text: 'What you spent today and what is due next.', link: `tijori://recap?period=day&at=${d}` }));
  const weekly = days
    .filter((d) => dow(d) === 0)
    .map((d) => ({ id: `recap-week-${d}`, at: `${d}T20:00`, title: 'Your week in Tijori', text: 'Spending this week, where it went, and what is coming.', link: `tijori://recap?period=week&at=${d}` }));
  const first = addMonths(`${today.slice(0, 7)}-01`, 1);
  const lastDay = addDays(first, -1);
  const monthly = [{ id: `recap-month-${first}`, at: `${first}T09:00`, title: 'Your month in Tijori', text: 'Last month at a glance: spent, earned, top categories.', link: `tijori://recap?period=month&at=${lastDay}` }];
  const sync = o.hasBrokers
    ? days
        .filter((d) => !(d === today && o.syncedToday))
        .map((d) => ({ id: `invest-sync-${d}`, at: `${d}T${s.investSyncAt}`, title: 'Sync Zerodha and Groww', text: 'Tap once. Groww syncs by itself and Zerodha opens its login.', link: 'tijori://invest-sync' }))
    : [];
  // Indian markets are shut on Saturday and Sunday, so there is nothing new to report.
  const report = o.hasHoldings
    ? days
        .filter((d) => dow(d) !== 0 && dow(d) !== 6)
        .map((d) => ({ id: `invest-report-${d}`, at: `${d}T${s.investReportAt}`, title: 'Your investments today', text: 'Tap to sync and see what moved, and what needs a look.', link: 'tijori://invest-report' }))
    : [];
  return [...planReminders(report, s, 'investReport'), ...planReminders(daily, s, 'daily'), ...planReminders(weekly, s, 'weekly'), ...planReminders(monthly, s, 'monthly'), ...planReminders(sync, s, 'investSync')].filter(future);
}
