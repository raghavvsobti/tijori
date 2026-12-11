import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useAppState } from '../lib/app-state';
import { BILLS_KEY, type Bill } from '../lib/bills';
import { cardLook } from '../lib/card-look';
import { CARD_SETTINGS_KEY, type CardSettings } from '../lib/cards';
import { balanceAsOf } from '../lib/clock';
import { widgetData } from '../lib/home-widgets';
import { METAL_RATES_KEY, type MetalRates } from '../lib/metals';
import { BUDGETS_KEY, readJson, type Budget } from '../lib/persisted';
import { setWidgets } from '../modules/sms-reader';
import { useTheme } from '../lib/theme';

/** Keeps the phone's home-screen widgets in step with the app: after every change, and when the app goes to the background. */
export function WidgetSync() {
  const { accounts, store, settings, version } = useAppState();
  // With amounts hidden in the app, the widgets hide them too: a home screen is seen by anyone holding the phone.
  const { hidden } = useTheme();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const push = () => {
      try {
        const cards = readJson<CardSettings>(settings, CARD_SETTINGS_KEY, {});
        const colors: Record<string, string> = {};
        accounts.filter((a) => a.kind === 'card').forEach((a, i) => (colors[a.id] = cardLook(cards[a.id], i).color.from));
        const data = widgetData({
          accounts,
          entries: store.entries(),
          budgets: readJson<Budget[]>(settings, BUDGETS_KEY, []),
          bills: readJson<Bill[]>(settings, BILLS_KEY, []),
          cards,
          rates: readJson<MetalRates | null>(settings, METAL_RATES_KEY, null),
          colors,
          now: new Date(),
          asOf: balanceAsOf(),
        });
        const json = JSON.stringify(data);
        setWidgets(hidden ? json.replace(/(AED|USD|Rs|INR) [\d,.]+/g, '$1 ••••') : json);
      } catch {
        /* a widget is never worth a crash */
      }
    };
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(push, 800);
    const sub = AppState.addEventListener('change', (s) => s === 'background' && push());
    return () => sub.remove();
  }, [accounts, store, settings, version, hidden]);
  return null;
}
