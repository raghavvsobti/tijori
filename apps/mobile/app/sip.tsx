import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { newId } from '../lib/ids';
import { SIPS_KEY, type Sip } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { useTheme } from '../lib/theme';

/** Add or edit a SIP, and update its current value. */
export default function SipSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings } = useAppState();
  const [sips, setSips] = usePersisted<Sip[]>(settings, SIPS_KEY, []);
  const ex = sips.find((s) => s.id === id);
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? 'INR');
  const [name, setName] = useState(ex?.name ?? '');
  const [platform, setPlatform] = useState(ex?.platform ?? '');
  const [monthly, setMonthly] = useState(ex ? String(ex.monthlyMinor / 100) : '');
  const [day, setDay] = useState(ex ? String(ex.day) : '5');
  const [start, setStart] = useState(ex?.startOn ?? todayIso());
  const [invested, setInvested] = useState(ex ? String(ex.investedMinor / 100) : '');
  const [value, setValue] = useState(ex?.valueMinor !== undefined ? String(ex.valueMinor / 100) : '');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/sips'));

  const save = () => {
    if (!name.trim()) return setError('Add the fund name');
    if (num(monthly) < 0) return setError('Monthly amount is 0 or more');
    const d = Math.round(num(day));
    if (!(d >= 1 && d <= 28)) return setError('SIP date is a day from 1 to 28');
    if (!isDate(start)) return setError('Start date as YYYY-MM-DD');
    const sip: Sip = {
      ...(ex?.isin ? { isin: ex.isin } : {}),
      ...(ex?.units !== undefined ? { units: ex.units } : {}),
      ...(ex?.source ? { source: ex.source } : {}),
      id: ex?.id ?? newId('sip'),
      name: name.trim(),
      currency,
      monthlyMinor: Math.round(num(monthly) * 100),
      day: d,
      startOn: start,
      investedMinor: num(invested) > 0 ? Math.round(num(invested) * 100) : 0,
      ...(platform.trim() ? { platform: platform.trim() } : {}),
      ...(num(value) >= 0 ? { valueMinor: Math.round(num(value) * 100) } : {}),
    };
    setSips(ex ? sips.map((s) => (s.id === ex.id ? sip : s)) : [...sips, sip]);
    close();
  };

  return (
    <SheetScreen testID="sip.screen" title={ex ? ex.name : 'New SIP'} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="sip.save" label="Save" bold onPress={save} />}>
      <Segmented<CurrencyCode> options={(['INR', 'USD', 'AED'] as CurrencyCode[]).map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} />
      <GroupLabel>Fund</GroupLabel>
      <Card>
        <FormRow label="Fund name">
          <FormInput testID="sip.name" value={name} onChange={setName} placeholder="Nifty 50 Index Fund" />
        </FormRow>
        <FormRow label="Platform" last>
          <FormInput value={platform} onChange={setPlatform} placeholder="Coin, Groww…" />
        </FormRow>
      </Card>
      <GroupLabel>Instalment</GroupLabel>
      <Card>
        <FormRow label="Each month">
          <FormInput testID="sip.monthly" value={monthly} onChange={setMonthly} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="SIP date">
          <FormInput testID="sip.day" value={day} onChange={setDay} placeholder="Day, 1 to 28" keyboard="number-pad" />
        </FormRow>
        <FormRow label="Started on" last>
          <FormInput value={start} onChange={setStart} placeholder="YYYY-MM-DD" keyboard="numbers-and-punctuation" />
        </FormRow>
      </Card>
      <GroupLabel>Tracking</GroupLabel>
      <Card>
        <FormRow label="Invested so far">
          <FormInput testID="sip.invested" value={invested} onChange={setInvested} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Value now" last>
          <FormInput testID="sip.value" value={value} onChange={setValue} placeholder="From your app" keyboard="decimal-pad" />
        </FormRow>
      </Card>
      {error ? <Text testID="sip.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>{error}</Text> : null}
      {ex ? (
        <Pressable
          onPress={() => {
            setSips(sips.filter((s) => s.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete SIP</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
