// @vitest-environment jsdom
import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { SEEDS } from '@tijori/test-kit';
import { AppStateProvider, useAppState } from './app-state';
import { BILLS_KEY, type Bill } from './bills';
import { CARD_SETTINGS_KEY } from './cards';
import { readJson, writeJson } from './persisted';
import { todayIso } from './plans';

const push = vi.fn();
vi.mock('react-native-svg', () => {
  const Stub = () => null;
  return { default: Stub, Svg: Stub, Circle: Stub, Defs: Stub, LinearGradient: Stub, Path: Stub, Rect: Stub, Stop: Stub, G: Stub, Line: Stub, Text: Stub, Polyline: Stub };
});
vi.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock('expo-router', () => ({
  useRouter: () => ({ push, back: vi.fn(), replace: vi.fn(), canGoBack: () => true }),
  useLocalSearchParams: () => ({}),
}));

import Bills from '../app/bills';
import Cards from '../app/cards';
import Upcoming from '../app/upcoming';

type Api = ReturnType<typeof useAppState>;
function Probe({ onReady }: { onReady: (v: Api) => void }) {
  onReady(useAppState());
  return null;
}

function setup(seedExtras: (a: Api) => void, Screen: () => ReactElement | null) {
  let api!: Api;
  const ui = (
    <>
      <AppStateProvider>
        <Probe onReady={(v) => (api = v)} />
      </AppStateProvider>
    </>
  );
  const r = render(ui);
  act(() => api.reset(SEEDS.baseline!));
  act(() => seedExtras(api));
  r.rerender(
    <>
      <AppStateProvider>
        <Probe onReady={(v) => (api = v)} />
        <Screen />
      </AppStateProvider>
    </>,
  );
  return () => api;
}

const today = todayIso();
const bill = (a: Api): Bill => ({ id: 'b1', name: 'DEWA', currency: a.accounts[0]!.currency, amountMinor: 45_000, varies: false, dueOn: today, repeat: 'monthly', remindDays: 3, accountId: a.accounts[0]!.id, payments: [] });

describe('bills, cards and upcoming screens', () => {
  it('marks a bill paid and adds the expense', () => {
    const get = setup((a) => writeJson(a.settings, BILLS_KEY, [bill(a)]), Bills);
    expect(screen.getByText('DEWA')).toBeTruthy();
    const before = get().store.entries().length;
    fireEvent.click(screen.getByTestId('bills.due.b1'));
    fireEvent.click(screen.getByTestId('bills.pay.confirm'));
    expect(readJson<Bill[]>(get().settings, BILLS_KEY, [])[0]!.payments).toHaveLength(1);
    expect(get().store.entries().length).toBe(before + 1);
    expect(screen.getByText(/✓ paid on/)).toBeTruthy();
    fireEvent.click(screen.getByTestId('bills.due.b1'));
    expect(readJson<Bill[]>(get().settings, BILLS_KEY, [])[0]!.payments).toHaveLength(0);
    expect(get().store.entries().length).toBe(before);
  });

  it('shows card accounts or an empty state', () => {
    setup((a) => {
      const acc = a.accounts[0]!;
      a.saveAccount({ ...acc, id: 'card1', kind: 'card', institution: 'ENBD', last4: '4321' });
      writeJson(a.settings, CARD_SETTINGS_KEY, { card1: { limitMinor: 1_000_000, statementDay: 20, dueDay: 15 } });
    }, Cards);
    expect(screen.getByText('•••• 4321')).toBeTruthy();
    expect(screen.getByTestId('cards.used.card1').textContent).toMatch(/^Used 0% of/);
  });

  it('lists the upcoming bill', () => {
    setup((a) => writeJson(a.settings, BILLS_KEY, [bill(a)]), Upcoming);
    expect(screen.getByText('DEWA')).toBeTruthy();
    expect(screen.getByText('Today')).toBeTruthy();
  });
});
