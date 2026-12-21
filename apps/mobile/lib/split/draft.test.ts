import { describe, expect, it } from 'vitest';
import { applyBill, retarget, applyHabit, atFor, draftFromExpense, evaluate, evenPercents, friendPeople, itemsTotal, minorOf, newDraft, switchType, toInput, MULTI, type Draft, type DraftPerson } from './draft';
import type { SplitExpense } from './model';

const people: DraftPerson[] = [
  { key: 'a', name: 'You', isMe: true },
  { key: 'b', name: 'Ali', isMe: false },
  { key: 'c', name: 'Sara', isMe: false },
];
const base = (over: Partial<Draft> = {}): Draft => ({ ...newDraft(people, { currency: 'AED', date: '2026-12-21' }), title: 'Dinner', amountText: '90', ...over });

describe('minorOf', () => {
  it('reads amounts, empty and signs', () => {
    expect(minorOf('12.5', 'AED')).toBe(1250);
    expect(minorOf('', 'AED')).toBe(0);
    expect(minorOf('abc', 'AED')).toBeNull();
    expect(minorOf('-5', 'AED', true)).toBe(-500);
    expect(minorOf('+5', 'AED', true)).toBe(500);
    expect(minorOf('-5', 'AED')).toBeNull();
  });
});

describe('evaluate: equal', () => {
  it('splits evenly and is ready', () => {
    const ev = evaluate(base(), people);
    expect(ev.perPerson).toEqual({ a: 3000, b: 3000, c: 3000 });
    expect(ev.ready).toBe(true);
    expect(ev.paid).toBe('me');
  });
  it('leaves people out', () => {
    const ev = evaluate(base({ included: ['a', 'c'] }), people);
    expect(ev.perPerson).toEqual({ a: 4500, c: 4500 });
  });
  it('asks for an amount, a title and a person', () => {
    expect(evaluate(base({ amountText: '' }), people).error).toBe('Enter an amount above zero.');
    expect(evaluate(base({ amountText: 'x' }), people).error).toBe('Enter an amount like 95 or 1,250.50.');
    expect(evaluate(base({ title: ' ' }), people).error).toBe('Add a title.');
    expect(evaluate(base({ included: [] }), people).error).toBe('Pick at least one person.');
  });
});

describe('evaluate: exact and percent', () => {
  it('shows what is left to assign', () => {
    const ev = evaluate(base({ type: 'exact', exact: { a: '30', b: '20' } }), people);
    expect(ev.leftMinor).toBe(4000);
    expect(ev.ready).toBe(false);
    expect(ev.error).toBe('Amounts add up to 50.00, not 90.00.');
  });
  it('is ready when exact amounts add up', () => {
    const ev = evaluate(base({ type: 'exact', exact: { a: '30', b: '20', c: '40' } }), people);
    expect(ev.leftMinor).toBe(0);
    expect(ev.ready).toBe(true);
  });
  it('percent: left percent and a live preview', () => {
    const ev = evaluate(base({ type: 'percent', percent: { a: '50', b: '25' } }), people);
    expect(ev.leftPercent).toBe(25);
    expect(ev.perPerson.a).toBe(6000);
    expect(ev.ready).toBe(false);
    const ok = evaluate(base({ type: 'percent', percent: { a: '50', b: '25', c: '25' } }), people);
    expect(ok.ready).toBe(true);
    expect(ok.perPerson).toEqual({ a: 4500, b: 2250, c: 2250 });
  });
  it('catches a bad percent', () => {
    expect(evaluate(base({ type: 'percent', percent: { a: 'x', b: '50', c: '50' } }), people).error).toBe('Check the percent for You.');
  });
});

describe('evaluate: shares and adjust', () => {
  it('shares weigh people', () => {
    const ev = evaluate(base({ type: 'shares', shares: { a: '2', b: '1', c: '0' } }), people);
    expect(ev.perPerson).toEqual({ a: 6000, b: 3000, c: 0 });
    expect(ev.ready).toBe(true);
  });
  it('adjust adds and takes away', () => {
    const ev = evaluate(base({ type: 'adjust', adjust: { a: '+10', b: '-10' } }), people);
    expect(ev.perPerson).toEqual({ a: 4000, b: 2000, c: 3000 });
    expect(ev.ready).toBe(true);
  });
});

describe('evaluate: items', () => {
  const items: Draft['items'] = [
    { id: '1', name: 'Pizza', priceText: '60', who: ['a', 'b'] },
    { id: '2', name: 'Cola', priceText: '10', who: 'everyone' },
    { id: '3', name: 'Salad', priceText: '30', who: ['c'] },
  ];
  it('takes the total from the items, tax and tip, minus discount', () => {
    const d = base({ type: 'items', amountText: '', items, tax: '5', tip: '10', discount: '5' });
    expect(itemsTotal(d)).toBe(11000);
    const ev = evaluate(d, people);
    expect(ev.totalMinor).toBe(11000);
    expect(Object.values(ev.perPerson).reduce((a, v) => a + v, 0)).toBe(11000);
    expect(ev.ready).toBe(true);
  });
  it('wants a price and a person for each item', () => {
    expect(evaluate(base({ type: 'items', items: [{ id: '1', name: 'Pizza', priceText: '', who: 'everyone' }] }), people).error).toBe('Enter a price for Pizza.');
    expect(evaluate(base({ type: 'items', items: [{ id: '1', name: 'Pizza', priceText: '5', who: [] }] }), people).error).toBe('Pick who had Pizza.');
    expect(evaluate(base({ type: 'items', items: [] }), people).error).toBe('Add an item with a price.');
  });
});

describe('who paid', () => {
  it('one other person paid', () => {
    const ev = evaluate(base({ payer: 'b' }), people);
    expect(ev.paid).toEqual({ b: 9000 });
  });
  it('several payers must add up', () => {
    const d = base({ payer: MULTI, payers: { a: '50', b: '30' } });
    const ev = evaluate(d, people);
    expect(ev.paidLeftMinor).toBe(1000);
    expect(ev.ready).toBe(false);
    expect(ev.error).toBe('What was paid add up to 80.00, not 90.00.');
    const ok = evaluate({ ...d, payers: { a: '50', b: '40' } }, people);
    expect(ok.ready).toBe(true);
    expect(ok.paid).toEqual({ a: 5000, b: 4000 });
  });
});

describe('switchType', () => {
  it('carries today shares to exact and percent', () => {
    const d = base();
    const ex = switchType(d, people, 'exact');
    expect(ex.exact).toEqual({ a: '30.00', b: '30.00', c: '30.00' });
    expect(evaluate(ex, people).ready).toBe(true);
    const pc = switchType(d, people, 'percent');
    expect(pc.percent).toEqual({ a: '33.33', b: '33.33', c: '33.34' });
    expect(evaluate(pc, people).ready).toBe(true);
  });
  it('starts shares at one each and items with a blank row', () => {
    expect(switchType(base(), people, 'shares').shares).toEqual({ a: '1', b: '1', c: '1' });
    expect(switchType(base(), people, 'items').items).toHaveLength(1);
  });
  it('keeps the total when leaving items', () => {
    const d = switchType(base({ amountText: '' }), people, 'items');
    const filled = { ...d, items: [{ id: '1', name: 'Pizza', priceText: '40', who: 'everyone' as const }] };
    expect(switchType(filled, people, 'equal').amountText).toBe('40.00');
  });
});

describe('evenPercents', () => {
  it('adds up to 100', () => {
    expect(evenPercents(['a', 'b', 'c'])).toEqual({ a: '33.33', b: '33.33', c: '33.34' });
    expect(evenPercents(['a', 'b'])).toEqual({ a: '50', b: '50' });
    expect(evenPercents([])).toEqual({});
  });
});

describe('applyHabit', () => {
  it('uses the usual people and type', () => {
    const d = applyHabit(base(), people, { memberIds: ['a', 'b', 'zzz'], splitType: 'percent' });
    expect(d.included).toEqual(['a', 'b']);
    expect(d.type).toBe('percent');
    expect(d.percent).toEqual({ a: '50', b: '50' });
  });
  it('leaves the draft alone when nobody matches', () => {
    const d = base();
    expect(applyHabit(d, people, { memberIds: ['zzz'], splitType: 'equal' })).toBe(d);
  });
});

describe('toInput and edit round trip', () => {
  it('builds the bill', () => {
    const input = toInput(base({ payer: 'b' }), people, '2026-12-21T12:00');
    expect(input).toMatchObject({ title: 'Dinner', totalMinor: 9000, currency: 'AED', paid: { b: 9000 }, at: '2026-12-21T12:00' });
    expect(toInput(base({ title: '' }), people, 'x')).toBeNull();
  });
  it('turns a saved bill back into the same draft', () => {
    const e: SplitExpense = {
      id: 'e1',
      groupId: 'g',
      title: 'Brunch',
      currency: 'AED',
      totalMinor: 8000,
      paid: { b: 8000 },
      split: {
        type: 'items',
        items: [
          { name: 'Eggs', amountMinor: 5000, members: ['a', 'b'] },
          { name: 'Tea', amountMinor: 2000, members: 'everyone' },
        ],
        everyone: ['a', 'b', 'c'],
        taxMinor: 1000,
      },
      shares: {},
      at: '2026-12-20T09:00',
      createdBy: 'a',
      updatedAt: 1,
    };
    const d = draftFromExpense(e, people);
    expect(d.type).toBe('items');
    expect(d.payer).toBe('b');
    expect(d.tax).toBe('10.00');
    expect(d.date).toBe('2026-12-20');
    expect(evaluate(d, people).totalMinor).toBe(8000);
    const multi = draftFromExpense({ ...e, split: { type: 'equal', members: ['a', 'b'] }, paid: { a: 3000, b: 5000 } }, people);
    expect(multi.payer).toBe(MULTI);
    expect(evaluate(multi, people).ready).toBe(true);
    const adj = draftFromExpense({ ...e, split: { type: 'adjust', members: ['a', 'b'], adjustments: { a: 500, b: -500 } }, paid: { a: 8000 } }, people);
    expect(evaluate(adj, people).perPerson).toEqual({ a: 4500, b: 3500 });
  });
});

describe('helpers', () => {
  it('atFor keeps the time for today and uses noon for other days', () => {
    expect(atFor('2026-12-21', '2026-12-21T10:15')).toBe('2026-12-21T10:15');
    expect(atFor('2026-12-10', '2026-12-21T10:15')).toBe('2026-12-10T12:00');
  });
  it('friendPeople is you and them', () => {
    expect(friendPeople('Ali').map((p) => p.name)).toEqual(['You', 'Ali']);
  });
});

describe('applyBill and retarget', () => {
  it('turns a scanned bill into items', () => {
    const d = applyBill(
      base({ title: '', amountText: '' }),
      {
        items: [
          { name: 'Pizza', amountMinor: 4000 },
          { name: 'Cola', amountMinor: 1000 },
        ],
        taxMinor: 250,
        tipMinor: 500,
      },
      'Filli Cafe',
    );
    expect(d.type).toBe('items');
    expect(d.title).toBe('Filli Cafe');
    expect(d.tax).toBe('2.50');
    expect(d.discount).toBe('');
    const ev = evaluate(d, people);
    expect(ev.totalMinor).toBe(5750);
    expect(ev.ready).toBe(true);
  });
  it('keeps the draft when the scan found no lines', () => {
    const d = base();
    expect(applyBill(d, { items: [] })).toBe(d);
    expect(applyBill(base({ title: '' }), { items: [] }, 'Cafe').title).toBe('Cafe');
  });
  it('retarget keeps what was typed and resets who', () => {
    const d = retarget(base({ type: 'exact', included: ['a'], payer: 'b' }), people.slice(0, 2));
    expect(d.amountText).toBe('90');
    expect(d.type).toBe('equal');
    expect(d.included).toEqual(['a', 'b']);
    expect(d.payer).toBe('a');
  });
});
