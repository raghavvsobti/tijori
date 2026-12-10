import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, Segmented, SheetScreen } from '../components/ui';
import { HoldingsView } from '../components/holdings';
import { stockRow } from '../lib/portfolio';
import { useAppState } from '../lib/app-state';
import { MARKET_CURRENCY, STOCKS_KEY, type Market, type Stock } from '../lib/investments';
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
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));

  return (
    <SheetScreen
      testID="stocks.screen"
      title="Stocks"
      left={<NavLink label="Close" onPress={close} />}
      right={<CircleButton testID="stocks.add" icon="plus" label="Add stock" onPress={() => router.push({ pathname: '/stock', params: { market } })} />}
    >
      {held.length > 1 ? <Segmented<Market> options={held.map((m) => ({ key: m, label: `${m} · ${MARKET_CURRENCY[m]}` }))} value={market} onChange={setMarket} /> : null}
      {list.length === 0 ? (
        <Card>
          <Empty title={`No ${market} stocks yet`} body="Add shares with what you paid. Update the price whenever you like." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add stock" onPress={() => router.push({ pathname: '/stock', params: { market } })} />
          </View>
        </Card>
      ) : (
        <>
          <HoldingsView
            testID="stocks"
            title="Holdings"
            rows={list.map((x) => ({ ...stockRow(x), tags: x.source && x.source !== 'manual' ? [x.source === 'cas' ? 'CAS' : x.source === 'zerodha' ? 'Zerodha' : 'Groww'] : [] }))}
            currency={c}
            sub={(r) => `${r.units} shares · Avg ${fmt(r.avgMinor)}`}
            onRow={(r) => router.push({ pathname: '/holding', params: { kind: 'stock', id: r.id } })}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: 4, gap: 12 }}>
            <Text testID="stocks.status" style={{ flex: 1, fontSize: 13, lineHeight: 18, color: p.sub }}>
              {busy
                ? 'Updating prices…'
                : status && status.updated > 0
                  ? `Prices from Yahoo Finance, updated ${whenLabel(status.at, new Date())}. NSE prices run about 15 minutes late.`
                  : status
                    ? 'Could not reach the price service. Showing the last prices.'
                    : 'Prices update when you open Tijori, every 15 minutes at most.'}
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
