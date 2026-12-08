import { isEarning, isSpending, type Entry, type IsoDate } from '@tijori/core';
import { transferText, type BankDetail } from './report';

export interface Flow {
  earned: number;
  spent: number;
  transfersIn: number;
  transfersOut: number;
  count: number;
}

/** What one account took in and paid out between two dates, both included. */
export function flowOf(entries: readonly Entry[], accountId: string, from: IsoDate, to: IsoDate): Flow {
  const f: Flow = { earned: 0, spent: 0, transfersIn: 0, transfersOut: 0, count: 0 };
  for (const e of entries) {
    if (e.accountId !== accountId) continue;
    const d = e.occurredAt.slice(0, 10);
    if (d < from || d > to) continue;
    if (e.kind === 'opening') continue;
    f.count += 1;
    if (isEarning(e)) f.earned += e.money.minor;
    else if (isSpending(e)) f.spent += -e.money.minor;
    else if (e.kind === 'transfer') {
      if (e.money.minor >= 0) f.transfersIn += e.money.minor;
      else f.transfersOut += -e.money.minor;
    }
  }
  return f;
}

export interface DetailLine {
  label: string;
  value: string;
}

/** The lines a person reads out or sends when someone asks for account details. Empty ones are left out. */
export function detailLines(a: { institution: string; currency: string; last4?: string | undefined; smsSenders: readonly string[] }, d: BankDetail): DetailLine[] {
  const lines: DetailLine[] = [];
  const add = (label: string, value: string | undefined) => value && lines.push({ label, value });
  add('Account holder', d.holder);
  add('Bank', a.institution);
  add('Branch', d.branch);
  add('Account number', d.number ?? (a.last4 ? `••${a.last4}` : undefined));
  add('IBAN', d.iban);
  add('IFSC', d.ifsc);
  add('SWIFT / BIC', d.swift);
  add('Currency', a.currency);
  return lines;
}

export { transferText };
