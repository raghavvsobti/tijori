// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SEEDS } from '@tijori/test-kit';
import { sqliteStorage } from '@tijori/db';
import { openNodeDb } from '@tijori/db/node';
import type { AppStorage } from '@tijori/capture';
import { AppStateProvider, useAppState, type InjectResult } from './app-state';
import { budgetRows } from './plans';
import { writeJson, readJson, BUDGETS_KEY, type Budget } from './persisted';

const ENOC_SMS = 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.';
const CARREFOUR_SMS = 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.';
const OTP_SMS = 'Your OTP for transaction of AED 95.00 is 482913. Do not share.';

type Api = ReturnType<typeof useAppState>;

/** Drives the same data layer the app shell's screens call into, the way the e2e flows (E2E-01
 *  … 05, 10) drive it through taps. Exercising `app-state.tsx` directly here means a regression in
 *  the pipeline wiring fails in milliseconds, same reasoning as `pipeline.test.ts` for the capture
 *  package itself; the screens on top are then just rendering what this already proves correct. */
function setup(storage?: AppStorage) {
  let api!: Api;
  const view = render(
    <AppStateProvider {...(storage ? { storage } : {})}>
      <Probe onReady={(v) => (api = v)} />
    </AppStateProvider>,
  );
  return {
    unmount: view.unmount,
    get: () => api,
    act: (fn: (a: Api) => void) => act(() => fn(api)),
  };
}

function Probe({ onReady }: { onReady: (v: Api) => void }) {
  onReady(useAppState());
  return null;
}

describe('app-state', () => {
  it('a card bill paid is a transfer with an alert that opens Credit cards', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    let outcome!: InjectResult;
    h.act((a) => {
      outcome = a.injectSms('ENBD', 'AED 2,019.87 has been deducted from your account 012XXX93XXX01 towards payment of your Credit Card ending 2119.', '2026-12-11T14:42');
    });
    expect(outcome.outcome).toBe('saved');
    expect(outcome.notice).toMatchObject({ title: 'Card bill paid: AED 2,019.87', link: '/cards' });
    expect(h.get().candidates).toHaveLength(0);
  });

  it('E2E-02: an SMS becomes a pending candidate, then a saved, categorized expense', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    let outcome!: InjectResult;
    h.act((a) => {
      outcome = a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05');
    });
    expect(outcome.outcome).toBe('candidate');
    expect(h.get().candidates).toHaveLength(1);
    const candidate = h.get().candidates[0]!;
    expect(candidate.merchant).toBe('ENOC 1042');
    expect(candidate.suggestedCategoryId).toBe('fuel'); // history: the seed's prior ENOC purchase

    h.act((a) => a.confirmCandidate(candidate.id, 'fuel', false));
    expect(h.get().candidates).toHaveLength(0);
    const saved = h
      .get()
      .store.entries()
      .find((e) => e.id !== 'seed-prior-enoc' && e.merchant === 'ENOC 1042');
    expect(saved?.categoryId).toBe('fuel');
    expect(saved?.money.minor).toBe(-9_500);
  });

  it('E2E-03: "always use" adds a rule that auto-saves the next matching SMS', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    h.act((a) => a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05'));
    const candidate = h.get().candidates[0]!;
    h.act((a) => a.confirmCandidate(candidate.id, 'fuel', true));
    expect(h.get().store.rules()).toHaveLength(1);

    let outcome!: InjectResult;
    h.act((a) => {
      outcome = a.injectSms('ENBD', ENOC_SMS, '2026-11-28T09:00');
    });
    expect(outcome.outcome).toBe('saved');
    expect(h.get().candidates).toHaveLength(0);
    const enocEntries = h
      .get()
      .store.entries()
      .filter((e) => e.merchant === 'ENOC 1042');
    expect(enocEntries).toHaveLength(3); // seed + confirmed + rule-auto-saved
  });

  it('E2E-04: an OTP and a duplicate are both filtered out, leaving one real candidate', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    h.act((a) => a.injectSms('ENBD', OTP_SMS, '2026-11-27T14:05'));
    h.act((a) => a.injectSms('ENBD', CARREFOUR_SMS, '2026-11-27T13:42'));
    h.act((a) => a.injectSms('ENBD', CARREFOUR_SMS, '2026-11-27T13:44'));

    expect(h.get().candidates).toHaveLength(1);
    const reasons = h
      .get()
      .events.filter((e): e is Extract<typeof e, { type: 'skipped' }> => e.type === 'skipped')
      .map((e) => e.reason);
    expect(reasons).toEqual(['otp', 'duplicate']);
  });

  it('E2E-05: tracking off queues SMS; turning it back on replays them as a catch-up batch', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    h.act((a) => a.setTracking(false));
    h.act((a) => a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05'));
    h.act((a) => a.injectSms('ENBD', CARREFOUR_SMS, '2026-11-27T15:00'));
    expect(h.get().candidates).toHaveLength(0); // nothing reached the pipeline yet

    h.act((a) => a.setTracking(true));
    expect(h.get().catchupTotal).toBe(2);
    expect(h.get().catchup).toHaveLength(2);
  });

  it('E2E-10: deleting an entry removes it; undo brings the exact entry back', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS['carrefour-saved']!));
    const entry = h
      .get()
      .store.entries()
      .find((e) => e.merchant === 'Carrefour')!;

    h.act((a) => a.deleteEntry(entry.id));
    expect(
      h
        .get()
        .store.entries()
        .find((e) => e.id === entry.id),
    ).toBeUndefined();
    expect(h.get().canUndo).toBe(true);
    expect(h.get().lastDeletedLabel).toBe('Carrefour');

    h.act((a) => a.undoDelete());
    expect(
      h
        .get()
        .store.entries()
        .find((e) => e.id === entry.id),
    ).toEqual(entry);
    expect(h.get().canUndo).toBe(false);
  });

  it('completeSetup builds one cash account plus one bank account per chosen bank', () => {
    const h = setup();
    h.act((a) => a.completeSignIn());
    h.act((a) => a.completeSetup({ currencies: ['AED', 'USD', 'INR'], banks: ['Emirates NBD', 'Chase', 'HDFC'], openingCashMinor: 321_500 }));
    const accounts = h.get().accounts;
    expect(accounts.filter((a) => a.kind === 'cash')).toHaveLength(1);
    expect(accounts.filter((a) => a.kind === 'bank').map((a) => a.institution)).toEqual(['Emirates NBD', 'Chase', 'HDFC']);
    expect(h.get().netWorthByCurrency.AED).toBe(321_500);
  });

  describe('persistence (a phone keeps its database between launches)', () => {
    const HDFC_SMS = 'Rs 450.00 debited from a/c **1234 on 27-11-26';

    it('keeps data when screens re-render many times', () => {
      const storage = sqliteStorage(openNodeDb());
      const h = setup(storage);
      h.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 50_000 }));
      const accounts = h.get().accounts.length;
      for (let i = 0; i < 5; i++) h.act((a) => a.injectSms('ENBD', OTP_SMS, `2026-11-27T14:0${i}`));
      expect(h.get().accounts).toHaveLength(accounts);
      expect(storage.store.entries()).toHaveLength(1);
    });

    it('remembers sign-in and setup after a restart, and does not wipe the ledger', () => {
      const db = openNodeDb();
      const first = setup(sqliteStorage(db));
      expect(first.get().signedIn).toBe(false);
      first.act((a) => a.completeSignIn());
      first.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 50_000 }));
      first.unmount();

      const second = setup(sqliteStorage(db));
      expect(second.get().signedIn).toBe(true);
      expect(second.get().onboarded).toBe(true);
      expect(second.get().accounts.map((a) => a.institution)).toEqual(['Cash wallet', 'Emirates NBD']);
      expect(second.get().store.entries()).toHaveLength(1);
    });

    it('keeps working after a restart: new ids never collide with saved ones', () => {
      const db = openNodeDb();
      const first = setup(sqliteStorage(db));
      first.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 0 }));
      first.act((a) => a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05'));
      first.unmount();

      const second = setup(sqliteStorage(db));
      expect(() => second.act((a) => a.injectSms('ENBD', CARREFOUR_SMS, '2026-11-27T15:05'))).not.toThrow();
      expect(second.get().candidates).toHaveLength(2);
    });

    it('setup gives a bank its real sender IDs and currency, so a carrier-routed SMS is captured', () => {
      const h = setup();
      h.act((a) => a.completeSetup({ currencies: ['AED', 'INR'], banks: ['HDFC'], openingCashMinor: 0 }));
      const hdfc = h.get().accounts.find((a) => a.institution === 'HDFC')!;
      expect(hdfc.currency).toBe('INR');
      expect(hdfc.smsSenders).toEqual(expect.arrayContaining(['HDFCBK', 'HDFCBANK']));
      let outcome!: InjectResult;
      h.act((a) => {
        outcome = a.injectSms('VM-HDFCBK-S', HDFC_SMS, '2026-11-27T14:05');
      });
      expect(outcome.outcome).toBe('candidate');
    });
  });

  it('addEntry saves the entry and refreshes the lists, so a manual log shows up at once', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    const before = h.get().version;
    h.act((a) => a.addEntry({ id: 'ent_manual', accountId: 'cash', kind: 'expense', money: { minor: -2_500, currency: 'AED' }, occurredAt: '2026-11-27T14:05', source: 'manual', categoryId: 'dining', merchant: 'Lunch' }));
    expect(h.get().version).toBeGreaterThan(before);
    expect(
      h
        .get()
        .store.entries()
        .some((e) => e.id === 'ent_manual'),
    ).toBe(true);
  });

  it('ignoreCandidate drops a detected message without saving an entry', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    h.act((a) => a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05'));
    const before = h.get().store.entries().length;
    const id = h.get().candidates[0]!.id;
    h.act((a) => a.ignoreCandidate(id));
    expect(h.get().candidates).toHaveLength(0);
    expect(h.get().store.entries()).toHaveLength(before);
  });

  describe('banks the user adds', () => {
    const SBI_SMS = 'Rs.450.00 debited from A/c XX1234 on 27Nov26 to VPA swiggy@icici (UPI Ref 1234)';

    it('setup accepts a custom bank and its SMS are read with the general profile', () => {
      const h = setup();
      h.act((a) => a.completeSetup({ currencies: ['INR'], banks: [], customBanks: [{ name: 'SBI', currency: 'INR', senders: ['SBIINB'] }], openingCashMinor: 0 }));
      expect(h.get().accounts.map((a) => a.institution)).toEqual(['Cash wallet', 'SBI']);
      let out!: InjectResult;
      h.act((a) => {
        out = a.injectSms('JD-SBIINB-S', SBI_SMS, '2026-11-27T14:05');
      });
      expect(out.outcome).toBe('candidate');
      expect(h.get().candidates[0]?.money).toEqual({ minor: -45_000, currency: 'INR' });
    });

    it('adds, edits and removes an account after setup, and a persisted store keeps the change', () => {
      const db = openNodeDb();
      const h = setup(sqliteStorage(db));
      h.act((a) => a.completeSetup({ currencies: ['AED'], banks: [], openingCashMinor: 0 }));
      h.act((a) => a.saveAccount({ id: 'acc_adcb', profileId: 'me', currency: 'AED', kind: 'bank', institution: 'ADCB', smsSenders: ['ADCBAlert'] }));
      h.act((a) => a.saveAccount({ id: 'acc_adcb', profileId: 'me', currency: 'AED', kind: 'card', institution: 'ADCB TouchPoints', last4: '4821', smsSenders: ['ADCBAlert'] }));
      expect(h.get().accounts.find((a) => a.id === 'acc_adcb')).toMatchObject({ institution: 'ADCB TouchPoints', kind: 'card', last4: '4821' });
      h.unmount();
      const again = setup(sqliteStorage(db));
      expect(again.get().accounts.map((a) => a.institution)).toContain('ADCB TouchPoints');
      again.act((a) => a.removeAccount('acc_adcb'));
      expect(again.get().accounts.map((a) => a.id)).not.toContain('acc_adcb');
    });
  });

  it('a budget changes no balance; an expense comes off both the budget and the balance', () => {
    const h = setup();
    h.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 100_000 }));
    const fuel = h.get().categories.find((c) => c.name === 'Fuel')!;
    const before = h.get().netWorthByCurrency.AED;
    writeJson<Budget[]>(h.get().settings, BUDGETS_KEY, [{ categoryId: fuel.id, currency: 'AED', limitMinor: 30_000 }]);
    const left = () => {
      const [r] = budgetRows(readJson<Budget[]>(h.get().settings, BUDGETS_KEY, []), h.get().store.entries(), 'AED');
      return r!.limit - r!.spent;
    };
    expect(left()).toBe(30_000);
    expect(h.get().netWorthByCurrency.AED).toBe(before);

    const cash = h.get().accounts.find((a) => a.kind === 'cash')!;
    const two = (n: number) => String(n).padStart(2, '0');
    const d = new Date();
    const at = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
    h.act((a) => a.addEntry({ id: 'ent_fuel', accountId: cash.id, kind: 'expense', money: { minor: -9_500, currency: 'AED' }, occurredAt: at, source: 'manual', categoryId: fuel.id }));
    expect(left()).toBe(20_500);
    expect(h.get().netWorthByCurrency.AED).toBe(before! - 9_500);
  });

  it('addCategory makes a new spending category once, and reuses it by name', () => {
    const h = setup();
    h.act((a) => a.completeSetup({ currencies: ['AED'], banks: [], openingCashMinor: 0 }));
    let first!: { id: string };
    let again!: { id: string };
    h.act((a) => {
      first = a.addCategory('Vacation');
    });
    h.act((a) => {
      again = a.addCategory(' vacation ');
    });
    expect(again.id).toBe(first.id);
    expect(h.get().categories.filter((c) => c.name === 'Vacation')).toHaveLength(1);
  });

  it('on the phone database, a bank with entries can be renamed, given a new balance, and removed', () => {
    const h = setup(sqliteStorage(openNodeDb()));
    h.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 1_000_000 }));
    const enbd = h.get().accounts.find((a) => a.institution === 'Emirates NBD')!;
    h.act((a) => a.addEntry({ id: 'sal', accountId: enbd.id, kind: 'income', money: { minor: 1_600_000, currency: 'AED' }, occurredAt: '2026-12-01T09:00', source: 'manual', categoryId: 'salary' }));
    expect(h.get().netWorthByCurrency.AED).toBe(2_600_000);
    h.act((a) => a.saveAccount({ ...enbd, institution: 'ENBD Salary' }));
    h.act((a) => a.addEntry({ id: 'adj', accountId: enbd.id, kind: 'adjustment', money: { minor: -100_000, currency: 'AED' }, occurredAt: '2026-12-01T10:00', source: 'manual', merchant: 'Balance update' }));
    expect(h.get().accounts.find((a) => a.id === enbd.id)?.institution).toBe('ENBD Salary');
    expect(h.get().netWorthByCurrency.AED).toBe(2_500_000);
    h.act((a) => a.removeAccount(enbd.id));
    expect(h.get().accounts.map((a) => a.id)).not.toContain(enbd.id);
    expect(
      h
        .get()
        .store.entries()
        .some((e) => e.id === 'sal'),
    ).toBe(true);
  });

  it('injectSms hands back the new detected transaction, for the alert', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    let out!: InjectResult;
    h.act((a) => {
      out = a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05');
    });
    expect(out.outcome).toBe('candidate');
    expect(out.candidate?.money).toEqual(h.get().candidates[0]?.money);
  });

  it('on the phone database, a past salary joins history and today’s set balance stays', () => {
    const h = setup(sqliteStorage(openNodeDb()));
    h.act((a) => a.completeSetup({ currencies: ['AED'], banks: ['Emirates NBD'], openingCashMinor: 0 }));
    const enbd = h.get().accounts.find((a) => a.institution === 'Emirates NBD')!;
    h.act((a) => a.addEntry({ id: 'upd', accountId: enbd.id, kind: 'adjustment', money: { minor: 2_000_000, currency: 'AED' }, occurredAt: '2026-12-01T12:00', source: 'manual', merchant: 'Balance update' }));
    const before = h.get().netWorthByCurrency.AED;
    h.act((a) => a.addPastEntry({ id: 'sal', accountId: enbd.id, kind: 'income', money: { minor: 1_600_000, currency: 'AED' }, occurredAt: '2026-11-25T09:00', source: 'manual', categoryId: 'salary', merchant: 'Salary' }, true));
    expect(h.get().netWorthByCurrency.AED).toBe(before);
    expect(
      h
        .get()
        .store.entries()
        .some((e) => e.id === 'sal'),
    ).toBe(true);
    // without keeping, the past entry moves the balance
    h.act((a) => a.addPastEntry({ id: 'bonus', accountId: enbd.id, kind: 'income', money: { minor: 100_000, currency: 'AED' }, occurredAt: '2026-11-26T09:00', source: 'manual' }, false));
    expect(h.get().netWorthByCurrency.AED).toBe(before! + 100_000);
  });

  it('a Liv Goal message adds a deposit, moves the money, keeps net worth, and alerts', () => {
    const h = setup();
    h.act((a) => a.completeSetup({ currencies: ['AED'], banks: [], customBanks: [{ name: 'Liv', currency: 'AED', senders: ['Liv'] }], openingCashMinor: 0 }));
    const liv = h.get().accounts.find((a) => a.institution === 'Liv')!;
    h.act((a) => a.addEntry({ id: 'start', accountId: liv.id, kind: 'opening', money: { minor: 5_000_000, currency: 'AED' }, occurredAt: '2026-12-01T09:00', source: 'manual' }));
    let out!: InjectResult;
    h.act((a) => {
      out = a.injectSms('Liv', 'Your Goal "Japan" has been created with AED 10,000.00 at 4.25% p.a. It matures on 06 Dec 2027.', '2026-12-02T10:00');
    });
    expect(out.outcome).toBe('saved');
    expect(out.notice?.title).toMatch(/Deposit added/);
    expect(h.get().candidates).toHaveLength(0);
    // 10,000 left the account and sits in the deposit: accounts 40,000 + deposit 10,000 = 50,000, as before.
    expect(h.get().netWorthByCurrency.AED).toBe(4_000_000);
    const deposits = JSON.parse(h.get().settings.get('deposits') ?? '[]') as { amountMinor: number }[];
    expect(deposits.map((d) => d.amountMinor)).toEqual([1_000_000]);
  });
});
