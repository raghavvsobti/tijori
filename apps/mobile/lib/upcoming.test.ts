import { describe, expect, it } from 'vitest';
import { money, type Account } from '@tijori/core';
import type { Person } from './persisted';
import { markPaid, type Bill } from './bills';
import type { Deposit, Sip } from './investments';
import { allHorizon, groupUpcoming, paginate, premiumRows, upcomingRows, upcomingTotals, type UpcomingRow } from './upcoming';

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

describe('view all', () => {
  const far: Deposit = { ...fd, id: 'f2', startOn: '2026-12-01', termMonths: 36 };
  it('looks a year ahead at least, and as far as a deposit runs', () => {
    expect(allHorizon({}, today)).toBe(365);
    expect(allHorizon({ deposits: [far] }, today)).toBeGreaterThan(1000);
    expect(allHorizon({ deposits: [{ ...far, termMonths: 600 }] }, today)).toBe(1825);
  });
  it('lists every instalment and the far maturity, nearest first', () => {
    const days = allHorizon({ deposits: [far] }, today);
    const all = upcomingRows({ sips: [sip], deposits: [far] }, today, days);
    const dates = all.map((r) => r.on);
    expect([...dates].sort()).toEqual(dates);
    expect(all.filter((r) => r.tag === 'SIP').length).toBeGreaterThan(30);
    expect(all.some((r) => r.tag === 'FD' && r.on > '2029-11-30')).toBe(true);
  });
  it('pages the rows and keeps the page in range', () => {
    const list = Array.from({ length: 45 }, (_, i) => i);
    expect(paginate(list, 0)).toMatchObject({ page: 0, pages: 3 });
    expect(paginate(list, 2).items).toHaveLength(5);
    expect(paginate(list, 9).page).toBe(2);
    expect(paginate(list, -1).page).toBe(0);
    expect(paginate([], 0)).toEqual({ items: [], page: 0, pages: 1 });
    expect(paginate(list, 0, Infinity).items).toHaveLength(45);
  });

  it('lists Give & Take dues with the same rows the home screen shows', () => {
    const lent: Person = { id: 'p1', name: 'Asha', direction: 'give', money: money(50_000, 'AED'), payments: [money(10_000, 'AED')], dueOn: '2026-12-12' };
    const owed: Person = { id: 'p2', name: 'Ravi', direction: 'take', money: money(20_000, 'AED'), payments: [], dueOn: '2026-12-01' };
    const settled: Person = { id: 'p3', name: 'Neha', direction: 'give', money: money(5_000, 'AED'), payments: [money(5_000, 'AED')], dueOn: '2026-12-10' };
    const out = upcomingRows({ people: [lent, owed, settled] }, today);
    expect(out.map((r) => r.id)).toEqual(['person-p2-2026-12-01', 'person-p1-2026-12-12']);
    expect(out[0]).toMatchObject({ tag: 'Take', direction: 'out', overdue: true, amountMinor: 20_000 });
    expect(out[1]).toMatchObject({ tag: 'Give', direction: 'in', amountMinor: 40_000, name: 'Asha pays you back' });
  });
});
