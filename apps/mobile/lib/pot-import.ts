import type { CurrencyCode, Entry } from '@tijori/core';

export interface StatementRow {
  date: string;
  details: string;
  description: string;
  minor: number;
  currency: string;
  balanceMinor: number;
  credit: boolean;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "09 Dec 2026" to "2026-12-09". Returns null for anything else. */
export function statementDate(text: string): string | null {
  const m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(text.trim());
  const mon = m ? MONTHS.indexOf(m[2]!.toLowerCase()) : -1;
  if (!m || mon < 0) return null;
  return `${m[3]}-${String(mon + 1).padStart(2, '0')}-${m[1]!.padStart(2, '0')}`;
}

const minorOf = (v: string | number | null | undefined) => (typeof v === 'number' ? Math.round(v * 100) : NaN);

/** Rows of a Liv statement: Date, Details, Description, Amount, Currency, Balance, Debit/Credit, Status. Failed rows are left out. */
export function parseStatement(rows: readonly (string | number | null)[][]): StatementRow[] {
  const head = rows.findIndex(
    (r) =>
      String(r[0] ?? '')
        .trim()
        .toLowerCase() === 'date',
  );
  if (head < 0) throw new Error('This does not look like a Liv statement');
  const out: StatementRow[] = [];
  for (const r of rows.slice(head + 1)) {
    const date = statementDate(String(r[0] ?? ''));
    const minor = minorOf(r[3]);
    const balanceMinor = minorOf(r[5]);
    if (!date || Number.isNaN(minor) || Number.isNaN(balanceMinor)) continue;
    if (String(r[7] ?? 'SUCCESS').toUpperCase() !== 'SUCCESS') continue;
    out.push({
      date,
      details: String(r[1] ?? ''),
      description: String(r[2] ?? ''),
      minor,
      currency: String(r[4] ?? ''),
      balanceMinor,
      credit: String(r[6] ?? '')
        .toLowerCase()
        .startsWith('c'),
    });
  }
  return out;
}

export interface ImportPlan {
  add: Entry[];
  /** Entries of the pot dated up to the last statement day. The statement replaces them. */
  remove: string[];
  from: string;
  to: string;
  /** Balance of the new entries alone, which must equal the statement's closing balance. */
  closingMinor: number;
  statementClosingMinor: number;
  interestMinor: number;
  needsInterestCategory: boolean;
}

const isInterest = (r: StatementRow) => r.credit && /interest|profit/i.test(`${r.details} ${r.description}`);

/** Replaces ledger entries; IDs must be unique across all accounts. */
export function applyEntryReplacement(
  store: { deleteEntry: (id: string) => void; saveEntry: (entry: Entry) => void },
  removeIds: readonly string[],
  add: readonly Entry[],
): void {
  const ids = new Set([...removeIds, ...add.map((e) => e.id)]);
  for (const id of ids) store.deleteEntry(id);
  for (const e of add) store.saveEntry(e);
}

/** Turns statement rows into pot entries with stable, pot-specific IDs for reimports. */
export function planImport(statement: readonly StatementRow[], existing: readonly Entry[], potId: string, interestCategoryId?: string): ImportPlan {
  if (!statement.length) throw new Error('The statement has no rows');
  const rows = [...statement].reverse(); // oldest first, as the file lists newest first
  const to = rows[rows.length - 1]!.date;
  const from = rows[0]!.date;
  const perDay = new Map<string, number>();
  const add: Entry[] = rows.map((r) => {
    const n = (perDay.get(r.date) ?? 0) + 1;
    perDay.set(r.date, n);
    const sign = r.credit ? 1 : -1;
    const base = { id: `potimp_${potId}_${r.date}_${n}`, accountId: potId, money: { minor: sign * r.minor, currency: r.currency as CurrencyCode }, source: 'statement' as const };
    const at = `${r.date}T${String(Math.min(9 + n, 23)).padStart(2, '0')}:00`;
    if (isInterest(r)) return { ...base, kind: 'income' as const, occurredAt: at, merchant: 'Interest', ...(interestCategoryId ? { categoryId: interestCategoryId } : {}) };
    return { ...base, kind: 'transfer' as const, occurredAt: at, merchant: r.credit ? 'Top up' : 'Withdrawal' };
  });
  const closingMinor = add.reduce((s, e) => s + e.money.minor, 0);
  return {
    add,
    remove: existing.filter((e) => e.accountId === potId && e.occurredAt.slice(0, 10) <= to).map((e) => e.id),
    from,
    to,
    closingMinor,
    statementClosingMinor: rows[rows.length - 1]!.balanceMinor,
    interestMinor: add.filter((e) => e.kind === 'income').reduce((s, e) => s + e.money.minor, 0),
    needsInterestCategory: !interestCategoryId && add.some((e) => e.kind === 'income'),
  };
}
