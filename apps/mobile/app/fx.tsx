import { useEffect, useState } from 'react';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, num } from '../components/form';
import { Card, GroupLabel, NavLink, PrimaryButton, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { DEFAULT_FX, FX_KEY, liveRate, type FxConfig } from '../lib/fx';
import { METAL_RATES_KEY, type MetalRates } from '../lib/metals';
import { usePersisted } from '../lib/persisted';
import { syncMetals } from '../lib/price-sync';
import { useTheme } from '../lib/theme';

/** Conversion rates for the combined net worth: 1 AED = how many rupees, and so on. Leave a box
 *  empty and Tijori uses the daily live rate. */
export default function Fx() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts } = useAppState();
  const [cfg, setCfg] = usePersisted<FxConfig>(settings, FX_KEY, DEFAULT_FX);
  const [live] = usePersisted<MetalRates | null>(settings, METAL_RATES_KEY, null);
  const held = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'INR'])];
  const [base, setBase] = useState<CurrencyCode>(cfg.base);
  const [typed, setTyped] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(cfg.rates).map(([k, v]) => [k, String(v)])));
  const others = held.filter((c) => c !== base);
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    await syncMetals(settings, held, true);
    setBusy(false);
  };
  const close = () => (router.canGoBack() ? router.back() : router.replace('/settings'));

  useEffect(() => {
    void syncMetals(settings, held);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const save = () => {
    const rates: FxConfig['rates'] = {};
    for (const c of others) if (num(typed[c] ?? '') > 0) rates[c] = num(typed[c]!);
    setCfg({ base, rates });
    close();
  };

  return (
    <SheetScreen testID="fx.screen" title="Conversion rates" left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="fx.save" label="Save" bold onPress={save} />}>
      <GroupLabel>Show the total in</GroupLabel>
      <Segmented<CurrencyCode>
        testID="fx.base"
        options={held.map((c) => ({ key: c, label: c }))}
        value={base}
        onChange={(c) => {
          setBase(c);
          setTyped({});
        }}
      />
      {others.length ? (
        <>
          <GroupLabel>Rates</GroupLabel>
          <Card>
            {others.map((c, i) => {
              const r = liveRate(live, c, base);
              return (
                <FormRow key={c} label={`1 ${c} =`} last={i === others.length - 1}>
                  <FormInput testID={`fx.rate.${c}`} value={typed[c] ?? ''} onChange={(t) => setTyped({ ...typed, [c]: t })} placeholder={r ? `${r.toFixed(r < 1 ? 4 : 2)} ${base} live` : `${base}`} keyboard="decimal-pad" />
                </FormRow>
              );
            })}
          </Card>
        </>
      ) : null}
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>
        Leave a rate empty to use the live market rate{live ? `, last updated ${live.at.slice(0, 10)} ${live.at.slice(11, 16)}` : ''}. Tijori refreshes it when you open the app, at most every 30 minutes. Type your own rate, like what your
        bank gives you, to use that instead.
      </Text>
      <PrimaryButton testID="fx.refresh" label={busy ? 'Updating...' : 'Update rates now'} disabled={busy} onPress={() => void refresh()} />
    </SheetScreen>
  );
}
