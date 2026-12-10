import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { TrendLine } from '../components/charts';
import { FormInput, FormRow, num } from '../components/form';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { mfapiUrl, parseMfapi } from '../lib/holdings';
import { cagrFromHistory } from '../lib/calc';
import { SIPS_KEY, STOCKS_KEY, nextSipDate, type Sip, type Stock } from '../lib/investments';
import { todayIso } from '../lib/plans';
import { usePersisted } from '../lib/persisted';
import { foldRows, fundRow, seriesChange, stockRow } from '../lib/portfolio';
import { fetchSeries, yahooSymbol, type ChartRange, type Fetcher } from '../lib/prices';
import { useTheme } from '../lib/theme';

const STOCK_RANGES: { key: ChartRange; label: string }[] = [
  { key: '1d', label: '1D' },
  { key: '5d', label: '1W' },
  { key: '1mo', label: '1M' },
  { key: '6mo', label: '6M' },
  { key: '1y', label: '1Y' },
  { key: '5y', label: '5Y' },
  { key: 'max', label: 'All' },
];
type FundRange = '1m' | '6m' | '1y' | '3y' | '5y' | 'all';
const FUND_RANGES: { key: FundRange; label: string; days: number }[] = [
  { key: '1m', label: '1M', days: 31 },
  { key: '6m', label: '6M', days: 183 },
  { key: '1y', label: '1Y', days: 366 },
  { key: '3y', label: '3Y', days: 1096 },
  { key: '5y', label: '5Y', days: 1827 },
  { key: 'all', label: 'All', days: 100_000 },
];
const http = fetch as unknown as Fetcher;

/** One share or fund, like a broker app: price, today's move, a chart with ranges, and your holding. */
export default function Holding() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { kind, id, ids } = useLocalSearchParams<{ kind: 'stock' | 'fund'; id: string; ids?: string }>();
  const { settings } = useAppState();
  const [stocks] = usePersisted<Stock[]>(settings, STOCKS_KEY, []);
  const [sips, setSips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const stock = kind === 'stock' ? stocks.find((s) => s.id === id) : undefined;
  const group = kind === 'fund' ? (ids ? ids.split(',') : [id]).map((x) => sips.find((s) => s.id === x)).filter((x): x is Sip => !!x) : [];
  // the folio with a scheme code drives the chart; every folio of the scheme adds to "Your holding"
  const fund = group.find((f) => f.schemeCode) ?? group[0];
  const row = stock ? stockRow(stock) : group.length ? (group.length > 1 ? foldRows(group.map(fundRow), () => 'all')[0]! : fundRow(group[0]!)) : null;
  const [sRange, setSRange] = useState<ChartRange>('1y');
  const [fRange, setFRange] = useState<FundRange>('1y');
  const [series, setSeries] = useState<number[]>([]);
  const [navHistory, setNavHistory] = useState<[string, number][]>([]);
  const [loading, setLoading] = useState(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace(kind === 'fund' ? '/sips' : '/stocks'));
  const chartW = Math.min(width, 520) - 64;

  useEffect(() => {
    if (!stock) return;
    let live = true;
    setLoading(true);
    void fetchSeries(yahooSymbol(stock), sRange, http).then((v) => {
      if (!live) return;
      setSeries(v);
      setLoading(false);
    });
    return () => {
      live = false;
    };
  }, [stock?.symbol, stock?.market, sRange]);

  useEffect(() => {
    if (!fund?.schemeCode) return;
    let live = true;
    setLoading(true);
    fetch(mfapiUrl(fund.schemeCode))
      .then((r) => r.json())
      .then((j) => live && setNavHistory(parseMfapi(j)))
      .catch(() => live && setNavHistory([]))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [fund?.schemeCode]);

  if (!row) {
    return (
      <SheetScreen title="Holding" left={<NavLink label="Close" onPress={close} />}>
        <Text style={{ fontSize: 15, color: p.sub }}>This holding is gone.</Text>
      </SheetScreen>
    );
  }

  const c = row.currency;
  const fmt = (m: number) => formatMoney(money(m, c));
  const signed = (m: number) => `${m > 0 ? '+' : m < 0 ? '−' : ''}${fmt(Math.abs(m))}`;
  const pct = (x: number | null) => (x === null ? '' : `${x > 0 ? '+' : x < 0 ? '−' : ''}${Math.abs(x).toFixed(2)}%`);
  const tint = (x: number | null) => (x === null || x === 0 ? p.sub : x > 0 ? p.pos : p.neg);

  // Funds: the chart and 1D come from the NAV history when Tijori has it.
  const cutoff = new Date(Date.now() - FUND_RANGES.find((r) => r.key === fRange)!.days * 86_400_000).toISOString().slice(0, 10);
  const fundPoints = navHistory.filter(([d]) => d >= cutoff).map(([, v]) => v);
  const values = stock ? series : fundPoints;
  const change = seriesChange(values);
  const last2 = navHistory.slice(-2);
  const fundDay = fund && last2.length === 2 && row.units ? Math.round((last2[1]![1] - last2[0]![1]) * row.units * 100) : row.day;
  const fundDayPct = last2.length === 2 ? ((last2[1]![1] - last2[0]![1]) / last2[0]![1]) * 100 : row.dayPct;
  const day = fund ? fundDay : row.day;
  const dayPct = fund ? fundDayPct : row.dayPct;
  const ltp = fund && last2.length ? Math.round(last2[last2.length - 1]![1] * 100) : fund?.nav ? Math.round(fund.nav * 100) : row.ltpMinor;
  const perUnitDay = stock?.prevCloseMinor ? stock.priceMinor - stock.prevCloseMinor : fund && last2.length === 2 ? Math.round((last2[1]![1] - last2[0]![1]) * 100) : null;

  const stat = (label: string, value: string, color?: string) => (
    <View key={label} style={{ width: '50%', paddingVertical: 8, gap: 2 }}>
      <Text style={{ fontSize: 13, color: p.sub }}>{label}</Text>
      <Text style={{ fontSize: 16, fontWeight: '600', color: color ?? p.text }}>{value}</Text>
    </View>
  );
  const ranges = stock ? STOCK_RANGES : FUND_RANGES;
  const rangeOn = (k: string) => (stock ? sRange === k : fRange === k);

  return (
    <SheetScreen
      testID="holding.screen"
      title={row.code && row.code !== row.name ? row.code : kind === 'fund' ? 'Fund' : 'Stock'}
      left={<NavLink label="Close" onPress={close} />}
      right={<NavLink testID="holding.edit" label="Edit" onPress={() => router.push({ pathname: kind === 'fund' ? '/sip' : '/stock', params: { id: row.id } })} />}
    >
      <View style={{ gap: 4, paddingHorizontal: 4 }}>
        <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{row.name}</Text>
        <Text testID="holding.ltp" style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.5, color: p.text, fontVariant: ['tabular-nums'] }}>
          {ltp ? fmt(ltp) : '–'}
        </Text>
        <Text testID="holding.daychange" style={{ fontSize: 15, fontWeight: '600', color: tint(dayPct) }}>
          {perUnitDay !== null ? `${signed(perUnitDay)} (${pct(dayPct)}) today` : 'Today’s move shows after the next update'}
        </Text>
      </View>

      <Card style={{ padding: 16, gap: 12 }}>
        <View style={{ height: 150, justifyContent: 'center', alignItems: 'center' }}>
          {loading ? (
            <ActivityIndicator />
          ) : values.length > 1 ? (
            <TrendLine testID="holding.trend" values={values} width={chartW} height={150} color={(change ?? 0) >= 0 ? p.pos : p.neg} format={(n) => n.toLocaleString(undefined, { maximumFractionDigits: 2 })} />
          ) : (
            <Text style={{ fontSize: 13, color: p.sub, textAlign: 'center' }}>{fund && !fund.schemeCode ? 'The chart needs the fund’s ISIN. Import it from a CAS or Zerodha.' : 'No chart data right now.'}</Text>
          )}
        </View>
        {change !== null ? <Text style={{ fontSize: 13, fontWeight: '600', color: tint(change), textAlign: 'center' }}>{pct(change)} in this period</Text> : null}
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {ranges.map((r) => (
            <Pressable
              key={r.key}
              testID={`holding.range.${r.label}`}
              onPress={() => (stock ? setSRange(r.key as ChartRange) : setFRange(r.key as FundRange))}
              style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: 14, backgroundColor: rangeOn(r.key) ? p.fill : 'transparent' }}
            >
              <Text style={{ fontSize: 13, fontWeight: '600', color: rangeOn(r.key) ? p.text : p.sub }}>{r.label}</Text>
            </Pressable>
          ))}
        </View>
      </Card>

      {fund ? (
        <Pressable
          testID="holding.calc"
          onPress={() =>
            router.push({
              pathname: '/calculator',
              params: { name: row.name, ...(fund.schemeCode ? { code: fund.schemeCode } : {}), ...(navHistory.length ? { rate: String(Number((cagrFromHistory(navHistory, 3) ?? cagrFromHistory(navHistory, 1) ?? 12).toFixed(2))) } : {}) },
            })
          }
          style={{ height: 46, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>Return calculator for this fund</Text>
        </Pressable>
      ) : null}

      {fund ? (
        <SipCard
          key={`${(group.find((f) => f.monthlyMinor > 0) ?? fund).id}-${(group.find((f) => f.monthlyMinor > 0) ?? fund).monthlyMinor}`}
          fund={group.find((f) => f.monthlyMinor > 0) ?? fund}
          onSave={(next) => setSips(sips.map((x) => (x.id === next.id ? next : x)))}
        />
      ) : null}

      <GroupLabel>Your holding</GroupLabel>
      <Card style={{ paddingHorizontal: 16, paddingVertical: 8, flexDirection: 'row', flexWrap: 'wrap' }}>
        {stat(kind === 'fund' ? 'Units' : 'Shares', row.units ? String(Number(row.units.toFixed(3))) : '–')}
        {stat(kind === 'fund' ? 'Avg NAV' : 'Avg price', row.avgMinor ? fmt(row.avgMinor) : '–')}
        {stat('Invested', fmt(row.invested))}
        {stat('Current', fmt(row.current))}
        {stat('Total returns', `${signed(row.returns)} (${pct(row.returnsPct)})`, tint(row.returns))}
        {stat('1D returns', day === null ? '–' : `${signed(day)} (${pct(dayPct)})`, tint(day))}
      </Card>
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>
        {kind === 'fund'
          ? `${fund?.isin ? `ISIN ${fund.isin} · ` : ''}NAV from AMFI${fund?.navDate ? `, ${fund.navDate}` : ''}. Chart from mfapi.in.`
          : `${stock?.isin ? `ISIN ${stock.isin} · ` : ''}Prices from Yahoo Finance${stock?.priceAt ? `, ${stock.priceAt.replace('T', ' ')}` : ''}. NSE runs about 15 minutes late.`}
        {row.source !== 'manual' ? ` Synced from ${row.source === 'cas' ? 'your CAS' : row.source === 'zerodha' ? 'Zerodha' : 'Groww'}.` : ''}
      </Text>
    </SheetScreen>
  );
}

/** Mark a fund as a monthly SIP, so Upcoming and Home show the next instalment. Funds from a CAS or broker start with no SIP. */
function SipCard({ fund, onSave }: { fund: Sip; onSave: (next: Sip) => void }) {
  const { p } = useTheme();
  const on = fund.monthlyMinor > 0;
  const [monthly, setMonthly] = useState(on ? String(fund.monthlyMinor / 100) : '');
  const [day, setDay] = useState(String(fund.day || 5));
  const [error, setError] = useState('');
  const today = todayIso();
  const d = Math.round(num(day));
  const save = () => {
    if (!(num(monthly) > 0)) return setError('Enter the monthly amount');
    if (!(d >= 1 && d <= 28)) return setError('SIP date is a day from 1 to 28');
    setError('');
    onSave({ ...fund, monthlyMinor: Math.round(num(monthly) * 100), day: d });
  };
  const next = on ? nextSipDate(fund, today) : null;
  return (
    <View style={{ gap: 8 }}>
      <GroupLabel>SIP</GroupLabel>
      <Card>
        <FormRow label="Monthly amount">
          <FormInput testID="holding.sip.monthly" value={monthly} onChange={setMonthly} placeholder="0 if no SIP" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Date each month" last>
          <FormInput testID="holding.sip.day" value={day} onChange={setDay} placeholder="1 to 28" keyboard="number-pad" />
        </FormRow>
      </Card>
      <Text testID="holding.sip.next" style={{ marginHorizontal: 16, fontSize: 13, color: error ? p.neg : p.sub }}>
        {error || (next ? `Next instalment ${next}. It shows in Upcoming and on Home.` : 'Not a SIP yet. Add the amount and date to see the next instalment in Upcoming.')}
      </Text>
      <PrimaryButton testID="holding.sip.save" label={on ? 'Update SIP' : 'Set up SIP'} onPress={save} />
      {on ? (
        <Pressable testID="holding.sip.stop" onPress={() => onSave({ ...fund, monthlyMinor: 0 })} style={{ height: 40, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: p.neg }}>Stop SIP</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
