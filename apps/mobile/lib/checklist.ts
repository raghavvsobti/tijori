/** The short list that gets a new user from an empty app to a working one, and keeps the backup fresh after that. */

export const CHECKLIST_HIDE_KEY = 'checklistHiddenAt';

export interface CheckItem {
  id: 'entry' | 'budget' | 'tour' | 'backup';
  title: string;
  line: string;
  href: string;
  done: boolean;
}

export interface CheckInput {
  entryCount: number;
  budgetCount: number;
  tourSeen: boolean;
  /** ISO time of the last backup, or empty. */
  lastBackupAt: string;
  now: Date;
}

const DAY = 86_400_000;

export function daysSince(iso: string, now: Date): number | null {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? null : Math.max(0, Math.floor((now.getTime() - t) / DAY));
}

export function checklist({ entryCount, budgetCount, tourSeen, lastBackupAt, now }: CheckInput): CheckItem[] {
  const age = daysSince(lastBackupAt, now);
  // A backup of an empty app is worth nothing, so it only asks once there is something to lose.
  const backupDone = entryCount < 5 || (age !== null && age <= 30);
  return [
    { id: 'entry', title: 'Save your first entry', line: 'Let a bank SMS come in, or add one by hand.', href: '/add-log', done: entryCount > 0 },
    { id: 'budget', title: 'Set a budget', line: 'One tap from the amounts Tijori suggests.', href: '/budgets', done: budgetCount > 0 },
    { id: 'tour', title: 'Take the tour', line: 'One minute, ten cards.', href: '/tour', done: tourSeen },
    {
      id: 'backup',
      title: 'Back up your data',
      line: age === null ? 'No backup yet. Your data lives only on this phone.' : `Last backup ${age === 0 ? 'today' : `${age} day${age === 1 ? '' : 's'} ago`}.`,
      href: '/backup',
      done: backupDone,
    },
  ];
}

/** Show the card while something is left to do, unless it was hidden in the last 30 days. */
export function showChecklist(items: readonly CheckItem[], hiddenAt: string, now: Date): boolean {
  if (items.every((i) => i.done)) return false;
  const hidden = daysSince(hiddenAt, now);
  return hidden === null || hidden >= 30;
}
