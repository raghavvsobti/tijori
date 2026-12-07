import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode, type DepositType } from '@tijori/core';
import { FormInput, FormRow, FormSwitch, isDate, num } from '../components/form';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { newId } from '../lib/ids';
import { DEPOSITS_KEY, depositMaturity, type Deposit } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

/** Add or edit an FD or RD. Shows maturity value, interest and TDS as you type. */
export default function DepositSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, copy } = useLocalSearchParams<{ id?: string; copy?: string }>();
  const { settings, accounts } = useAppState();
  const [deposits, setDeposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const ex = deposits.find((d) => d.id === id);
  // Duplicate: the form starts from another deposit and saves as a new one
  const src = ex ?? (copy ? deposits.find((d) => d.id === copy) : undefined);
  const currencies = [...new Set<CurrencyCode>(['INR', ...accounts.map((a) => a.currency)])];
  const [kind, setKind] = useState<'FD' | 'RD'>(src?.kind ?? 'FD');
  const [type, setType] = useState<DepositType>(src?.type ?? 'Local');
  const [currency, setCurrency] = useState<CurrencyCode>(src?.currency ?? 'INR');
  const [bank, setBank] = useState(src?.bank ?? '');
  const [amount, setAmount] = useState(src ? String(src.amountMinor / 100) : '');
  const [rate, setRate] = useState(src ? String(src.ratePct) : '');
  const [start, setStart] = useState(src?.startOn ?? todayIso());
  const [months, setMonths] = useState(src ? String(src.termMonths) : '12');
  const [autoRenew, setAutoRenew] = useState(src?.autoRenew ?? false);
  const [remind, setRemind] = useState(src ? String(src.remindDays) : '7');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/deposits'));

  const draft: Deposit | null =
    num(amount) > 0 && num(rate) >= 0 && num(months) > 0 && isDate(start)
      ? { id: ex?.id ?? 'draft', bank, kind, type, currency, amountMinor: Math.round(num(amount) * 100), ratePct: num(rate), startOn: start, termMonths: Math.round(num(months)), autoRenew, remindDays: Math.max(0, Math.round(num(remind) || 0)) }
      : null;
  const m = draft ? depositMaturity(draft) : null;
  const fmt = (minor: number) => formatMoney(money(minor, currency));

  const save = () => {
    if (!bank.trim()) return setError('Add the bank name');
    if (!draft) return setError('Fill amount, rate, start date (YYYY-MM-DD) and months');
    // editing keeps fields the form does not show (like the bank's FD number); a copy starts clean
    const d: Deposit = { ...(ex ?? {}), ...draft, id: ex?.id ?? newId('dep'), bank: bank.trim() };
    setDeposits(ex ? deposits.map((x) => (x.id === ex.id ? d : x)) : [...deposits, d]);
    close();
  };

  return (
    <SheetScreen testID="deposit.screen" title={ex ? 'Edit deposit' : src ? 'Copy of deposit' : 'New deposit'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="deposit.save" label="Save" bold onPress={save} />}>
      <Segmented<'FD' | 'RD'> options={[{ key: 'FD', label: 'Fixed (FD)' }, { key: 'RD', label: 'Recurring (RD)' }]} value={kind} onChange={setKind} />
      <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} />
      {currency === 'INR' ? <Segmented<DepositType> options={[{ key: 'NRE', label: 'NRE' }, { key: 'NRO', label: 'NRO' }, { key: 'Local', label: 'Resident' }]} value={type} onChange={setType} /> : null}

      <Card>
        <FormRow label="Bank">
          <FormInput testID="deposit.bank" value={bank} onChange={setBank} placeholder="HDFC, SBI…" />
        </FormRow>
        <FormRow label={kind === 'RD' ? 'Each month' : 'Amount'}>
          <FormInput testID="deposit.amount" value={amount} onChange={setAmount} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Rate % a year">
          <FormInput testID="deposit.rate" value={rate} onChange={setRate} placeholder="7.25" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Started on">
          <FormInput testID="deposit.start" value={start} onChange={setStart} placeholder="YYYY-MM-DD" keyboard="numbers-and-punctuation" />
        </FormRow>
        <FormRow label="Term in months" last>
          <FormInput testID="deposit.months" value={months} onChange={setMonths} placeholder="12" keyboard="number-pad" />
        </FormRow>
      </Card>

      <Card>
        <FormSwitch label="Auto-renews" hint="The bank rolls it over at maturity" value={autoRenew} onChange={setAutoRenew} />
        <FormRow label="Remind me" last>
          <FormInput value={remind} onChange={setRemind} placeholder="7" keyboard="number-pad" />
          <Text style={{ fontSize: 17, color: p.sub }}>days before</Text>
        </FormRow>
      </Card>

      {m ? (
        <>
          <GroupLabel>At maturity</GroupLabel>
          <Card style={{ padding: 16, gap: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Text testID="deposit.maturity" style={{ fontSize: 26, fontWeight: '700', color: p.text }}>
                {fmt(m.maturityValue.minor)}
              </Text>
              <Text style={{ fontSize: 15, color: p.sub }}>{m.maturesOn}</Text>
            </View>
            {[
              ['Interest', fmt(m.interest.minor)],
              [`TDS (${currency === 'INR' ? type : 'none'})`, currency === 'INR' ? `−${fmt(m.tds.minor)}` : fmt(0)],
              ['You keep', fmt(currency === 'INR' ? m.netReturn.minor : m.interest.minor)],
            ].map(([k, v]) => (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={{ fontSize: 15, color: p.sub }}>{k}</Text>
                <Text style={{ fontSize: 15, color: p.text }}>{v}</Text>
              </View>
            ))}
          </Card>
        </>
      ) : null}
      {error ? <Text testID="deposit.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>{error}</Text> : null}
      {src && !ex ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>A copy of {src.bank}. Change what differs, then Save. The original stays as it is.</Text> : null}
      {ex ? (
        <Pressable
          testID="deposit.duplicate"
          onPress={() => router.replace({ pathname: '/deposit', params: { copy: ex.id } })}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.accent }}>Duplicate deposit</Text>
        </Pressable>
      ) : null}
      {ex ? (
        <Pressable
          onPress={() => {
            setDeposits(deposits.filter((x) => x.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete deposit</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
