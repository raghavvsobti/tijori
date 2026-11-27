import type { Money } from '../money/money';
import type { Entry, IsoDate } from './types';
import { daysBetween } from './time';

export interface StatementLine {
  id: string;
  date: IsoDate;
  amount: Money;
  description: string;
}

export interface AuditResult {
  matched: { lineId: string; entryId: string }[];
  missingInApp: StatementLine[];
  amountDiffers: { lineId: string; entryId: string; statement: Money; app: Money }[];
  matchedPct: number;
}

const DATE_TOLERANCE_DAYS = 2;

/**
 * Match each statement line to one entry: exact amount within ±2 days first.
 * A line with no exact match but an entry on the same day from the same merchant word = amount differs.
 */
export function auditStatement(lines: readonly StatementLine[], entries: readonly Entry[]): AuditResult {
  const used = new Set<string>();
  const near = (l: StatementLine, e: Entry) => Math.abs(daysBetween(l.date, e.occurredAt.slice(0, 10))) <= DATE_TOLERANCE_DAYS;
  const result: AuditResult = { matched: [], missingInApp: [], amountDiffers: [], matchedPct: 0 };

  for (const l of lines) {
    const exact = entries.find((e) => !used.has(e.id) && e.money.currency === l.amount.currency && e.money.minor === l.amount.minor && near(l, e));
    if (exact) {
      used.add(exact.id);
      result.matched.push({ lineId: l.id, entryId: exact.id });
      continue;
    }
    const word = l.description.split(/\s+/)[0]?.toUpperCase() ?? '';
    const similar = entries.find((e) => !used.has(e.id) && near(l, e) && !!word && e.merchant?.toUpperCase().includes(word));
    if (similar) {
      used.add(similar.id);
      result.amountDiffers.push({ lineId: l.id, entryId: similar.id, statement: l.amount, app: similar.money });
      continue;
    }
    result.missingInApp.push(l);
  }
  result.matchedPct = lines.length ? Math.round((result.matched.length / lines.length) * 100) : 100;
  return result;
}
