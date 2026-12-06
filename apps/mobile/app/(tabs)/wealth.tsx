import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Row, Screen } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { balanceAsOf } from '../../lib/clock';
import { CURRENCY_NAME } from '../../lib/present';
import { useTheme } from '../../lib/theme';

export default function Wealth() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, store, version } = useAppState();
  void version;
  const now = balanceAsOf();
  const entries = store.entries();
  const byCurrency = new Map<CurrencyCode, typeof accounts>();
  for (const a of accounts) byCurrency.set(a.currency, [...(byCurrency.get(a.currency) ?? []), a]);

  return (
    <Screen title="Wealth" actions={<CircleButton testID="wealth.add" icon="plus" label="Add account" onPress={() => router.push('/bank')} />}>
      <Card>
        <Row icon="cash" iconTone="green" title="Cash wallet" meta="Withdrawals and cash spends" chevron onPress={() => router.push('/cash')} />
        <Row icon="givetake" iconTone="orange" title="Give & Take" meta="Money you lent or owe" chevron onPress={() => router.push('/give-take')} last />
      </Card>

      <Card>
        <Row icon="bank" iconTone="blue" title="Banks & accounts" meta="Add a bank or change one" chevron onPress={() => router.push('/banks')} last />
      </Card>

      {[...byCurrency.entries()].map(([code, list]) => {
        const balances = list.map((a) => ({ a, bal: balanceOf(a.id, a.currency, entries, now) }));
        const total = balances.reduce((s, b) => s + b.bal.minor, 0);
        return (
          <View key={code} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginTop: 4 }}>
              <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{CURRENCY_NAME[code] ?? code}</Text>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.sub }}>{formatMoney(money(total, code))}</Text>
            </View>
            <Card>
              {balances.map(({ a, bal }, i) => (
                <Row
                  key={a.id}
                  testID={`wealth.account.${a.id}`}
                  icon={a.kind === 'cash' ? 'cash' : a.kind === 'card' ? 'card' : 'bank'}
                  iconTone={a.kind === 'cash' ? 'green' : 'blue'}
                  title={a.kind === 'cash' ? 'Cash wallet' : a.institution}
                  meta={a.kind === 'cash' ? 'Cash' : a.last4 ? `Bank ••${a.last4}` : 'Bank'}
                  trailing={
                    <Text testID={`wealth.account.${a.id}.balance`} style={{ fontSize: 15, fontWeight: '600', color: bal.minor < 0 ? p.neg : p.text }}>
                      {formatMoney(bal)}
                    </Text>
                  }
                  onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })}
                  chevron
                  last={i === balances.length - 1}
                />
              ))}
            </Card>
          </View>
        );
      })}
    </Screen>
  );
}
