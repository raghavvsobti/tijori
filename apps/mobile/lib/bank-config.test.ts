import { describe, expect, it } from 'vitest';
import { parseBankSms, type Account } from '@tijori/core';
import { anAccount } from '@tijori/test-kit';
import { accountForSender, applyFdMessage, configFor, fdMessageFor, profilesWithTemplates } from './bank-config';
import { findFields, learnTemplate } from './sms-template';

let n = 0;
const id = (p: string) => `${p}_${++n}`;
const liv: Account = anAccount({ id: 'liv', institution: 'Liv', currency: 'AED', smsSenders: ['Liv'] });
const sbi: Account = anAccount({ id: 'sbi', institution: 'SBI', currency: 'INR', smsSenders: ['SBIINB'] });

describe('per-bank config', () => {
  it('Liv knows its deposits are Goals; other banks use FD words', () => {
    expect(configFor({}, liv).fdWords).toContain('Goal');
    expect(configFor({}, sbi).fdWords).not.toContain('Goal');
    expect(configFor({ sbi: { fdWords: ['Kavach'], templates: [] } }, sbi).fdWords).toEqual(['Kavach']);
  });

  it('finds the account for a sender', () => {
    expect(accountForSender([liv, sbi], 'VM-SBIINB-S')?.id).toBe('sbi');
    expect(accountForSender([liv, sbi], 'HDFCBK')).toBeUndefined();
  });

  it('opening adds a deposit and moves the money out of the account', () => {
    const m = fdMessageFor(liv, configFor({}, liv), 'Your Goal "Japan" has been created with AED 10,000.00 at 4.25% p.a. It matures on 06 Dec 2027.')!;
    const r = applyFdMessage([], m, liv, '2026-12-06T20:10', id);
    expect(r.deposits[0]).toMatchObject({ bank: 'Liv', currency: 'AED', amountMinor: 1_000_000, ratePct: 4.25, startOn: '2026-12-06', termMonths: 12 });
    expect(r.entry).toMatchObject({ accountId: 'liv', kind: 'transfer', money: { minor: -1_000_000, currency: 'AED' } });
    expect(r.title).toMatch(/Deposit added/);
  });

  it('keeps the term and auto renewal the message gives, and says so when there is none', () => {
    const m = fdMessageFor(sbi, configFor({}, sbi), 'Your FD no. X7311 is booked for INR 50000 for a tenure of 15M 5D at 6.50%. Nomination Registered: Y, Auto Renewal: N')!;
    const r = applyFdMessage([], m, sbi, '2026-12-29T10:57', id);
    expect(r.deposits[0]).toMatchObject({ startOn: '2026-12-29', termMonths: 15, termDays: 5, autoRenew: false });
    expect(r.entry).toMatchObject({ kind: 'transfer', money: { minor: -5_000_000 } });
    expect(r.text).toMatch(/1 year 3 months 5 days/);
    expect(applyFdMessage([], { event: 'opened', amountMinor: 100 }, sbi, '2026-12-29T10:57', id).text).toMatch(/did not say how long/);
  });

  it('renewal updates it, maturity removes it and brings the money back', () => {
    const opened = applyFdMessage([], { event: 'opened', amountMinor: 50_000_000, ratePct: 7.25, maturesOn: '2027-12-06', ref: '4521' }, sbi, '2026-12-06T10:00', id).deposits;
    const renewed = applyFdMessage(opened, { event: 'renewed', ratePct: 7, maturesOn: '2028-12-06', ref: '4521' }, sbi, '2027-12-06T10:00', id);
    expect(renewed.deposits).toHaveLength(1);
    expect(renewed.deposits[0]).toMatchObject({ ratePct: 7, startOn: '2027-12-06', termMonths: 12 });
    expect(renewed.entry).toBeUndefined();
    const matured = applyFdMessage(renewed.deposits, { event: 'matured', amountMinor: 53_000_000, ref: '4521' }, sbi, '2028-12-06T10:00', id);
    expect(matured.deposits).toHaveLength(0);
    expect(matured.entry?.money.minor).toBe(53_000_000);
    // a renewal for a deposit Tijori never saw opens it
    expect(applyFdMessage([], { event: 'renewed', amountMinor: 100, ref: '9' }, sbi, '2026-12-06T10:00', id).deposits).toHaveLength(1);
  });

  it('a taught spend message is tried before the built-in reader', () => {
    const sample = 'Txn of AED 95.00 done on Card ending 4821 at ENOC 1042 on 27-Nov-26.';
    const t = { id: 't1', kind: 'spend' as const, sample, pattern: learnTemplate(sample, 'spend', findFields(sample, 'spend', 'ENOC 1042')) };
    const profiles = profilesWithTemplates([liv], { liv: { fdWords: [], templates: [t] } });
    expect(profiles[0]!.bank).toBe('Liv');
    const r = parseBankSms({ id: 'r', sender: 'Liv', body: 'Txn of AED 30.00 done on Card ending 4821 at Carrefour City on 06-Dec-26.', receivedAt: '2026-12-06T10:00' }, profiles);
    expect(r).toMatchObject({ type: 'transaction', merchant: 'Carrefour City', amount: { minor: 3_000 } });
    expect(profilesWithTemplates([liv], {})).toHaveLength(profilesWithTemplates([], {}).length + 1);
  });
});
