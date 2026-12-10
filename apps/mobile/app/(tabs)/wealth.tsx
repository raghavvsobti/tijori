import { useEffect, useState } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Text } from '../../components/text';
import { useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, GroupLabel, Row, Screen, Segmented } from '../../components/ui';
import { Donut, TrendLine } from '../../components/charts';
import { useAppState } from '../../lib/app-state';
import { HISTORY_KEY, recordHistory, series, type History } from '../../lib/assets';
import { balanceAsOf } from '../../lib/clock';
import { usePersisted } from '../../lib/persisted';
import { todayIso } from '../../lib/plans';
import { CURRENCY_NAME } from '../../lib/present';
import { tone, useTheme } from '../../lib/theme';
import { useNetWorth } from '../../lib/use-networth';
import { DEFAULT_FX, FX_KEY, combine, rateFor, type FxConfig } from '../../lib/fx';
import { METAL_RATES_KEY, type MetalRates } from '../../lib/metals';

const HREF: Record<string, string> = {
  accounts: '/banks',
  deposits: '/deposits',
  sips: '/sips',
  stocks: '/stocks',
  property: '/properties',
  metals: '/assets?group=metals',
  other: '/assets?group=other',
  lent: '/give-take',
  loans: '/properties',
  emis: '/loans',
  owed: '/give-take',
};

/** Records today's net worth per currency once the numbers settle, for the trend line. */
export function NetWorthSnapshot() {
  const { settings } = useAppState();
  const { byCurrency } = useNetWorth();
  const [history, setHistory] = usePersisted<History>(settings, HISTORY_KEY, {});
  const today = todayIso();
  const totals = Object.fromEntries(Object.values(byCurrency).map((b) => [b.currency, b.total]));
  const key = JSON.stringify(totals);
  useEffect(() => {
    if (!Object.keys(totals).length || JSON.stringify(history[today] ?? {}) === key) return;
    setHistory(recordHistory(history, today, totals));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, today]);
  return null;
}

/** Net worth: what you own minus what you owe, per currency, with its trend and breakup. */
export default function NetWorth() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { accounts, store, settings } = useAppState();
  const { currencies, byCurrency } = useNetWorth();
  const [history] = usePersisted<History>(settings, HISTORY_KEY, {});
  const [fx] = usePersisted<FxConfig>(settings, FX_KEY, DEFAULT_FX);
  const [live] = usePersisted<MetalRates | null>(settings, METAL_RATES_KEY, null);
  const combined = combine(Object.fromEntries(currencies.map((x) => [x, byCurrency[x]?.total ?? 0])), fx, live);
  const [cur, setCur] = useState<CurrencyCode | null>(null);
  const c = cur && currencies.includes(cur) ? cur : (currencies[0] ?? 'INR');
  const b = byCurrency[c];
  const fmt = (m: number) => formatMoney(money(m, c));
  const points = series(history, c).slice(-90);
  const first = points[0]?.minor;
  const change = b && first !== undefined && points.length > 1 ? b.total - first : null;
  const chartW = Math.min(width, 520) - 64;
  const now = balanceAsOf();
  const entries = store.entries();
  const cardDues = accounts
    .filter((a) => a.currency === c && a.kind === 'card')
    .map((a) => ({ a, owed: Math.max(0, -balanceOf(a.id, a.currency, entries, now).minor) }))
    .filter((x) => x.owed > 0);
  const held = accounts.filter((a) => a.currency === c).map((a) => ({ a, bal: balanceOf(a.id, a.currency, entries, now) }));
  const positive = b ? b.assets.filter((x) => x.minor > 0) : [];

  return (
    <Screen title="Net worth" actions={<CircleButton testID="wealth.add" icon="plus" label="Add investment" onPress={() => router.replace('/invest')} />}>
      {currencies.length > 1 ? (
        <Card testID="wealth.combined" style={{ padding: 16, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Total net worth · all currencies</Text>
            <Text style={{ fontSize: 15, color: p.link }} onPress={() => router.push('/fx')}>
              Rates
            </Text>
          </View>
          <Text testID="wealth.combined.value" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.6, color: p.text, fontVariant: ['tabular-nums'] }}>
            {formatMoney(money(combined.minor, fx.base))}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
            {currencies
              .filter((x) => x !== fx.base)
              .map((x) => {
                const r = rateFor(fx, live, x);
                return r ? (
                  <Text key={x} testID={`wealth.combined.${x}`} style={{ fontSize: 20, fontWeight: '600', color: p.text, fontVariant: ['tabular-nums'] }}>
                    {formatMoney(money(Math.round(combined.minor / r.rate), x))}
                  </Text>
                ) : null;
              })}
          </View>
          <Text style={{ fontSize: 13, color: p.sub }}>
            {currencies
              .filter((x) => x !== fx.base)
              .map((x) => {
                const r = rateFor(fx, live, x);
                return r ? `1 ${x} = ${r.rate.toFixed(r.rate < 1 ? 4 : 2)} ${fx.base}${r.typed ? '' : ' live'}` : `${x}: add a rate`;
              })
              .join(' · ')}
          </Text>
        </Card>
      ) : null}
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((x) => ({ key: x, label: x }))} value={c} onChange={setCur} /> : null}

      <Card style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{CURRENCY_NAME[c] ?? c} · Net worth</Text>
        <Text
          testID="wealth.total"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{
            fontSize: 34,
            fontWeight: '700',
            letterSpacing: -0.6,
            color: p.text,
            fontVariant: ['tabular-nums'],
          }}
        >
          {fmt(b?.total ?? 0)}
        </Text>
        {change !== null ? (
          <Text
            style={{
              fontSize: 15,
              fontWeight: '600',
              color: change >= 0 ? p.pos : p.neg,
            }}
          >
            {change >= 0 ? '+' : '−'}
            {fmt(Math.abs(change))} <Text style={{ fontWeight: '400', color: p.sub }}>since {points[0]!.date}</Text>
          </Text>
        ) : (
          <Text style={{ fontSize: 13, color: p.sub }}>Tijori notes this every day. The trend fills in from tomorrow.</Text>
        )}
        {points.length > 1 ? (
          <View style={{ marginTop: 8 }}>
            <TrendLine testID="wealth.trend" values={points.map((x) => x.minor)} labels={points.map((x) => x.date)} format={fmt} width={chartW} height={80} color={change !== null && change < 0 ? p.neg : p.on} />
          </View>
        ) : null}
      </Card>

      {b && positive.length ? (
        <>
          <GroupLabel>Breakup</GroupLabel>
          <Card style={{ padding: 16, gap: 14 }}>
            <View style={{ alignItems: 'center' }}>
              <Donut testID="wealth.donut" parts={positive} format={fmt} size={168} stroke={22} />
            </View>
            {b.assets.map((x) => (
              <View key={x.key} testID={`wealth.part.${x.key}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 5,
                    backgroundColor: tone(p, x.tone).fg,
                  }}
                />
                <Text style={{ flex: 1, fontSize: 15, color: p.text }} onPress={() => router.push(HREF[x.key] as never)}>
                  {x.label}
                </Text>
                <Text
                  style={{
                    fontSize: 13,
                    color: p.sub,
                    minWidth: 40,
                    textAlign: 'right',
                  }}
                >
                  {b.assetsMinor > 0 && x.minor > 0 ? `${Math.round((x.minor / b.assetsMinor) * 100)}%` : ''}
                </Text>
                <Text
                  style={{
                    fontSize: 15,
                    fontWeight: '600',
                    color: x.minor < 0 ? p.neg : p.text,
                    minWidth: 96,
                    textAlign: 'right',
                  }}
                >
                  {fmt(x.minor)}
                </Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}

      {b?.liabilities.length || cardDues.length ? (
        <>
          <GroupLabel>You owe</GroupLabel>
          <Card>
            {(b?.liabilities ?? [])
              .filter((x) => x.key !== 'cards')
              .map((x, i) => (
                <Row
                  key={x.key}
                  icon={x.key === 'loans' ? 'home2' : x.key === 'emis' ? 'bills' : 'givetake'}
                  iconTone="red"
                  title={x.label}
                  value={`−${fmt(x.minor)}`}
                  chevron
                  onPress={() => router.push(HREF[x.key] as never)}
                  last={i === (b?.liabilities ?? []).filter((y) => y.key !== 'cards').length - 1 && cardDues.length === 0}
                />
              ))}
            {cardDues.map(({ a, owed }, i) => (
              <Row
                key={a.id}
                testID={`wealth.owe.${a.id}`}
                icon="card"
                iconTone="purple"
                title={a.last4 ? `${a.institution} ••${a.last4}` : a.institution}
                meta="Credit card"
                value={`−${fmt(owed)}`}
                chevron
                onPress={() => router.push('/cards')}
                last={i === cardDues.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      <GroupLabel>Accounts</GroupLabel>
      <Card>
        {held.map(({ a, bal }) => (
          <Row
            key={a.id}
            testID={`wealth.account.${a.id}`}
            icon={a.kind === 'cash' ? 'cash' : a.kind === 'card' ? 'card' : a.kind === 'pot' ? 'piggy' : 'bank'}
            iconTone={a.kind === 'cash' ? 'green' : a.kind === 'pot' ? 'pink' : 'blue'}
            title={a.kind === 'cash' ? 'Cash wallet' : a.institution}
            meta={a.kind === 'cash' ? 'Cash' : a.kind === 'pot' ? 'Savings pot' : `${a.kind === 'card' ? 'Credit card' : 'Bank'}${a.last4 ? ` ••${a.last4}` : ''}`}
            trailing={
              <Text
                testID={`wealth.account.${a.id}.balance`}
                style={{
                  fontSize: 15,
                  fontWeight: '600',
                  color: bal.minor < 0 ? p.neg : p.text,
                }}
              >
                {a.kind === 'card' ? (bal.minor < 0 ? `Owed ${formatMoney(money(-bal.minor, a.currency))}` : 'Nothing owed') : formatMoney(bal)}
              </Text>
            }
            onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })}
            chevron
          />
        ))}
        <Row icon="givetake" iconTone="orange" title="Give & Take" meta="Money you lent or owe" chevron onPress={() => router.push('/give-take')} />
        <Row testID="wealth.loans" icon="bills" iconTone="red" title="Card loans" meta="EMIs and what is left" chevron onPress={() => router.push('/loans')} />
        <Row testID="wealth.cards" icon="card" iconTone="purple" title="Credit cards" meta="Bills, limits and due dates" chevron onPress={() => router.push('/cards')} />
        <Row testID="wealth.add-card" icon="plus" iconTone="purple" title="Add a credit card" meta="Track what you owe on it" chevron onPress={() => router.push({ pathname: '/bank', params: { kind: 'card' } })} />
        <Row icon="bank" iconTone="blue" title="Banks & accounts" meta="Add a bank or change one" chevron onPress={() => router.push('/banks')} last />
      </Card>
    </Screen>
  );
}
