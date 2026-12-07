import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { HoldingsView } from '../components/holdings';
import { foldRows, fundGroups, fundRow, type HoldingRow } from '../lib/portfolio';
import { fundKey } from '../lib/holdings';
import { useAppState } from '../lib/app-state';
import { SIPS_KEY, nextSipDate, type Sip } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { SYNC_STATUS_KEY, syncNav, type SyncStatus } from '../lib/invest-sync';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

/** SIPs: value, gain, monthly amount and the next instalment date. */
const SOURCE_TAG = { cas: 'CAS', zerodha: 'Zerodha', groww: 'Groww', manual: '' } as const;

export default function Sips() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [syncStatus] = usePersisted<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const navStatus = syncStatus.nav;
  const [navBusy, setNavBusy] = useState(false);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  const currencies = [...new Set(sips.map((s) => s.currency))];
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));

  return (
    <SheetScreen testID="sips.screen" title="Mutual funds" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="sips.add" icon="plus" label="Add SIP" onPress={() => router.push('/sip')} />}>
      {sips.length === 0 ? (
        <Card>
          <Empty title="No SIPs yet" body="Add a fund. Tijori reminds you the day before each instalment." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add SIP" onPress={() => router.push('/sip')} />
          </View>
        </Card>
      ) : (
        currencies.map((c) => {
          const list = sips.filter((s) => s.currency === c);
          const monthly = list.reduce((s, x) => s + x.monthlyMinor, 0);
          const next = list.filter((x) => x.monthlyMinor > 0).map((x) => nextSipDate(x, today)).sort()[0];
          const byId = new Map(list.map((x) => [x.id, x]));
          const groups = fundGroups(list, fundKey);
          const ord = (d: number) => `${d}${['th', 'st', 'nd', 'rd'][d % 10 > 3 || [11, 12, 13].includes(d) ? 0 : d % 10]}`;
          return (
            <View key={c} style={{ gap: 10 }}>
              {currencies.length > 1 ? <Text style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: p.sub }}>{c}</Text> : null}
              <HoldingsView
                testID="sips"
                title="Holdings"
                rows={foldRows(
                  list.map((f): HoldingRow => ({ ...fundRow(f), tags: [...(f.monthlyMinor > 0 ? ['SIP'] : []), ...(f.source && f.source !== 'manual' ? [SOURCE_TAG[f.source]] : [])] })),
                  (r) => groups.get(r.id) ?? r.id,
                )}
                currency={c}
                sub={(r) => {
                  const parts = (r.ids ?? [r.id]).map((id) => byId.get(id)!).filter(Boolean);
                  const sip = parts.filter((f) => f.monthlyMinor > 0).map((f) => `${fmt(f.monthlyMinor, c)} on the ${ord(f.day)}`);
                  const units = r.units ? `${Number(r.units.toFixed(3))} units` : parts.some((f) => f.valueMinor === undefined) ? 'Tap to add its value' : '';
                  return [...sip, units, parts.length > 1 ? `${parts.length} folios` : ''].filter(Boolean).join(' · ');
                }}
                onRow={(r) => router.push({ pathname: '/holding', params: { kind: 'fund', id: r.id, ...(r.ids && r.ids.length > 1 ? { ids: r.ids.join(',') } : {}) } })}
              />
              {monthly > 0 ? (
                <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>
                  SIPs {fmt(monthly, c)} a month · next on {next}
                </Text>
              ) : null}
            </View>
          );
        })
      )}
      {sips.length > 0 ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 4, gap: 12 }}>
          <Text testID="sips.navStatus" style={{ flex: 1, fontSize: 13, color: navStatus?.error ? p.neg : p.sub }}>
            {navBusy
              ? 'Getting today’s NAVs…'
              : navStatus?.error
                ? `NAV update failed: ${navStatus.error}`
                : navStatus
                  ? `NAVs from AMFI, ${navStatus.at.replace('T', ' ')}. Updates every 3 hours.`
                  : 'NAVs come from AMFI every 3 hours.'}
          </Text>
          <Pressable
            testID="sips.navUpdate"
            disabled={navBusy}
            onPress={() => {
              setNavBusy(true);
              void syncNav(settings, true).finally(() => setNavBusy(false));
            }}
          >
            <Text style={{ fontSize: 15, fontWeight: '600', color: navBusy ? p.chev : p.accent }}>Update now</Text>
          </Pressable>
        </View>
      ) : null}
    </SheetScreen>
  );
}
