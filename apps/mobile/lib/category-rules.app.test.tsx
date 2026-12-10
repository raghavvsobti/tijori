// @vitest-environment jsdom
import { act, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SEEDS } from '@tijori/test-kit';
import { AppStateProvider, useAppState } from './app-state';
import { BUDGETS_KEY, readJson, writeJson, type Budget } from './persisted';
import { CATEGORY_RULES_KEY, type CategoryKeywordRule } from './category-rules';

const CARREFOUR_SMS = 'Purchase of AED 142.30 at CARREFOUR MOE with card ending 4821. Avl bal AED 9,360.00.';
const ENOC_SMS = 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.';

type Api = ReturnType<typeof useAppState>;

function setup() {
  let api!: Api;
  render(
    <AppStateProvider>
      <Probe onReady={(v) => (api = v)} />
    </AppStateProvider>,
  );
  return { get: () => api, act: (fn: (a: Api) => void) => act(() => fn(api)) };
}

function Probe({ onReady }: { onReady: (v: Api) => void }) {
  onReady(useAppState());
  return null;
}

describe('keyword rules in the capture path', () => {
  it('suggests the rule category for a matching SMS and leaves others alone', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    writeJson<CategoryKeywordRule[]>(h.get().settings, CATEGORY_RULES_KEY, [{ categoryId: 'shopping', keywords: ['carrefour'] }]);
    h.act((a) => void a.injectSms('ENBD', CARREFOUR_SMS, '2026-11-27T13:42'));
    h.act((a) => void a.injectSms('ENBD', ENOC_SMS, '2026-11-27T14:05'));
    const [carrefour, enoc] = h.get().candidates;
    expect(carrefour?.suggestedCategoryId).toBe('shopping');
    expect(enoc?.suggestedCategoryId).toBe('fuel'); // from history, untouched

    h.act((a) => a.confirmCandidate(carrefour!.id, 'groceries', false));
    expect(
      h
        .get()
        .store.entries()
        .find((e) => e.merchant === carrefour!.merchant)?.categoryId,
    ).toBe('groceries');
  });
});

describe('category actions', () => {
  it('adds an income category and deletes an unused user-made one', () => {
    const h = setup();
    h.act((a) => a.reset(SEEDS.baseline!));
    let id = '';
    h.act((a) => void (id = a.addCategory('Rent in', 'income').id));
    expect(h.get().categories.find((c) => c.id === id)?.kind).toBe('income');
    writeJson<Budget[]>(h.get().settings, BUDGETS_KEY, [{ categoryId: id, currency: 'AED', limitMinor: 100 }]);
    h.act((a) => a.removeCategory(id));
    expect(h.get().categories.some((c) => c.id === id)).toBe(false);
    expect(readJson<Budget[]>(h.get().settings, BUDGETS_KEY, [])).toEqual([]);
    h.act((a) => a.removeCategory('fuel'));
    expect(h.get().categories.some((c) => c.id === 'fuel')).toBe(true);
    // Making it again brings the same one back.
    h.act((a) => void expect(a.addCategory('rent in', 'income').id).toBe(id));
    expect(h.get().categories.some((c) => c.id === id)).toBe(true);
  });
});
