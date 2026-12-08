import { describe, expect, it } from 'vitest';
import { anAccount, anEntry, aRawMessage } from '@tijori/test-kit';
import { money } from '@tijori/core';
import { applyEdit, editOf, equalShares, initials, sourceMessage, splitError, splitPeople } from './entry-detail';

const aed = anAccount({ id: 'enbd' });
const cash = anAccount({ id: 'cash', kind: 'cash', institution: 'Cash wallet' });
const inr = anAccount({ id: 'hdfc', currency: 'INR' });
const accounts = [aed, cash, inr];
const bill = anEntry({ id: 'e1', accountId: 'enbd', amount: -14230, merchant: 'Carrefour', categoryId: 'groceries', occurredAt: '2026-12-07T13:42', source: 'sms', rawMessageId: 'raw_9' });
const now = '2026-12-07T14:00';

describe('sourceMessage', () => {
  it('finds the message by id, or nothing', () => {
    const m = aRawMessage({ id: 'raw_9', body: 'Purchase of AED 142.30' });
    expect(sourceMessage(bill, [aRawMessage(), m])).toBe(m);
    expect(sourceMessage(bill, [])).toBeUndefined();
    expect(sourceMessage(anEntry(), [m])).toBeUndefined();
  });
});

describe('splitting', () => {
  it('shares equally with you, you keep the odd fils', () => {
    expect(equalShares(money(-14230, 'AED'), 1).map((m) => m.minor)).toEqual([7115]);
    expect(equalShares(money(-10000, 'AED'), 2).map((m) => m.minor)).toEqual([3333, 3333]);
    expect(equalShares(money(-10000, 'AED'), 0)).toEqual([]);
    expect(equalShares(money(-10000, 'INR'), 1)[0]!.currency).toBe('INR');
  });
  it('checks names, amounts and the total', () => {
    const total = money(-10000, 'AED');
    expect(splitError(total, [])).toBe('Add a person to split with');
    expect(splitError(total, [{ name: ' ', minor: 10 }])).toBe('Add a name for each person');
    expect(splitError(total, [{ name: 'Sara', minor: 0 }])).toBe('Enter a share for each person');
    expect(splitError(total, [{ name: 'Sara', minor: NaN }])).toBe('Enter a share for each person');
    expect(
      splitError(total, [
        { name: 'Sara', minor: 6000 },
        { name: 'Omar', minor: 4001 },
      ]),
    ).toBe('Shares add up to more than the bill');
    expect(
      splitError(total, [
        { name: 'Sara', minor: 6000 },
        { name: 'Omar', minor: 4000 },
      ]),
    ).toBeNull();
  });
  it('makes "they owe me" records named after the bill', () => {
    let n = 0;
    const people = splitPeople(bill, [{ name: ' Sara Khan ', minor: 7115 }], (p) => `${p}_${++n}`);
    expect(people).toEqual([{ id: 'iou_1', name: 'Sara Khan', direction: 'give', money: { minor: 7115, currency: 'AED' }, payments: [], note: 'Carrefour' }]);
    const plain = splitPeople(anEntry({ amount: -500 }), [{ name: 'Omar', minor: 250 }], () => 'x');
    expect(plain[0]).not.toHaveProperty('note');
    expect(initials('sara  khan ali')).toBe('SK');
    expect(initials('')).toBe('');
  });
});

describe('applyEdit', () => {
  it('starts from the entry', () => {
    expect(editOf(bill)).toEqual({ merchant: 'Carrefour', note: '', categoryId: 'groceries', accountId: 'enbd', when: '2026-12-07 13:42' });
    expect(editOf(anEntry({ accountId: 'x' }))).not.toHaveProperty('categoryId');
  });
  it('saves merchant, note, category, account and time, keeping amount and source', () => {
    const r = applyEdit(bill, { merchant: ' Carrefour City ', note: ' dinner ', categoryId: 'dining', accountId: 'cash', when: '2026-12-06T9:05' }, accounts, now);
    expect(r).toEqual({ entry: { ...bill, merchant: 'Carrefour City', note: 'dinner', categoryId: 'dining', accountId: 'cash', occurredAt: '2026-12-06T09:05' } });
  });
  it('clears empty merchant, note and category', () => {
    const r = applyEdit({ ...bill, note: 'x' }, { merchant: ' ', note: '', accountId: 'enbd', when: '2026-12-07 13:42' }, accounts, now);
    expect('entry' in r && r.entry).toEqual({ id: 'e1', accountId: 'enbd', kind: 'expense', money: bill.money, occurredAt: '2026-12-07T13:42', source: 'sms', rawMessageId: 'raw_9' });
  });
  it('rejects bad times, future times and wrong accounts', () => {
    const base = editOf(bill);
    expect(applyEdit(bill, { ...base, when: '7 Dec' }, accounts, now)).toEqual({ error: 'Date and time as YYYY-MM-DD HH:mm' });
    expect(applyEdit(bill, { ...base, when: '2026-02-30 10:00' }, accounts, now)).toEqual({ error: 'Date and time as YYYY-MM-DD HH:mm' });
    expect(applyEdit(bill, { ...base, when: '2026-12-07 24:00' }, accounts, now)).toEqual({ error: 'Date and time as YYYY-MM-DD HH:mm' });
    expect(applyEdit(bill, { ...base, when: '2026-12-07 14:01' }, accounts, now)).toEqual({ error: 'Time can’t be in the future' });
    expect(applyEdit(bill, { ...base, accountId: 'gone' }, accounts, now)).toEqual({ error: 'Pick an account' });
    expect(applyEdit(bill, { ...base, accountId: 'hdfc' }, accounts, now)).toEqual({ error: 'Pick an account in AED' });
  });
});
