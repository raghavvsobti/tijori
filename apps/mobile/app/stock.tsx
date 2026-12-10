import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { FormInput, FormRow, num } from '../components/form';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { newId } from '../lib/ids';
import { MARKET_CURRENCY, STOCKS_KEY, stockValue, type Market, type Stock } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { syncPrices } from '../lib/price-sync';
import { useTheme } from '../lib/theme';

/** Add or edit a holding. Type the total paid or the buy price per share; Tijori works out the other. */
export default function StockSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const params = useLocalSearchParams<{ id?: string; market?: string }>();
  const { settings } = useAppState();
  const [stocks, setStocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const ex = stocks.find((s) => s.id === params.id);
  const [market, setMarket] = useState<Market>(ex?.market ?? ((params.market as Market) || 'India'));
  const [symbol, setSymbol] = useState(ex?.symbol ?? '');
  const [units, setUnits] = useState(ex ? String(ex.units) : '');
  const [invested, setInvested] = useState(ex ? String(ex.investedMinor / 100) : '');
  const [price, setPrice] = useState(ex ? String(ex.priceMinor / 100) : '');
  const [error, setError] = useState('');
  const c = MARKET_CURRENCY[market];
  const fmt = (minor: number) => formatMoney(money(minor, c));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/stocks'));
  const u = num(units);
  const buyPer = u > 0 && num(invested) > 0 ? num(invested) / u : NaN;
  const draft: Stock | null =
    u > 0 && num(invested) > 0 && num(price) > 0 ? { id: ex?.id ?? 'draft', symbol: symbol.trim().toUpperCase(), market, units: u, investedMinor: Math.round(num(invested) * 100), priceMinor: Math.round(num(price) * 100) } : null;
  const v = draft ? stockValue(draft) : null;

  const save = () => {
    if (!symbol.trim()) return setError('Add the stock symbol, like HDFCBANK or AAPL');
    if (!draft) return setError('Fill shares, total paid and today’s price');
    // A price the user typed replaces a fetched one; an untouched fetched price keeps its time.
    const samePrice = ex && ex.priceMinor === draft.priceMinor && ex.priceAt;
    const s: Stock = { ...(ex?.isin ? { isin: ex.isin } : {}), ...(ex?.name ? { name: ex.name } : {}), ...(ex?.source ? { source: ex.source } : {}), ...draft, id: ex?.id ?? newId('stk'), ...(samePrice ? { priceAt: ex.priceAt! } : {}) };
    setStocks(ex ? stocks.map((x) => (x.id === ex.id ? s : x)) : [...stocks, s]);
    // A new holding gets today's price right away instead of waiting for tomorrow's run.
    if (!ex) void syncPrices(settings, true);
    close();
  };

  return (
    <SheetScreen testID="stock.screen" title={ex ? ex.symbol : 'New stock'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="stock.save" label="Save" bold onPress={save} />}>
      {!ex ? <Segmented<Market> options={(['India', 'US', 'UAE'] as Market[]).map((m) => ({ key: m, label: m }))} value={market} onChange={setMarket} /> : null}
      <Card>
        <FormRow label="Symbol">
          <FormInput testID="stock.symbol" value={symbol} onChange={setSymbol} placeholder={market === 'US' ? 'AAPL' : market === 'UAE' ? 'EMAAR' : 'HDFCBANK'} caps />
        </FormRow>
        <FormRow label="Shares">
          <FormInput testID="stock.units" value={units} onChange={setUnits} placeholder="0" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Total paid">
          <FormInput testID="stock.invested" value={invested} onChange={setInvested} placeholder={`${c} with charges`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Buy price / share">
          <FormInput value={Number.isFinite(buyPer) ? buyPer.toFixed(2) : ''} onChange={(t) => (u > 0 && num(t) > 0 ? setInvested((num(t) * u).toFixed(2)) : undefined)} placeholder="Or type this" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Price now" last>
          <FormInput testID="stock.price" value={price} onChange={setPrice} placeholder={`${c} per share`} keyboard="decimal-pad" />
        </FormRow>
      </Card>
      {v ? (
        <>
          <GroupLabel>Now</GroupLabel>
          <Card style={{ padding: 16, gap: 6 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 15, color: p.sub }}>Value</Text>
              <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{fmt(v.value.minor)}</Text>
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 15, color: p.sub }}>Gain</Text>
              <Text style={{ fontSize: 15, fontWeight: '600', color: v.gain.minor >= 0 ? p.pos : p.neg }}>
                {v.gain.minor >= 0 ? '+' : '−'}
                {fmt(Math.abs(v.gain.minor))} · {Math.abs(v.gainPct).toFixed(1)}%
              </Text>
            </View>
          </Card>
        </>
      ) : null}
      {error ? (
        <Text testID="stock.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {ex ? (
        <Pressable
          onPress={() => {
            setStocks(stocks.filter((s) => s.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete stock</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
