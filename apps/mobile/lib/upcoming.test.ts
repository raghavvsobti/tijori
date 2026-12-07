import { describe, expect, it } from 'vitest';
import type { Account } from '@tijori/core';
import { markPaid, type Bill } from './bills';
import type { Deposit, Sip } from './investments';
import { groupUpcoming, premiumRows, upcomingRows, upcomingTotals, type UpcomingRow } from './upcoming';

const today = '2026-12-07';
const dewa: Bill = { id: 'b1', name: 'DEWA', currency: 'AED', amountMinor: 45_000, varies: true, dueOn: '2026-10-15', repeat: 'monthly', remindDays: 3, payments: [] };
const card: Account = { id: 'c1', profileId: 'me', currency: 'AED', kind: 'card', institution: 'ENBD', last4: '4321', smsSenders: [] };
const sip: Sip = { id: 's1', name: 'Nifty 50', currency: 'INR', monthlyMinor: 1_000_000, day: 10, startOn: '2025-01-10', investedMinor: 0 };
const fd: Deposit = { id: 'f1', bank: 'HDFC', kind: 'FD', type: 'NRE', currency: 'INR', amountMinor: 50_000_000, ratePct: 7.25, startOn: '2025-12-14', termMonths: 12, autoRenew: false, remindDays: 7 };
const premium: UpcomingRow = { id: 'ins-1', on: '2026-12-25', name: 'Health cover', tag: 'Insurance', meta: 'Yearly', amountMinor: 250_000, currency: 'AED', direction: 'out' };

describe('upcoming', () => {
  const rows = upcomingRows({ bills: [dewa], cards: [{ account: card, outstandingMinor: 120_000 }], cardSettings: { c1: { statementDay: 20, dueDay: 15 } }, deposits: [fd], sips: [sip], extra: [premium] }, today);

  it('lists bills (overdue first), card dues, SIPs, FD maturities and extra rows by date', () => {
    expect(rows.map((r) => [r.on, r.tag, r.name])).toEqual([
      ['2026-11-15', 'Bill', 'DEWA'],
      ['2026-12-10', 'SIP', 'Nifty 50'],
      ['2026-12-14', 'FD', 'HDFC FD'],
      ['2026-12-15', 'Bill', 'DEWA'],
      ['2026-12-15', 'Card', 'ENBD ••4321'],
      ['2026-12-25', 'Insurance', 'Health cover'],
    ]);
    expect(rows[0]!.overdue).toBe(true);
    expect(rows[4]!.amountMinor).toBe(120_000);
  });

  it('repeats a SIP that falls twice in a longer window', () => {
    expect(upcomingRows({ sips: [sip] }, today, 40).map((r) => r.on)).toEqual(['2026-12-10', '2027-01-10']);
  });

  it('leaves out paid cycles and things past the window', () => {
    const paid = markPaid(markPaid(dewa, '2026-11-15', '2026-11-15', 45_000), '2026-12-15', '2026-12-06', 45_000);
    const r = upcomingRows({ bills: [paid], deposits: [{ ...fd, startOn: '2026-06-01' }] }, today);
    // Both DEWA cycles are paid, the January one is past the 30 days, and the FD matures in June.
    expect(r).toEqual([]);
  });

  it('turns insurance premiums into rows', () => {
    expect(premiumRows([{ id: 'p1', on: '2026-12-20', title: 'Premium · Term plan', meta: 'In 13 days', kind: 'insurance', amount: { minor: 1_500_000, currency: 'INR' } }])).toEqual([
      { id: 'ins-p1-2026-12-20', on: '2026-12-20', name: 'Term plan', tag: 'Insurance', meta: 'Premium', currency: 'INR', direction: 'out', amountMinor: 1_500_000 },
    ]);
  });

  it('totals money going out and coming in per currency', () => {
    const t = upcomingTotals(rows);
    expect(t.count).toBe(6);
    expect(t.out).toEqual({ AED: 45_000 * 2 + 120_000 + 250_000, INR: 1_000_000 });
    expect(t.in.INR).toBeGreaterThan(50_000_000);
  });

  it('groups by day with weekday and a relative label', () => {
    const g = groupUpcoming(rows, today);
    expect(g.map((d) => [d.on, d.weekday, d.day, d.label, d.rows.length])).toEqual([
      ['2026-11-15', 'Sun', 15, 'Overdue', 1],
      ['2026-12-10', 'Thu', 10, 'In 3 days', 1],
      ['2026-12-14', 'Mon', 14, 'In 7 days', 1],
      ['2026-12-15', 'Tue', 15, 'In 8 days', 2],
      ['2026-12-25', 'Fri', 25, 'In 18 days', 1],
    ]);
  });
});
