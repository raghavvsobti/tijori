import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, CircleButton, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { todayIso } from '../lib/plans';
import { CURRENCY_NAME } from '../lib/present';
import { DEPOSITS_KEY, depositMaturity, depositProgress, type Deposit } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { tone, useTheme } from '../lib/theme';

/** Fixed and recurring deposits, by currency: principal, rate, maturity date and value. */
export default function Deposits() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  const byCur = new Map<CurrencyCode, Deposit[]>();
  for (const d of deposits) byCur.set(d.currency, [...(byCur.get(d.currency) ?? []), d]);
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));

  return (
    <SheetScreen testID="deposits.screen" title="Fixed deposits" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="deposits.add" icon="plus" label="Add deposit" onPress={() => router.push('/deposit')} />}>
      {deposits.length === 0 ? (
        <Card>
          <Empty title="No deposits yet" body="Add an FD or RD. Tijori reminds you before it matures or renews." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add deposit" onPress={() => router.push('/deposit')} />
          </View>
        </Card>
      ) : (
        [...byCur.entries()].map(([c, list]) => {
          const principal = list.reduce((s, d) => s + (d.kind === 'FD' ? d.amountMinor : d.amountMinor * d.termMonths), 0);
          const atMaturity = list.reduce((s, d) => s + depositMaturity(d).maturityValue.minor, 0);
          return (
            <View key={c} style={{ gap: 6 }}>
              <GroupLabel>{CURRENCY_NAME[c] ?? c}</GroupLabel>
              <Card style={{ padding: 16, gap: 2 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>At maturity</Text>
                <Text style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>{fmt(atMaturity, c)}</Text>
                <Text style={{ fontSize: 13, color: p.sub }}>{fmt(principal, c)} put in · {list.length} deposit{list.length === 1 ? '' : 's'}</Text>
              </Card>
              <Card>
                {list.map((d, i) => {
                  const m = depositMaturity(d);
                  const prog = depositProgress(d, today);
                  const soon = prog.daysLeft >= 0 && prog.daysLeft <= 30;
                  const done = prog.daysLeft < 0;
                  const badge = d.type === 'NRE' ? tone(p, 'green') : d.type === 'NRO' ? tone(p, 'orange') : tone(p, 'gray');
                  return (
                    <View key={d.id} style={{ borderBottomWidth: i === list.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                      <Row
                        testID={`deposits.row.${d.bank}`}
                        icon="bank"
                        iconTone={d.kind === 'RD' ? 'teal' : 'blue'}
                        title={`${d.bank} · ${d.kind} · ${fmt(d.amountMinor, c)}${d.kind === 'RD' ? '/mo' : ''}`}
                        meta={`${d.ratePct}% · ${done ? 'Matured' : soon ? `${d.autoRenew ? 'Renews' : 'Matures'} in ${prog.daysLeft} day${prog.daysLeft === 1 ? '' : 's'}` : `${d.autoRenew ? 'Renews' : 'Matures'} ${m.maturesOn}`}`}
                        metaColor={soon || done ? tone(p, 'orange').fg : p.sub}
                        trailing={
                          <View style={{ alignItems: 'flex-end', gap: 3 }}>
                            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(m.maturityValue.minor, c)}</Text>
                            <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: badge.tint }}>
                              <Text style={{ fontSize: 11, fontWeight: '700', color: badge.fg }}>{d.type}</Text>
                            </View>
                          </View>
                        }
                        onPress={() => router.push({ pathname: '/deposit', params: { id: d.id } })}
                        last
                      />
                      <View style={{ paddingLeft: 60, paddingRight: 16, paddingBottom: 12, marginTop: -4 }}>
                        <Bar pct={done ? 100 : prog.pct} color={soon ? tone(p, 'orange').fg : tone(p, 'blue').fg} />
                      </View>
                    </View>
                  );
                })}
              </Card>
            </View>
          );
        })
      )}
    </SheetScreen>
  );
}
