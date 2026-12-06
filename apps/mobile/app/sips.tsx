import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { SIPS_KEY, nextSipDate, sipValue, type Sip } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

/** SIPs: value, gain, monthly amount and the next instalment date. */
export default function Sips() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  const currencies = [...new Set(sips.map((s) => s.currency))];
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));

  return (
    <SheetScreen testID="sips.screen" title="SIPs" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="sips.add" icon="plus" label="Add SIP" onPress={() => router.push('/sip')} />}>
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
          const value = list.reduce((s, x) => s + sipValue(x).value, 0);
          const invested = list.reduce((s, x) => s + x.investedMinor, 0);
          const monthly = list.reduce((s, x) => s + x.monthlyMinor, 0);
          const gain = value - invested;
          const next = list.map((x) => nextSipDate(x, today)).sort()[0];
          return (
            <View key={c} style={{ gap: 10 }}>
              <Card style={{ padding: 16, gap: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Current value · {c}</Text>
                <Text style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>{fmt(value, c)}</Text>
                <Text style={{ fontSize: 15, fontWeight: '600', color: gain >= 0 ? p.pos : p.neg }}>
                  {gain >= 0 ? '+' : '−'}
                  {fmt(Math.abs(gain), c)} · {invested ? ((Math.abs(gain) / invested) * 100).toFixed(1) : '0.0'}%
                </Text>
                <View style={{ flexDirection: 'row', marginTop: 8 }}>
                  {[
                    ['Invested', fmt(invested, c)],
                    ['Every month', fmt(monthly, c)],
                    ['Next SIP', next ?? '—'],
                  ].map(([k, v]) => (
                    <View key={k} style={{ flex: 1 }}>
                      <Text style={{ fontSize: 12, color: p.sub }}>{k}</Text>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: p.text }}>{v}</Text>
                    </View>
                  ))}
                </View>
              </Card>
              <Card>
                {list.map((s, i) => {
                  const v = sipValue(s);
                  return (
                    <Row
                      key={s.id}
                      testID={`sips.row.${s.name}`}
                      icon="insights"
                      iconTone="green"
                      title={s.name}
                      meta={s.monthlyMinor > 0 ? `${fmt(s.monthlyMinor, c)} on the ${s.day}${['th', 'st', 'nd', 'rd'][s.day % 10 > 3 || [11, 12, 13].includes(s.day) ? 0 : s.day % 10]}${s.platform ? ` · ${s.platform}` : ''}` : `${s.units ? `${s.units} units` : 'Lump sum'}${s.platform ? ` · ${s.platform}` : ''}`}
                      trailing={
                        <View style={{ alignItems: 'flex-end' }}>
                          <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(v.value, c)}</Text>
                          <Text style={{ fontSize: 12, fontWeight: '600', color: v.gain >= 0 ? p.pos : p.neg }}>
                            {s.valueMinor === undefined ? 'Add value' : `${v.gain >= 0 ? '+' : '−'}${Math.abs(v.gainPct).toFixed(1)}%`}
                          </Text>
                        </View>
                      }
                      onPress={() => router.push({ pathname: '/sip', params: { id: s.id } })}
                      last={i === list.length - 1}
                    />
                  );
                })}
              </Card>
            </View>
          );
        })
      )}
      {sips.length > 0 ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Tap a fund to update its value from your app or statement.</Text> : null}
    </SheetScreen>
  );
}
