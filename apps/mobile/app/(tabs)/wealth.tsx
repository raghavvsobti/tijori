import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Row, Screen } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { balanceAsOf } from '../../lib/clock';
import { DEPOSITS_KEY, SIPS_KEY, STOCKS_KEY, depositProgress, investedByCurrency, sipValue, type Deposit, type Sip, type Stock } from '../../lib/investments';
import { usePersisted } from '../../lib/persisted';
import { todayIso } from '../../lib/plans';
import { CURRENCY_NAME } from '../../lib/present';
import { useTheme } from '../../lib/theme';

export default function Wealth() {
  const router = useRouter();
  const { p } = useTheme();
  const { accounts, store, settings, version } = useAppState();
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const [sips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const today = todayIso();
  const invested = investedByCurrency(deposits, sips, stocks, today);
  const nextFd = deposits.map((d) => depositProgress(d, today)).filter((x) => x.daysLeft >= 0).sort((a, b) => a.daysLeft - b.daysLeft)[0];
  const sipGain = (() => {
    const inv = sips.reduce((a, x) => a + x.investedMinor, 0);
    const val = sips.reduce((a, x) => a + sipValue(x).value, 0);
    return inv ? ((val - inv) / inv) * 100 : 0;
  })();
  void version;
  const now = balanceAsOf();
  const entries = store.entries();
  const byCurrency = new Map<CurrencyCode, typeof accounts>();
  for (const a of accounts) byCurrency.set(a.currency, [...(byCurrency.get(a.currency) ?? []), a]);
  // A currency held only through investments (US stocks, say) still gets its own section.
  for (const c of Object.keys(invested) as CurrencyCode[]) if (!byCurrency.has(c)) byCurrency.set(c, []);

  return (
    <Screen title="Wealth" actions={<CircleButton testID="wealth.add" icon="plus" label="Add account" onPress={() => router.push('/bank')} />}>
      <Card>
        <Row icon="cash" iconTone="green" title="Cash wallet" meta="Withdrawals and cash spends" chevron onPress={() => router.push('/cash')} />
        <Row icon="givetake" iconTone="orange" title="Give & Take" meta="Money you lent or owe" chevron onPress={() => router.push('/give-take')} last />
      </Card>

      <Card>
        <Row testID="wealth.deposits" icon="bank" iconTone="blue" title="Fixed deposits" meta={deposits.length ? `${deposits.length} · ${nextFd ? `next ${nextFd.maturesOn}` : 'all matured'}` : 'FD and RD, with maturity reminders'} chevron onPress={() => router.push('/deposits')} />
        <Row testID="wealth.sips" icon="insights" iconTone="green" title="SIPs" meta={sips.length ? `${sips.length} · ${sipGain >= 0 ? '+' : '−'}${Math.abs(sipGain).toFixed(1)}% gain` : 'Mutual fund SIPs'} chevron onPress={() => router.push('/sips')} />
        <Row testID="wealth.stocks" icon="income" iconTone="purple" title="Stocks" meta={stocks.length ? `${stocks.length} holding${stocks.length === 1 ? '' : 's'} · ${[...new Set(stocks.map((x) => x.market))].join(' & ')}` : 'India, US and UAE'} chevron onPress={() => router.push('/stocks')} last />
      </Card>

      <Card>
        <Row icon="bank" iconTone="blue" title="Banks & accounts" meta="Add a bank or change one" chevron onPress={() => router.push('/banks')} last />
      </Card>

      {[...byCurrency.entries()].map(([code, list]) => {
        const balances = list.map((a) => ({ a, bal: balanceOf(a.id, a.currency, entries, now) }));
        const total = balances.reduce((s, b) => s + b.bal.minor, 0) + (invested[code] ?? 0);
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
                  last={i === balances.length - 1 && !invested[code]}
                />
              ))}
              {invested[code] ? <Row icon="insights" iconTone="green" title="Investments" meta="Deposits, SIPs and stocks" value={formatMoney(money(invested[code]!, code))} last /> : null}
            </Card>
          </View>
        );
      })}
    </Screen>
  );
}
