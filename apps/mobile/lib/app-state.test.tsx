// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AppStateProvider, useAppState, type InjectResult } from './app-state';

const ENOC_SMS = 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.';
const CARREFOUR_SMS = 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.';
const OTP_SMS = 'Your OTP for transaction of AED 95.00 is 482913. Do not share.';

type Api = ReturnType<typeof useAppState>;

/** Drives the same data layer the app shell's screens call into, the way the e2e flows (E2E-01
 *  … 05, 10) drive it through taps. Exercising `app-state.tsx` directly here means a regression in
 *  the pipeline wiring fails in milliseconds, same reasoning as `pipeline.test.ts` for the capture
 *  package itself; the screens on top are then just rendering what this already proves correct. */
function setup() {
  let api!: Api;
  render(
    <AppStateProvider>
      <Probe onReady={(v) => (api = v)} />
    </AppStateProvider>,
  );
  return {
    get: () => api,
    act: (fn: (a: Api) => void) => act(() => fn(api)),
  };
}

function Probe({ onReady }: { onReady: (v: Api) => void }) {
  onReady(useAppState());
  return null;
}

describe('app-state', () => {
  it('E2E-02: an SMS becomes a pending candidate, then a saved, categorized expense', () => {
    const h = setup();
    h.act((a) => a.reset('baseline'));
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
    const saved = h.get().store.entries().find((e) => e.id !== 'seed-prior-enoc' && e.merchant === 'ENOC 1042');
    expect(saved?.categoryId).toBe('fuel');
    expect(saved?.money.minor).toBe(-9_500);
  });

  it('E2E-03: "always use" adds a rule that auto-saves the next matching SMS', () => {
    const h = setup();
    h.act((a) => a.reset('baseline'));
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
    const enocEntries = h.get().store.entries().filter((e) => e.merchant === 'ENOC 1042');
    expect(enocEntries).toHaveLength(3); // seed + confirmed + rule-auto-saved
  });

  it('E2E-04: an OTP and a duplicate are both filtered out, leaving one real candidate', () => {
    const h = setup();
    h.act((a) => a.reset('baseline'));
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
    h.act((a) => a.reset('baseline'));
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
    h.act((a) => a.reset('carrefour-saved'));
    const entry = h.get().store.entries().find((e) => e.merchant === 'Carrefour')!;

    h.act((a) => a.deleteEntry(entry.id));
    expect(h.get().store.entries().find((e) => e.id === entry.id)).toBeUndefined();
    expect(h.get().canUndo).toBe(true);
    expect(h.get().lastDeletedLabel).toBe('Carrefour');

    h.act((a) => a.undoDelete());
    expect(h.get().store.entries().find((e) => e.id === entry.id)).toEqual(entry);
    expect(h.get().canUndo).toBe(false);
  });

  it('completeSetup builds one cash account plus one bank account per chosen bank', () => {
    const h = setup();
    h.act((a) => a.completeSignIn());
    h.act((a) =>
      a.completeSetup({ currencies: ['AED', 'USD', 'INR'], banks: ['Emirates NBD', 'Chase', 'HDFC'], openingCashMinor: 321_500 }),
    );
    const accounts = h.get().accounts;
    expect(accounts.filter((a) => a.kind === 'cash')).toHaveLength(1);
    expect(accounts.filter((a) => a.kind === 'bank').map((a) => a.institution)).toEqual(['Emirates NBD', 'Chase', 'HDFC']);
    expect(h.get().netWorthByCurrency.AED).toBe(321_500);
  });
});
