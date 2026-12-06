import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, Row, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { MARKET_CURRENCY, STOCKS_KEY, stockValue, type Market, type Stock } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { PRICE_STATUS_KEY, syncPrices, type PriceStatus } from '../lib/price-sync';
import { whenLabel } from '../lib/present';
import { useTheme } from '../lib/theme';

const MARKETS: Market[] = ['India', 'US', 'UAE'];

/** Share holdings per market, each in its own currency: value, gain, price per share. */
export default function Stocks() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const [status] = usePersisted<PriceStatus | null>(settings, PRICE_STATUS_KEY, null);
  const [busy, setBusy] = useState(false);
  const held = MARKETS.filter((m) => stocks.some((s) => s.market === m));
  const [market, setMarket] = useState<Market>(held[0] ?? 'India');
  const list = stocks.filter((s) => s.market === market);
  const c = MARKET_CURRENCY[market];
  const fmt = (minor: number) => formatMoney(money(minor, c));
  const value = list.reduce((s, x) => s + stockValue(x).value.minor, 0);
  const invested = list.reduce((s, x) => s + x.investedMinor, 0);
  const gain = value - invested;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));

  return (
    <SheetScreen testID="stocks.screen" title="Stocks" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="stocks.add" icon="plus" label="Add stock" onPress={() => router.push({ pathname: '/stock', params: { market } })} />}>
      <Segmented<Market> options={MARKETS.map((m) => ({ key: m, label: `${m} · ${MARKET_CURRENCY[m]}` }))} value={market} onChange={setMarket} />
      {list.length === 0 ? (
        <Card>
          <Empty title={`No ${market} stocks yet`} body="Add shares with what you paid. Update the price whenever you like." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add stock" onPress={() => router.push({ pathname: '/stock', params: { market } })} />
          </View>
        </Card>
      ) : (
        <>
          <Card style={{ padding: 16, gap: 4 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Value · {c}</Text>
            <Text style={{ fontSize: 30, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>{fmt(value)}</Text>
            <Text style={{ fontSize: 15, fontWeight: '600', color: gain >= 0 ? p.pos : p.neg }}>
              {gain >= 0 ? '+' : '−'}
              {fmt(Math.abs(gain))} · {invested ? ((Math.abs(gain) / invested) * 100).toFixed(1) : '0.0'}%
            </Text>
            <Text style={{ fontSize: 13, color: p.sub }}>{fmt(invested)} invested</Text>
          </Card>
          <Card>
            {list.map((s, i) => {
              const v = stockValue(s);
              return (
                <Row
                  key={s.id}
                  testID={`stocks.row.${s.symbol}`}
                  icon="insights"
                  iconTone={v.gain.minor >= 0 ? 'green' : 'red'}
                  title={s.symbol}
                  meta={`${s.units} shares · ${fmt(s.priceMinor)} each${s.priceAt ? '' : ' · typed'}`}
                  trailing={
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{fmt(v.value.minor)}</Text>
                      <Text style={{ fontSize: 12, fontWeight: '600', color: v.gain.minor >= 0 ? p.pos : p.neg }}>
                        {v.gain.minor >= 0 ? '+' : '−'}
                        {Math.abs(v.gainPct).toFixed(1)}%
                      </Text>
                    </View>
                  }
                  onPress={() => router.push({ pathname: '/stock', params: { id: s.id } })}
                  last={i === list.length - 1}
                />
              );
            })}
          </Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 4, gap: 12 }}>
            <Text testID="stocks.status" style={{ flex: 1, fontSize: 13, lineHeight: 18, color: p.sub }}>
              {busy
                ? 'Updating prices…'
                : status && status.updated > 0
                  ? `Prices from Yahoo Finance, updated ${whenLabel(status.at, new Date())}. NSE prices run about 15 minutes late.`
                  : status
                    ? 'Could not reach the price service. Showing the last prices.'
                    : 'Prices update once a day when you open Tijori.'}
            </Text>
            <Pressable
              testID="stocks.refresh"
              disabled={busy}
              onPress={() => {
                setBusy(true);
                void syncPrices(settings, true).finally(() => setBusy(false));
              }}
              hitSlop={8}
            >
              <Text style={{ fontSize: 15, fontWeight: '600', color: busy ? p.chev : p.accent }}>Update now</Text>
            </Pressable>
          </View>
        </>
      )}
    </SheetScreen>
  );
}
