import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, type CurrencyCode } from '@tijori/core';
import { Text, TextInput } from '../components/text';
import { Card, GroupLabel, NavLink, PrimaryButton, Row, Segmented, SheetScreen, noOutline } from '../components/ui';
import { afford, workTime } from '../lib/afford';
import { useAppState } from '../lib/app-state';
import { BILLS_KEY, type Bill } from '../lib/bills';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { budgetRows, budgetTotal, todayIso } from '../lib/plans';
import { billsDueThisMonth, safeToSpend } from '../lib/safe-spend';
import { tone, useTheme } from '../lib/theme';

/** "Can I afford it?": type a price, see what it does to the balance, the month's budget and how long the money lasts. */
export default function AffordScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const { store, settings, accounts, netWorthByCurrency, version } = useAppState();
  const [budgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const [bills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const currencies = useMemo(() => [...new Set(accounts.map((a) => a.currency))], [accounts]);
  const [picked, setPicked] = useState<CurrencyCode | null>(null);
  const currency = picked ?? currencies[0];
  const [text, setText] = useState('');
  const priceMinor = Math.round(Number(text.replace(/,/g, '')) * 100);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const result = useMemo(() => {
    if (!currency || !Number.isFinite(priceMinor) || priceMinor <= 0) return null;
    const now = new Date();
    const today = todayIso(now);
    const entries = store.entries();
    const total = budgetTotal(budgetRows(budgets, entries, currency, now));
    const billsMinor = billsDueThisMonth(bills, currency, today);
    const daysLeft = safeToSpend(0, 0, 0, 0, today).days;
    return afford({ priceMinor, currency, balanceMinor: netWorthByCurrency[currency] ?? 0, entries, today, billsMinor, daysLeft, ...(total.limit ? { budget: { limitMinor: total.limit, spentMinor: total.spent } } : {}) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [priceMinor, currency, budgets, bills, version, netWorthByCurrency]);

  const shade = !result ? p.sub : result.verdict === 'yes' ? p.pos : result.verdict === 'tight' ? tone(p, 'orange').fg : p.neg;
  const money = (minor: number) => formatMoney({ minor, currency: currency! });

  return (
    <SheetScreen testID="afford.screen" title="Can I afford it?" left={<NavLink testID="afford.close" label="Close" onPress={close} />}>
      {currencies.length > 1 && currency ? <Segmented testID="afford.currency" value={currency} onChange={setPicked} options={currencies.map((c) => ({ key: c, label: c }))} /> : null}
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 14, paddingBottom: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>What does it cost?</Text>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ fontSize: 24, fontWeight: '600', color: p.sub }}>{currency ?? ''}</Text>
          <TextInput
            testID="afford.amount"
            value={text}
            onChangeText={setText}
            placeholder="0.00"
            placeholderTextColor={p.chev}
            keyboardType="decimal-pad"
            autoFocus
            style={{ ...noOutline, minWidth: 160, fontSize: 56, fontWeight: '700', letterSpacing: -1, color: p.text, textAlign: 'center', padding: 0 }}
          />
        </View>
      </View>

      {!currency ? <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center' }}>Add an account first.</Text> : null}

      {result ? (
        <>
          <Card style={{ padding: 18, gap: 6, borderWidth: 1.5, borderColor: shade }}>
            <Text testID="afford.verdict" style={{ fontSize: 24, lineHeight: 29, fontWeight: '800', letterSpacing: -0.4, color: shade }}>
              {result.headline}
            </Text>
            <Text style={{ fontSize: 15, lineHeight: 21, color: p.text }}>{result.why}</Text>
          </Card>

          {result.workHours !== null || result.daysOfSpending !== null ? (
            <>
              <GroupLabel>What it really costs you</GroupLabel>
              <Card>
                {result.workHours !== null ? <Row testID="afford.work" title={workTime(result.workHours)} meta="Of your work, at your income of the last 3 months" last={result.daysOfSpending === null} /> : null}
                {result.daysOfSpending !== null ? <Row testID="afford.days" title={`${result.daysOfSpending} ${result.daysOfSpending === 1 ? 'day' : 'days'}`} meta="Of your normal spending, bought in one go" last /> : null}
              </Card>
            </>
          ) : null}

          <GroupLabel>After you buy it</GroupLabel>
          <Card>
            <Row title="Balance" value={money(result.balanceAfterMinor)} valueColor={result.balanceAfterMinor < 0 ? p.neg : p.text} last={result.budgetAfterMinor === null && result.runwayLostDays === null} />
            {result.budgetAfterMinor !== null ? (
              <Row
                title="Budget left this month"
                meta={result.perDayAfterMinor ? `${money(result.perDayAfterMinor)} a day for the rest of the month` : 'Nothing left this month'}
                value={money(result.budgetAfterMinor)}
                valueColor={result.budgetAfterMinor < 0 ? p.neg : p.text}
                last={result.runwayLostDays === null}
              />
            ) : null}
            {result.runwayLostDays !== null ? (
              <Row title="Your money runs out" meta="At the pace of your last 30 days" value={result.runwayLostDays === 0 ? 'Same day' : `${result.runwayLostDays} ${result.runwayLostDays === 1 ? 'day' : 'days'} sooner`} last />
            ) : null}
          </Card>

          <PrimaryButton testID="afford.log" label="I bought it. Log it" tone="plain" onPress={() => router.replace(`/add-log?amount=${text}`)} />
          <Text style={{ fontSize: 12, lineHeight: 17, color: p.sub, paddingHorizontal: 4 }}>Worked out on this phone from your own entries. A guide, not advice.</Text>
        </>
      ) : currency ? (
        <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub, textAlign: 'center', paddingHorizontal: 20 }}>
          Type a price before you buy. Tijori checks it against your balance, this month’s budgets and bills, and shows it as hours of your work.
        </Text>
      ) : null}
    </SheetScreen>
  );
}
