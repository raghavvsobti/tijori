import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { nextDue, type CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, GroupLabel, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BILLS_KEY, type Bill, type BillRepeat } from '../lib/bills';
import { newId } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { accountLabel } from '../lib/present';
import { useTheme } from '../lib/theme';

/** Add or edit a bill: amount, when it's due, how often, and where it's paid from. */
export default function BillSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, accounts, categories } = useAppState();
  const [bills, setBills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const ex = bills.find((b) => b.id === id);
  const today = todayIso();
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), 'AED', 'INR'])];
  const [name, setName] = useState(ex?.name ?? '');
  const [varies, setVaries] = useState(ex?.varies ?? false);
  const [amount, setAmount] = useState(ex && ex.amountMinor > 0 ? String(ex.amountMinor / 100) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? currencies[0] ?? 'AED');
  const [repeat, setRepeat] = useState<BillRepeat>(ex?.repeat ?? 'monthly');
  const [day, setDay] = useState(ex ? String(Number(ex.dueOn.slice(8, 10))) : '');
  const [date, setDate] = useState(ex?.dueOn ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(ex?.categoryId);
  const [accountId, setAccountId] = useState<string | undefined>(ex?.accountId);
  const [remind, setRemind] = useState(ex ? String(ex.remindDays) : '3');
  const [words, setWords] = useState((ex?.keywords ?? []).join(', '));
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/bills'));
  const payAccounts = accounts.filter((a) => a.currency === currency);
  const spendCats = categories.filter((c) => c.kind === 'expense');

  const save = () => {
    if (!name.trim()) return setError('Add a name');
    const minor = amount.trim() ? Math.round(num(amount) * 100) : 0;
    if (!(minor >= 0) || (!varies && !(minor > 0))) return setError(varies ? 'Check the amount' : 'Add the amount, or pick Varies');
    let dueOn: string;
    if (repeat === 'monthly') {
      const d = Math.round(num(day));
      if (!(d >= 1 && d <= 31)) return setError('Due day is 1 to 31');
      // Keep the first due date when the day didn't change, so paid months stay lined up.
      dueOn = ex && ex.repeat === 'monthly' && Number(ex.dueOn.slice(8, 10)) === d ? ex.dueOn : nextDue({ dueDay: d, remindDaysBefore: 0 }, today);
    } else {
      if (!isDate(date)) return setError('Add the due date as YYYY-MM-DD');
      dueOn = date;
    }
    const keywords = words
      .split(',')
      .map((w) => w.trim().toLowerCase())
      .filter(Boolean);
    const b: Bill = {
      id: ex?.id ?? newId('bill'),
      name: name.trim(),
      currency,
      amountMinor: minor,
      varies,
      dueOn,
      repeat,
      remindDays: Math.max(0, Math.round(num(remind) || 0)),
      payments: ex?.payments ?? [],
      ...(categoryId ? { categoryId } : {}),
      ...(accountId && payAccounts.some((a) => a.id === accountId) ? { accountId } : {}),
      ...(keywords.length ? { keywords } : {}),
    };
    setBills(ex ? bills.map((x) => (x.id === ex.id ? b : x)) : [...bills, b]);
    close();
  };

  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => (
    <Pressable key={testID} testID={testID} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <SheetScreen testID="bill.screen" title={ex ? 'Edit bill' : 'New bill'} left={<NavLink testID="bill.cancel" label="Cancel" onPress={close} />} right={<NavLink testID="bill.save" label="Save" bold onPress={save} />}>
      <Card>
        <FormRow label="Name">
          <FormInput testID="bill.name" value={name} onChange={setName} placeholder="Rent, DEWA, Airtel…" />
        </FormRow>
        <FormRow label={varies ? 'Usually about' : 'Amount'} last>
          <FormInput testID="bill.amount" value={amount} onChange={setAmount} placeholder={varies ? 'Optional' : `${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
      </Card>
      <Segmented<'fixed' | 'varies'>
        testID="bill.varies"
        options={[
          { key: 'fixed', label: 'Fixed amount' },
          { key: 'varies', label: 'Varies' },
        ]}
        value={varies ? 'varies' : 'fixed'}
        onChange={(v) => setVaries(v === 'varies')}
      />
      {currencies.length > 1 ? <Segmented<CurrencyCode> testID="bill.currency" options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}

      <GroupLabel>Due</GroupLabel>
      <Segmented<BillRepeat>
        testID="bill.repeat"
        options={[
          { key: 'monthly', label: 'Monthly' },
          { key: 'quarterly', label: 'Quarterly' },
          { key: 'yearly', label: 'Yearly' },
          { key: 'once', label: 'Once' },
        ]}
        value={repeat}
        onChange={setRepeat}
      />
      <Card>
        {repeat === 'monthly' ? (
          <FormRow label="Due day">
            <FormInput testID="bill.day" value={day} onChange={setDay} placeholder="1 to 31" keyboard="number-pad" />
          </FormRow>
        ) : (
          <FormRow label={repeat === 'once' ? 'Due on' : 'Next due on'}>
            <FormInput testID="bill.date" value={date} onChange={setDate} placeholder="YYYY-MM-DD" keyboard="numbers-and-punctuation" />
          </FormRow>
        )}
        <FormRow label="Remind me" last>
          <FormInput testID="bill.remind" value={remind} onChange={setRemind} placeholder="3" keyboard="number-pad" />
          <Text style={{ fontSize: 17, color: p.sub }}>days before</Text>
        </FormRow>
      </Card>

      {spendCats.length ? (
        <>
          <GroupLabel>Category</GroupLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
            {spendCats.map((c) => chip(c.name, categoryId === c.id, () => setCategoryId(categoryId === c.id ? undefined : c.id), `bill.category.${c.id}`))}
          </ScrollView>
        </>
      ) : null}

      {payAccounts.length ? (
        <>
          <GroupLabel>Pay from</GroupLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
            {payAccounts.map((a) => chip(accountLabel(a), accountId === a.id, () => setAccountId(accountId === a.id ? undefined : a.id), `bill.account.${a.id}`))}
          </ScrollView>
        </>
      ) : null}

      <Card>
        <FormRow label="Bank SMS words" last>
          <FormInput testID="bill.words" value={words} onChange={setWords} placeholder="dewa, etisalat" raw />
        </FormRow>
      </Card>
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Tijori marks the bill paid when a bank message names one of these words. Leave it empty to use the name.</Text>

      {error ? (
        <Text testID="bill.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {ex ? (
        <Pressable
          testID="bill.delete"
          onPress={() => {
            setBills(bills.filter((x) => x.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete bill</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
