/** Which alerts the user wants, and when Tijori keeps quiet. Kept as JSON in settings. */
export const NOTIFY_SETTINGS_KEY = 'notifySettings';

export type AlertKind = 'detected' | 'budget' | 'bills' | 'fdSip' | 'daily' | 'weekly' | 'monthly' | 'investSync' | 'investReport';

export interface NotifySettings {
  detected: boolean;
  /** Money received rings like a cash register, a cash deposit sounds like an ATM counting notes. */
  creditSound: boolean;
  /** Money going out plays a soft two-note chime. */
  debitSound: boolean;
  /** A locked phone shows no amounts or shop names. */
  privateAlerts: boolean;
  budget: boolean;
  bills: boolean;
  /** How many days before a bill or premium is due. */
  billsDaysBefore: number;
  fdSip: boolean;
  /** Recap of the day at 21:00. */
  daily: boolean;
  /** Recap of the week, Sunday 20:00. */
  weekly: boolean;
  /** Recap of last month, on the 1st at 9:00. */
  monthly: boolean;
  /** Reminder to sync Zerodha and Groww, every day at `investSyncAt`. */
  investSync: boolean;
  investSyncAt: string;
  /** The daily investment report, every day at `investReportAt`. It syncs first when you open it. */
  investReport: boolean;
  investReportAt: string;
  quiet: { on: boolean; from: string; to: string };
}

export const DEFAULT_NOTIFY: NotifySettings = {
  detected: true,
  creditSound: true,
  debitSound: true,
  privateAlerts: false,
  budget: true,
  bills: true,
  billsDaysBefore: 3,
  fdSip: true,
  daily: true,
  weekly: true,
  monthly: true,
  investSync: true,
  investSyncAt: '13:30',
  investReport: true,
  investReportAt: '19:00',
  quiet: { on: false, from: '23:00', to: '07:00' },
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (t: string): boolean => HHMM.test(t);

/** Stored settings merged over the defaults, so a key added later never reads as off. Bad times fall back. */
export function withDefaults(raw: Partial<NotifySettings> | null | undefined): NotifySettings {
  const r = raw ?? {};
  const q = { ...DEFAULT_NOTIFY.quiet, ...(r.quiet ?? {}) };
  return {
    ...DEFAULT_NOTIFY,
    ...r,
    investSyncAt: r.investSyncAt && isTime(r.investSyncAt) ? r.investSyncAt : DEFAULT_NOTIFY.investSyncAt,
    investReportAt: r.investReportAt && isTime(r.investReportAt) ? r.investReportAt : DEFAULT_NOTIFY.investReportAt,
    quiet: { on: !!q.on, from: isTime(q.from) ? q.from : DEFAULT_NOTIFY.quiet.from, to: isTime(q.to) ? q.to : DEFAULT_NOTIFY.quiet.to },
  };
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** True when a local `YYYY-MM-DDTHH:mm` (or bare HH:mm) falls in quiet hours. The window may cross midnight; from == to means none. */
export function inQuietHours(s: NotifySettings, at: string): boolean {
  if (!s.quiet.on) return false;
  const now = minutes(at.length > 5 ? at.slice(11, 16) : at);
  const from = minutes(s.quiet.from);
  const to = minutes(s.quiet.to);
  if (from === to) return false;
  return from < to ? now >= from && now < to : now >= from || now < to;
}

/** Whether to post an alert of this kind now. Off kinds never alert. In quiet hours only urgent ones do;
 *  the rest stay in the app (a detected payment still waits in Review) without a sound. */
export function shouldAlert(kind: AlertKind, s: NotifySettings, at: string, urgent = false): boolean {
  if (!s[kind]) return false;
  return urgent || !inQuietHours(s, at);
}

/** Milliseconds from `at` until quiet hours next start or end, for re-checking at the boundary. Null when quiet hours are off. */
export function msToQuietChange(s: NotifySettings, at: string): number | null {
  if (!s.quiet.on || s.quiet.from === s.quiet.to) return null;
  const now = minutes(at.slice(11, 16));
  const ahead = (m: number) => ((m - now + 1440) % 1440 || 1440) * 60_000;
  return Math.min(ahead(minutes(s.quiet.from)), ahead(minutes(s.quiet.to)));
}

/** A reminder time moved out of quiet hours to the moment they end (same day, or the next morning). */
export function afterQuiet(s: NotifySettings, at: string): string {
  if (!inQuietHours(s, at)) return at;
  const day = at.slice(0, 10);
  const now = minutes(at.slice(11, 16));
  if (now < minutes(s.quiet.to)) return `${day}T${s.quiet.to}`;
  const d = new Date(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10)) + 1);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${s.quiet.to}`;
}

/** Scheduled reminders after the user's choices: dropped when their kind is off, moved out of quiet hours otherwise.
 *  For lib/reminder-sync.tsx: `planReminders(remindersFor(...), settings, 'fdSip')`. */
export function planReminders<R extends { at: string }>(plan: readonly R[], s: NotifySettings, kind: AlertKind): R[] {
  if (!s[kind]) return [];
  return plan.map((r) => ({ ...r, at: afterQuiet(s, r.at) }));
}
