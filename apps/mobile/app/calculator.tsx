import { useEffect, useMemo, useState } from 'react';
import { Pressable, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { PairBars } from '../components/charts';
import { Slider } from '../components/slider';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { calculate, cagrFromHistory, sipBacktest, solveFor, type CalcInput, type CalcMode, type Freq, type Solve } from '../lib/calc';
import { mfapiUrl, parseMfapi } from '../lib/holdings';
import { useTheme } from '../lib/theme';

const SOLVES: { key: Solve; title: string; hint: string }[] = [
  { key: 'value', title: 'Final amount', hint: 'What it grows to' },
  { key: 'amount', title: 'Amount to invest', hint: 'For a target' },
  { key: 'rate', title: 'Interest needed', hint: 'Rate for a target' },
  { key: 'years', title: 'Time needed', hint: 'Years to a target' },
];
const FREQ_LABEL: Record<Freq, string> = { 12: 'Monthly', 4: 'Quarterly', 2: 'Half-yearly', 1: 'Yearly' };

/** Investment calculator: SIP (with step-up), one-time, FD (reinvest or pay out) and RD. Pick what to
 *  find first: the final amount, the amount to invest, the rate, or the time to a target. */
export default function Calculator() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ rate?: string; name?: string; code?: string; mode?: CalcMode }>();
  const { accounts } = useAppState();
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'INR'])];
  const [cur, setCur] = useState<CurrencyCode>(currencies[0] ?? 'INR');
  const [solve, setSolve] = useState<Solve>('value');
  const [mode, setMode] = useState<CalcMode>(params.mode ?? 'sip');
  const [amount, setAmount] = useState(5000);
  const [lump, setLump] = useState(100_000);
  const [rate, setRate] = useState(params.rate ? Math.round(Number(params.rate) * 10) / 10 : 12);
  const [years, setYears] = useState(5);
  const [stepUp, setStepUp] = useState(0);
  const [inflation, setInflation] = useState(0);
  const [target, setTarget] = useState(1_000_000);
  const [compounding, setCompounding] = useState<Freq>(4);
  const [interest, setInterest] = useState<'reinvest' | 'payout'>('reinvest');
  const [payoutFreq, setPayoutFreq] = useState<Freq>(4);
  const [showTable, setShowTable] = useState(false);
  const [history, setHistory] = useState<[string, number][]>([]);
  const [backYears, setBackYears] = useState(3);
  const fmt = (x: number) => formatMoney(money(Math.round(x * 100), cur));
  const monthlyMode = mode === 'sip' || mode === 'rd';
  const amt = monthlyMode ? amount : lump;
  const setAmt = monthlyMode ? setAmount : setLump;
  const chartW = Math.min(width, 520) - 64;

  useEffect(() => {
    if (!params.code) return;
    fetch(mfapiUrl(params.code))
      .then((r) => r.json())
      .then((j) => setHistory(parseMfapi(j)))
      .catch(() => setHistory([]));
  }, [params.code]);

  const base: CalcInput = {
    mode,
    amount: amt,
    ratePct: rate,
    years,
    ...(mode === 'sip' && stepUp ? { stepUpPct: stepUp } : {}),
    ...(mode === 'fd' || mode === 'rd' ? { compounding } : {}),
    ...(mode === 'fd' ? { interest, payoutFreq } : {}),
    ...(inflation ? { inflationPct: inflation } : {}),
  };
  const solved = solve === 'value' ? null : solveFor(solve, base, target);
  const input: CalcInput | null = solve === 'value' ? base : solved === null ? null : { ...base, ...(solve === 'amount' ? { amount: solved } : solve === 'rate' ? { ratePct: solved } : { years: solved }) };
  const res = useMemo(() => (input ? calculate(input) : null), [JSON.stringify(input)]);

  const groups = (() => {
    if (!res) return [];
    const s = res.schedule;
    const pick = s.length <= 10 ? s : s.filter((_, i) => i % Math.ceil(s.length / 10) === Math.ceil(s.length / 10) - 1 || i === s.length - 1);
    return pick.map((x) => ({ label: `${Number(x.year.toFixed(1))}Y`, a: x.invested, b: x.value + x.paidOut }));
  })();
  const yrsText = (y: number) => {
    const m = Math.round(y * 12);
    return `${Math.floor(m / 12)} year${Math.floor(m / 12) === 1 ? '' : 's'}${m % 12 ? ` ${m % 12} month${m % 12 === 1 ? '' : 's'}` : ''}`;
  };
  const answer =
    solve === 'value' || !res
      ? null
      : solved === null
        ? 'Not reachable with these numbers. Raise the amount, rate or time.'
        : solve === 'amount'
          ? `Invest ${fmt(solved)}${monthlyMode ? ' a month' : ' once'}`
          : solve === 'rate'
            ? `You need ${solved.toFixed(2)}% a year`
            : `It takes ${yrsText(solved)}`;

  const field = (label: string, value: number, set: (v: number) => void, min: number, max: number, step: number, unit: 'money' | 'pct' | 'yrs', testID: string) => (
    <View key={testID} style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 15, color: p.sub }}>{label}</Text>
        <View style={{ width: 160, flexShrink: 0, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', backgroundColor: p.fill, borderRadius: 10, paddingHorizontal: 10 }}>
          {unit === 'money' ? <Text style={{ fontSize: 16, fontWeight: '600', color: p.sub }}>{cur} </Text> : null}
          <TextInput
            testID={`calc.${testID}`}
            value={String(value)}
            onChangeText={(t) => {
              const n = Number(t.replace(/,/g, ''));
              if (Number.isFinite(n)) set(n);
            }}
            keyboardType="decimal-pad"
            style={{ ...noOutline, flex: 1, minWidth: 0, width: 40, paddingVertical: 6, fontSize: 17, fontWeight: '700', color: p.text, textAlign: 'right' }}
          />
          {unit !== 'money' ? <Text style={{ fontSize: 16, fontWeight: '600', color: p.sub }}>{unit === 'pct' ? ' %' : ' yrs'}</Text> : null}
        </View>
      </View>
      <Slider value={value} min={min} max={max} step={step} onChange={set} testID={`calc.${testID}.slider`} />
    </View>
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  return (
    <SheetScreen testID="calc.screen" title={params.name ? 'Fund calculator' : 'Return calculator'} left={<NavLink label="Close" onPress={close} />}>
      {params.name ? <Text style={{ marginHorizontal: 4, fontSize: 15, fontWeight: '600', color: p.text }}>{params.name}</Text> : null}

      <GroupLabel>What do you want to find?</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SOLVES.map((s) => {
          const on = solve === s.key;
          return (
            <Pressable key={s.key} testID={`calc.solve.${s.key}`} onPress={() => setSolve(s.key)} style={{ flexBasis: '48%', flexGrow: 1, padding: 12, borderRadius: 14, backgroundColor: on ? p.accent : p.card, gap: 2 }}>
              <Text style={{ fontSize: 15, fontWeight: '700', color: on ? '#fff' : p.text }}>{s.title}</Text>
              <Text style={{ fontSize: 12, color: on ? 'rgba(255,255,255,0.85)' : p.sub }}>{s.hint}</Text>
            </Pressable>
          );
        })}
      </View>

      <Segmented<CalcMode>
        testID="calc.mode"
        options={[
          { key: 'sip', label: 'SIP' },
          { key: 'lumpsum', label: 'One-time' },
          { key: 'fd', label: 'FD' },
          { key: 'rd', label: 'RD' },
        ]}
        value={mode}
        onChange={setMode}
      />
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={cur} onChange={setCur} /> : null}

      {mode === 'fd' ? (
        <>
          <Segmented<'reinvest' | 'payout'>
            testID="calc.interest"
            options={[
              { key: 'reinvest', label: 'Reinvest interest' },
              { key: 'payout', label: 'Take interest out' },
            ]}
            value={interest}
            onChange={setInterest}
          />
          {interest === 'payout' ? (
            <Segmented<string> testID="calc.payout" options={([12, 4, 1] as Freq[]).map((f) => ({ key: String(f), label: `${FREQ_LABEL[f]} payout` }))} value={String(payoutFreq)} onChange={(v) => setPayoutFreq(Number(v) as Freq)} />
          ) : null}
        </>
      ) : null}
      {(mode === 'fd' && interest === 'reinvest') || mode === 'rd' ? (
        <Segmented<string> testID="calc.compounding" options={([12, 4, 2, 1] as Freq[]).map((f) => ({ key: String(f), label: FREQ_LABEL[f] }))} value={String(compounding)} onChange={(v) => setCompounding(Number(v) as Freq)} />
      ) : null}

      <Card style={{ padding: 16, gap: 14 }}>
        {solve !== 'value' ? field('Target amount', target, setTarget, 10_000, 50_000_000, 10_000, 'money', 'target') : null}
        {solve !== 'amount' ? field(monthlyMode ? 'Monthly investment' : 'One-time investment', amt, setAmt, monthlyMode ? 500 : 5000, monthlyMode ? 200_000 : 10_000_000, monthlyMode ? 500 : 5000, 'money', 'amount') : null}
        {solve !== 'rate' ? field(mode === 'fd' || mode === 'rd' ? 'Interest rate (p.a.)' : 'Expected return (p.a.)', rate, setRate, 1, 30, 0.1, 'pct', 'rate') : null}
        {solve !== 'years' ? field('Time period', years, setYears, 1, 40, 1, 'yrs', 'years') : null}
        {mode === 'sip' ? field('Step-up every year', stepUp, setStepUp, 0, 25, 1, 'pct', 'stepup') : null}
        {field('Inflation (0 = off)', inflation, setInflation, 0, 12, 0.5, 'pct', 'inflation')}
      </Card>

      {res ? (
        <Card testID="calc.result" style={{ padding: 16, gap: 12 }}>
          {answer ? (
            <Text testID="calc.answer" style={{ fontSize: 22, fontWeight: '700', color: p.text, textAlign: 'center' }}>
              {answer}
            </Text>
          ) : null}
          {groups.length ? (
            <View style={{ alignItems: 'center' }}>
              <PairBars groups={groups} width={chartW} colorA={p.sub2} colorB={p.accent} />
            </View>
          ) : null}
          <View style={{ height: 0.5, backgroundColor: p.sep }} />
          {[
            [p.sub2, 'Total investment', fmt(res.invested)],
            ...(input?.mode === 'fd' && input.interest === 'payout'
              ? [
                  [p.accent, `Interest paid out (${fmt(res.payoutEach ?? 0)} ${FREQ_LABEL[payoutFreq].toLowerCase()})`, fmt(res.paidOut)],
                  [p.accent, 'Deposit back at the end', fmt(res.value)],
                ]
              : [[p.accent, 'Would’ve become', fmt(res.value)]]),
          ].map(([dot, k, v]) => (
            <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot }} />
              <Text style={{ flex: 1, fontSize: 15, color: p.sub }}>{k}</Text>
              <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{v}</Text>
            </View>
          ))}
          <View style={{ height: 0.5, backgroundColor: p.sep }} />
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, color: p.sub }}>Total gain</Text>
            <Text testID="calc.gain" style={{ fontSize: 16, fontWeight: '700', color: res.gain >= 0 ? p.pos : p.neg }}>
              {res.gain >= 0 ? '+' : '−'}
              {fmt(Math.abs(res.gain))} ({res.gainPct >= 0 ? '+' : ''}
              {res.gainPct.toFixed(2)}%)
            </Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 15, color: p.sub }}>Yearly return (CAGR)</Text>
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{res.cagrPct.toFixed(2)}%</Text>
          </View>
          {res.realValue !== undefined ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 15, color: p.sub }}>In today’s money</Text>
              <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{fmt(res.realValue)}</Text>
            </View>
          ) : null}
          <NavLink label={showTable ? 'Hide year by year' : 'Show year by year'} onPress={() => setShowTable(!showTable)} />
          {showTable
            ? res.schedule.map((y) => (
                <View key={y.year} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ width: 54, fontSize: 13, color: p.sub }}>Year {Number(y.year.toFixed(1))}</Text>
                  <Text style={{ flex: 1, fontSize: 13, color: p.sub, textAlign: 'right' }}>{fmt(y.invested)}</Text>
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: '600', color: p.text, textAlign: 'right' }}>{fmt(y.value + y.paidOut)}</Text>
                </View>
              ))
            : null}
        </Card>
      ) : answer ? (
        <Card style={{ padding: 16 }}>
          <Text testID="calc.answer" style={{ fontSize: 15, color: p.neg }}>
            {answer}
          </Text>
        </Card>
      ) : null}

      {history.length > 1 && (mode === 'sip' || mode === 'lumpsum') ? (
        <>
          <GroupLabel>With this fund’s real NAVs</GroupLabel>
          <Card style={{ padding: 16, gap: 10 }}>
            <Segmented<string> options={[1, 3, 5, 10].map((y) => ({ key: String(y), label: `${y}Y` }))} value={String(backYears)} onChange={(v) => setBackYears(Number(v))} />
            {(() => {
              const b = mode === 'sip' ? sipBacktest(history, amount, backYears) : null;
              const cagr = cagrFromHistory(history, backYears);
              const lumpValue = cagr !== null ? lump * Math.pow(1 + cagr / 100, backYears) : null;
              if (mode === 'sip' && !b) return <Text style={{ fontSize: 15, color: p.sub }}>This fund is younger than {backYears} years.</Text>;
              if (mode === 'lumpsum' && lumpValue === null) return <Text style={{ fontSize: 15, color: p.sub }}>This fund is younger than {backYears} years.</Text>;
              const inv = b ? b.invested : lump;
              const val = b ? b.value : lumpValue!;
              return (
                <>
                  <Text style={{ fontSize: 15, color: p.sub }}>
                    {mode === 'sip' ? `${fmt(amount)} every month for the last ${backYears} years` : `${fmt(lump)} put in ${backYears} years ago`}
                  </Text>
                  <Text testID="calc.backtest" style={{ fontSize: 22, fontWeight: '700', color: p.text }}>
                    {fmt(val)}
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: '600', color: val >= inv ? p.pos : p.neg }}>
                    {val >= inv ? '+' : '−'}
                    {fmt(Math.abs(val - inv))} on {fmt(inv)}
                    {cagr !== null ? ` · fund ${cagr.toFixed(2)}% a year` : ''}
                  </Text>
                </>
              );
            })()}
          </Card>
        </>
      ) : null}
      <Text style={{ marginHorizontal: 16, fontSize: 13, color: p.sub }}>Estimates for planning. Funds do not grow at a fixed rate, and tax is not counted.</Text>
    </SheetScreen>
  );
}
