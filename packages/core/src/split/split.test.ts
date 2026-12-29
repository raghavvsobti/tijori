import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  balanceBetween,
  netBalances,
  paidError,
  pairwiseDebts,
  settlePlans,
  shareByWeights,
  shareOf,
  simplifyDebts,
  splitShares,
  yourPart,
  type ShareMap,
  type SplitLedgerExpense,
  type SplitLedgerPayment,
  type SplitSpec,
  type SplitTransfer,
} from './split';

const sum = (m: ShareMap) => Object.values(m).reduce((a, v) => a + v, 0);
const ok = (total: number, spec: SplitSpec): ShareMap => {
  const r = splitShares(total, spec);
  if (!r.ok) throw new Error(r.error);
  expect(sum(r.shares)).toBe(total);
  return r.shares;
};
const err = (total: number, spec: SplitSpec): string => {
  const r = splitShares(total, spec);
  if (r.ok) throw new Error('expected an error');
  return r.error;
};

describe('shareByWeights', () => {
  it('never loses or makes a unit', () => {
    expect(shareByWeights(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(shareByWeights(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
    expect(shareByWeights(0, [1, 2])).toEqual([0, 0]);
    expect(shareByWeights(5, [0, 1, 0, 1])).toEqual([0, 3, 0, 2]);
  });
  it('refuses bad weights', () => {
    expect(() => shareByWeights(10, [0, 0])).toThrow();
    expect(() => shareByWeights(10, [1, -1])).toThrow();
    expect(() => shareByWeights(10, [])).toThrow();
  });
  it('adds back to the total for any input', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e9, max: 1e9 }), fc.array(fc.integer({ min: 0, max: 1000 }), { minLength: 1, maxLength: 12 }), (total, ws) => {
        fc.pre(ws.some((w) => w > 0));
        const parts = shareByWeights(total, ws);
        expect(parts.reduce((a, p) => a + p, 0)).toBe(total);
        ws.forEach((w, i) => w === 0 && expect(parts[i]).toBe(0));
      }),
    );
  });
});

describe('splitShares', () => {
  it('equal: 100 three ways gives the extra unit to the first person', () => {
    expect(ok(100, { type: 'equal', members: ['a', 'b', 'c'] })).toEqual({ a: 34, b: 33, c: 33 });
    expect(ok(1, { type: 'equal', members: ['a', 'b', 'c'] })).toEqual({ a: 1, b: 0, c: 0 });
    expect(ok(10000, { type: 'equal', members: ['a', 'a', 'b'] })).toEqual({ a: 5000, b: 5000 });
    expect(err(100, { type: 'equal', members: [] })).toBe('Pick at least one person.');
  });

  it('rejects a bad total', () => {
    expect(err(0, { type: 'equal', members: ['a'] })).toBe('Enter an amount above zero.');
    expect(err(1.5, { type: 'equal', members: ['a'] })).toBe('Enter an amount above zero.');
  });

  it('exact: must add up to the bill', () => {
    expect(ok(1000, { type: 'exact', amounts: { a: 700, b: 300 } })).toEqual({ a: 700, b: 300 });
    expect(err(1000, { type: 'exact', amounts: { a: 700, b: 200 } })).toBe('Amounts add up to 9.00, not 10.00.');
    expect(err(1000, { type: 'exact', amounts: { a: 1100, b: -100 } })).toBe('Each amount must be zero or more.');
    expect(err(1000, { type: 'exact', amounts: {} })).toBe('Pick at least one person.');
  });

  it('percent: decimals that sum to 100', () => {
    expect(ok(10000, { type: 'percent', percents: { a: 33.33, b: 33.33, c: 33.34 } })).toEqual({ a: 3333, b: 3333, c: 3334 });
    expect(ok(100, { type: 'percent', percents: { a: 33.33, b: 33.33, c: 33.34 } })).toEqual({ a: 33, b: 33, c: 34 });
    expect(ok(999, { type: 'percent', percents: { a: 12.5, b: 87.5, c: 0 } })).toEqual({ a: 125, b: 874, c: 0 });
    expect(err(100, { type: 'percent', percents: { a: 50, b: 49.9 } })).toBe('Percents add up to 99.9, not 100.');
    expect(err(100, { type: 'percent', percents: { a: 150, b: -50 } })).toBe('Each percent must be zero or more.');
    expect(err(100, { type: 'percent', percents: {} })).toBe('Pick at least one person.');
  });

  it('shares: weights', () => {
    expect(ok(1000, { type: 'shares', shares: { a: 2, b: 1, c: 1 } })).toEqual({ a: 500, b: 250, c: 250 });
    expect(ok(100, { type: 'shares', shares: { a: 1, b: 1, c: 1 } })).toEqual({ a: 34, b: 33, c: 33 });
    expect(ok(101, { type: 'shares', shares: { a: 1.5, b: 0.5, c: 0 } })).toEqual({ a: 76, b: 25, c: 0 });
    expect(err(100, { type: 'shares', shares: { a: 0 } })).toBe('Give at least one person a share.');
    expect(err(100, { type: 'shares', shares: { a: -1, b: 2 } })).toBe('Each share must be zero or more.');
  });

  it('adjust: equal plus or minus', () => {
    // 100.00 bill, a pays 10.00 more for a dessert, c 5.00 less: rest 95.00 split 3 ways.
    const s = ok(10000, { type: 'adjust', members: ['a', 'b', 'c'], adjustments: { a: 1000, c: -500 } });
    expect(s).toEqual({ a: 3167 + 1000, b: 3167, c: 3166 - 500 });
    // a person only in the changes is added to the split
    expect(Object.keys(ok(300, { type: 'adjust', members: ['a'], adjustments: { b: 100 } }))).toEqual(['a', 'b']);
    expect(err(100, { type: 'adjust', members: ['a'], adjustments: { a: 200 } })).toBe('The changes are more than the bill.');
    expect(err(100, { type: 'adjust', members: ['a', 'b'], adjustments: { a: -80, b: 80 } })).toBe('A change makes someone pay less than zero.');
    expect(err(100, { type: 'adjust', members: [], adjustments: {} })).toBe('Pick at least one person.');
    expect(err(100, { type: 'adjust', members: ['a'], adjustments: { a: 0.5 } })).toBe('Each change must be a whole amount.');
  });

  it('items: tax, tip and discount spread by item totals, with an everyone item', () => {
    // a: burger 40, b: pasta 20, nachos 30 for everyone (a, b, c). Tax 9, tip 6, discount 5.
    const total = 4000 + 2000 + 3000 + 900 + 600 - 500;
    const s = ok(total, {
      type: 'items',
      everyone: ['a', 'b', 'c'],
      items: [
        { name: 'Burger', amountMinor: 4000, members: ['a'] },
        { name: 'Pasta', amountMinor: 2000, members: ['b'] },
        { name: 'Nachos', amountMinor: 3000, members: 'everyone' },
      ],
      taxMinor: 900,
      tipMinor: 600,
      discountMinor: 500,
    });
    // Item totals: a 5000, b 3000, c 1000 (of 9000). Extras 1000 spread 5:3:1.
    expect(s).toEqual({ a: 5000 + 556, b: 3000 + 333, c: 1000 + 111 });
  });

  it('items: rounding with uneven items still sums exactly', () => {
    const s = ok(1001 + 99, { type: 'items', everyone: ['a', 'b', 'c'], items: [{ name: 'Tea', amountMinor: 1001, members: 'everyone' }], tipMinor: 99 });
    expect(s).toEqual({ a: 334 + 33, b: 334 + 33, c: 333 + 33 });
  });

  it('items: someone not in everyone can still have an item; free items spread extras evenly', () => {
    expect(ok(150, { type: 'items', everyone: ['a'], items: [{ name: 'x', amountMinor: 100, members: ['d'] }], taxMinor: 50 })).toEqual({ a: 0, d: 150 });
    expect(ok(30, { type: 'items', everyone: ['a', 'b'], items: [{ name: 'free', amountMinor: 0, members: 'everyone' }], tipMinor: 30 })).toEqual({ a: 15, b: 15 });
  });

  it('items: clear errors', () => {
    const base = { type: 'items' as const, everyone: ['a'] };
    expect(err(100, { ...base, items: [] })).toBe('Add at least one item.');
    expect(err(100, { ...base, items: [{ name: 'Tea', amountMinor: 90, members: 'everyone' }] })).toBe('Items, tax and tip come to 0.90, not 1.00.');
    expect(err(100, { ...base, items: [{ name: 'Tea', amountMinor: -1, members: 'everyone' }] })).toBe('Enter a price for Tea.');
    expect(err(100, { ...base, items: [{ name: '', amountMinor: 100, members: [] }] })).toBe('Pick who had each item.');
    expect(err(100, { ...base, items: [{ name: 'Tea', amountMinor: 100, members: 'everyone' }], taxMinor: -1 })).toBe('Tax, tip and discount must be zero or more.');
    // A discount never pushes anyone below zero: it is spread by item totals.
    const d = ok(5, {
      type: 'items',
      everyone: ['a', 'b'],
      items: [
        { name: 'A', amountMinor: 100, members: ['a'] },
        { name: 'B', amountMinor: 10, members: ['b'] },
      ],
      discountMinor: 105,
    });
    expect(Object.values(d).every((v) => v >= 0)).toBe(true);
  });

  it('equal, shares and percent always add up, for any bill', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e9 }), fc.integer({ min: 1, max: 15 }), (total, n) => {
        const ids = Array.from({ length: n }, (_, i) => `m${i}`);
        const eq = ok(total, { type: 'equal', members: ids });
        const vals = Object.values(eq);
        expect(Math.max(...vals) - Math.min(...vals)).toBeLessThanOrEqual(1);
        ok(total, { type: 'shares', shares: Object.fromEntries(ids.map((id, i) => [id, i + 1])) });
      }),
    );
  });
});

describe('paidError', () => {
  it('checks who paid', () => {
    expect(paidError(150, { a: 100, b: 50 })).toBeNull();
    expect(paidError(150, { a: 100 })).toBe('Paid amounts add up to 1.00, not 1.50.');
    expect(paidError(150, {})).toBe('Pick who paid.');
    expect(paidError(150, { a: 200, b: -50 })).toBe('Each paid amount must be zero or more.');
  });
});

const exp = (id: string, totalMinor: number, paid: ShareMap, shares: ShareMap, currency: 'AED' | 'INR' | 'USD' = 'AED'): SplitLedgerExpense => ({ id, currency, totalMinor, paid, shares });
const pay = (from: string, to: string, amountMinor: number, currency: 'AED' | 'INR' | 'USD' = 'AED'): SplitLedgerPayment => ({ id: `p-${from}-${to}-${amountMinor}`, currency, from, to, amountMinor });

/** Applies payments to nets and checks every balance ends at zero. */
function clears(net: ShareMap, transfers: readonly SplitTransfer[]): boolean {
  const left = { ...net };
  for (const t of transfers) {
    left[t.from] = (left[t.from] ?? 0) + t.amountMinor;
    left[t.to] = (left[t.to] ?? 0) - t.amountMinor;
  }
  return Object.values(left).every((v) => v === 0);
}

describe('balances', () => {
  it('multiple payers: paid by A 100 and B 50, shared by three', () => {
    const e = exp('e1', 15000, { a: 10000, b: 5000 }, { a: 5000, b: 5000, c: 5000 });
    expect(netBalances([e], [])).toEqual({ AED: { a: 5000, b: 0, c: -5000 } });
    expect(pairwiseDebts([e], [])).toEqual([{ from: 'c', to: 'a', currency: 'AED', amountMinor: 5000 }]);
  });

  it('multiple payers where several people owe several payers', () => {
    const e = exp('e1', 9000, { a: 6000, b: 3000 }, { a: 1000, b: 1000, c: 3500, d: 3500 });
    const d = pairwiseDebts([e], []);
    const net = netBalances([e], []).AED!;
    expect(clears(net, d)).toBe(true);
  });

  it('a payment settles a debt to zero', () => {
    const e = exp('e1', 3000, { a: 3000 }, { a: 1000, b: 1000, c: 1000 });
    const p = [pay('b', 'a', 1000), pay('c', 'a', 1000)];
    expect(netBalances([e], p)).toEqual({ AED: { a: 0, b: 0, c: 0 } });
    expect(pairwiseDebts([e], p)).toEqual([]);
    expect(settlePlans([e], p)).toEqual([]);
  });

  it('keeps currencies apart', () => {
    const plans = settlePlans([exp('e1', 1000, { a: 1000 }, { a: 500, b: 500 }, 'AED'), exp('e2', 2000, { b: 2000 }, { a: 1000, b: 1000 }, 'INR')], []);
    expect(plans.map((p) => [p.currency, p.simplified])).toEqual([
      ['AED', [{ from: 'b', to: 'a', currency: 'AED', amountMinor: 500 }]],
      ['INR', [{ from: 'a', to: 'b', currency: 'INR', amountMinor: 1000 }]],
    ]);
  });

  it('pairwise nets two ways between the same people', () => {
    const d = pairwiseDebts([exp('e1', 1000, { a: 1000 }, { a: 500, b: 500 }), exp('e2', 600, { b: 600 }, { a: 300, b: 300 })], []);
    expect(d).toEqual([{ from: 'b', to: 'a', currency: 'AED', amountMinor: 200 }]);
    expect(balanceBetween(d, 'a', 'b')).toEqual({ AED: 200 });
    expect(balanceBetween(d, 'b', 'a')).toEqual({ AED: -200 });
    expect(balanceBetween(d, 'a', 'z')).toEqual({});
  });

  it('a payment larger than the debt flips who owes', () => {
    const d = pairwiseDebts([exp('e1', 1000, { a: 1000 }, { a: 500, b: 500 })], [pay('b', 'a', 800)]);
    expect(d).toEqual([{ from: 'a', to: 'b', currency: 'AED', amountMinor: 300 }]);
  });
});

describe('smart settle', () => {
  it('a chain of debts becomes one payment', () => {
    // a owes b 10, b owes c 10: a pays c directly.
    const es = [exp('e1', 2000, { b: 2000 }, { a: 1000, b: 1000 }), exp('e2', 2000, { c: 2000 }, { b: 1000, c: 1000 })];
    const [plan] = settlePlans(es, []);
    expect(plan!.detailed).toHaveLength(2);
    expect(plan!.simplified).toEqual([{ from: 'a', to: 'c', currency: 'AED', amountMinor: 1000 }]);
    expect(plan!.saved).toBe(1);
  });

  it('pairs exact matches first', () => {
    const t = simplifyDebts({ a: -500, b: -300, c: 300, d: 500 }, 'AED');
    expect(t).toEqual([
      { from: 'a', to: 'd', currency: 'AED', amountMinor: 500 },
      { from: 'b', to: 'c', currency: 'AED', amountMinor: 300 },
    ]);
  });

  it('finds groups that settle among themselves', () => {
    // Biggest pays biggest would need 4 payments here. {a, c, d} and {b, e} need 3.
    const t = simplifyDebts({ a: -700, b: -600, e: 600, c: 400, d: 300 }, 'AED');
    expect(t).toHaveLength(3);
    // No two amounts match: {a, b, x} and {c, d, y}, 4 payments and not 5.
    const u = simplifyDebts({ a: -100, b: -400, x: 500, c: -250, d: -350, y: 600 }, 'AED');
    expect(u).toHaveLength(4);
    expect(u.reduce((s, p) => s + p.amountMinor, 0)).toBe(1100);
  });

  it('keeps all money and clears every balance, never more payments than people minus one, never more than detailed', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
    const expense = fc.record({
      total: fc.integer({ min: 1, max: 500000 }),
      payer: fc.constantFrom(...ids),
      second: fc.option(fc.constantFrom(...ids), { nil: undefined }),
      members: fc.subarray(ids, { minLength: 1 }),
    });
    fc.assert(
      fc.property(fc.array(expense, { minLength: 1, maxLength: 12 }), fc.array(fc.tuple(fc.constantFrom(...ids), fc.constantFrom(...ids), fc.integer({ min: 1, max: 10000 })), { maxLength: 4 }), (list, pays) => {
        const es = list.map((x, i) => {
          const shares = (splitShares(x.total, { type: 'equal', members: x.members }) as { shares: ShareMap }).shares;
          const paid: ShareMap = {};
          if (x.second && x.second !== x.payer) {
            const half = Math.floor(x.total / 2);
            paid[x.payer] = x.total - half;
            paid[x.second] = half;
          } else paid[x.payer] = x.total;
          return exp(`e${i}`, x.total, paid, shares);
        });
        const ps = pays.filter(([f, t]) => f !== t).map(([f, t, v]) => pay(f, t, v));
        const net = netBalances(es, ps).AED!;
        expect(Object.values(net).reduce((a, v) => a + v, 0)).toBe(0);
        for (const plan of settlePlans(es, ps)) {
          expect(clears(plan.net, plan.simplified)).toBe(true);
          expect(clears(plan.net, plan.detailed)).toBe(true);
          const people = Object.values(plan.net).filter((v) => v !== 0).length;
          expect(plan.simplified.length).toBeLessThanOrEqual(Math.max(0, people - 1));
          expect(plan.simplified.length).toBeLessThanOrEqual(plan.detailed.length);
          expect(plan.saved).toBe(plan.detailed.length - plan.simplified.length);
          // total flow: what debtors pay equals what creditors get
          const owed = Object.values(plan.net)
            .filter((v) => v > 0)
            .reduce((a, v) => a + v, 0);
          expect(plan.simplified.reduce((a, t) => a + t.amountMinor, 0)).toBe(owed);
          expect(plan.simplified.every((t) => t.amountMinor > 0 && t.from !== t.to)).toBe(true);
        }
      }),
    );
  });
});

describe('your share', () => {
  it('splits a card spend into your part and money lent', () => {
    const e = exp('e1', 9000, { me: 9000 }, { me: 3000, b: 3000, c: 3000 });
    expect(shareOf(e, 'me')).toEqual({ minor: -3000, currency: 'AED' });
    expect(shareOf(e, 'zz')).toEqual({ minor: 0, currency: 'AED' });
    expect(yourPart(e, 'me')).toEqual({ spent: { minor: -3000, currency: 'AED' }, lent: { minor: 6000, currency: 'AED' } });
    expect(yourPart(e, 'b')).toEqual({ spent: { minor: -3000, currency: 'AED' }, lent: { minor: 0, currency: 'AED' } });
  });
});
