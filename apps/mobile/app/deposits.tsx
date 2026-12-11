import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, CircleButton, Empty, GroupLabel, NavLink, PrimaryButton, Row, Segmented, SheetScreen } from '../components/ui';
import { bankKey, depositBankCounts, principalOf, viewDeposits, type DepositSort } from '../lib/deposit-view';
import { useAppState } from '../lib/app-state';
import { todayIso } from '../lib/plans';
import { CURRENCY_NAME } from '../lib/present';
import { DEPOSITS_KEY, depositMaturity, depositNow, depositProgress, termLabel, type Deposit } from '../lib/investments';
import { dayMonthYear, timeUntil } from '../lib/calendar';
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
  const [bank, setBank] = useState<string | null>(null);
  const [sort, setSort] = useState<DepositSort>('date');
  const [reverse, setReverse] = useState(false);
  const bankCounts = depositBankCounts(deposits);
  const banks = bankCounts.map((b) => b.bank);
  const shown = viewDeposits(deposits, bank && banks.some((b) => bankKey(b) === bankKey(bank)) ? bank : null, sort, reverse);
  const byCur = new Map<CurrencyCode, Deposit[]>();
  for (const d of shown) byCur.set(d.currency, [...(byCur.get(d.currency) ?? []), d]);
  const pickSort = (k: DepositSort) => {
    if (k === sort) setReverse(!reverse);
    else {
      setSort(k);
      setReverse(false);
    }
  };
  const arrow = (k: DepositSort) => (k === sort ? ((k === 'date') !== reverse ? ' ↑' : ' ↓') : '');
  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => (
    <Pressable key={testID} testID={testID} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );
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
        <>
          {banks.length > 0 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
              {chip(`All banks · ${deposits.length}`, bank === null, () => setBank(null), 'deposits.bank.all')}
              {bankCounts.map((b) => chip(`${b.bank} · ${b.count}`, bank !== null && bankKey(bank) === bankKey(b.bank), () => setBank(bank !== null && bankKey(bank) === bankKey(b.bank) ? null : b.bank), `deposits.bank.${b.bank}`))}
            </ScrollView>
          ) : null}
          <Segmented<DepositSort>
            testID="deposits.sort"
            options={[
              { key: 'date', label: `Renew date${arrow('date')}` },
              { key: 'amount', label: `Amount${arrow('amount')}` },
              { key: 'rate', label: `Interest${arrow('rate')}` },
            ]}
            value={sort}
            onChange={pickSort}
          />
          {[...byCur.entries()].map(([c, list]) => {
            const principal = list.reduce((s, d) => s + principalOf(d), 0);
            const atMaturity = list.reduce((s, d) => s + depositMaturity(depositNow(d, today).term).maturityValue.minor, 0);
            return (
              <View key={c} style={{ gap: 6 }}>
                <GroupLabel>{CURRENCY_NAME[c] ?? c}</GroupLabel>
                <Card style={{ padding: 16, gap: 2 }}>
                  <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>At maturity</Text>
                  <Text style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>{fmt(atMaturity, c)}</Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>
                    {fmt(principal, c)} put in · {list.length} deposit{list.length === 1 ? '' : 's'}
                  </Text>
                </Card>
                <Card>
                  {list.map((d, i) => {
                    const m = depositMaturity(depositNow(d, today).term);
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
                          meta={`${d.ratePct}% · ${termLabel(d)}${prog.renewals ? ` · renewed ${prog.renewals}×` : ''}`}
                          trailing={
                            <View style={{ alignItems: 'flex-end', gap: 3 }}>
                              <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(m.maturityValue.minor, c)}</Text>
                              <View style={{ paddingHorizontal: 6, paddingVertical: 1, borderRadius: 5, backgroundColor: badge.tint }}>
                                <Text style={{ fontSize: 11, fontWeight: '700', color: badge.fg }}>{d.type}</Text>
                              </View>
                            </View>
                          }
                          onPress={() => router.push({ pathname: '/deposit', params: { id: d.id } })}
                          onLongPress={() => router.push({ pathname: '/deposit', params: { copy: d.id } })}
                          last
                        />
                        <View style={{ paddingLeft: 60, paddingRight: 16, paddingBottom: 12, marginTop: -4 }}>
                          <Bar pct={done ? 100 : prog.pct} color={soon ? tone(p, 'orange').fg : tone(p, 'blue').fg} />
                          <Text testID={`deposits.matures.${d.bank}`} style={{ marginTop: 6, fontSize: 13, fontWeight: soon || done ? '600' : '400', color: soon || done ? tone(p, 'orange').fg : p.sub }}>
                            {done ? `Matured on ${dayMonthYear(prog.maturesOn)}, ${timeUntil(today, prog.maturesOn)}` : `${d.autoRenew ? 'Renews' : 'Matures'} on ${dayMonthYear(prog.maturesOn)}, ${timeUntil(today, prog.maturesOn)}`}
                          </Text>
                        </View>
                      </View>
                    );
                  })}
                </Card>
              </View>
            );
          })}
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Hold a deposit to make a copy, handy when you open several alike.</Text>
        </>
      )}
    </SheetScreen>
  );
}
