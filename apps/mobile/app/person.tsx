import { useState } from 'react';
import { View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, outstanding, type CurrencyCode } from '@tijori/core';
import { Card, GroupLabel, NavLink, PrimaryButton, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { newId } from '../lib/ids';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';

/** Add a give/take, or (with ?id=) record a payment on one, settle it, or delete it. */
export default function PersonSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, accounts } = useAppState();
  const [people, setPeople] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const existing = people.find((x) => x.id === id);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const [name, setName] = useState('');
  const [direction, setDirection] = useState<'give' | 'take'>('give');
  const [currency, setCurrency] = useState<CurrencyCode>(currencies[0] ?? 'AED');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [due, setDue] = useState('');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/give-take'));
  const input = { ...noOutline, flex: 1, minWidth: 0, fontSize: 17, color: p.text, textAlign: 'right' as const, paddingVertical: 10 };
  const field = (label: string, el: React.ReactNode, last?: boolean) => (
    <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Text numberOfLines={1} style={{ fontSize: 17, color: p.text, width: 90, flexShrink: 0 }}>
        {label}
      </Text>
      {el}
    </View>
  );

  if (existing) {
    const left = outstanding(existing);
    const pay = (minor: number) => {
      setPeople(people.map((x) => (x.id === existing.id ? { ...x, payments: [...x.payments, { minor, currency: x.money.currency }] } : x)));
      close();
    };
    return (
      <SheetScreen title={existing.name} left={<NavLink label="Close" onPress={close} />}>
        <View style={{ alignItems: 'center', paddingVertical: 16, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>{existing.direction === 'give' ? 'Owes you' : 'You owe'}</Text>
          <Text style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.6, color: p.text }}>{formatMoney(left)}</Text>
          <Text style={{ fontSize: 15, color: p.sub }}>of {formatMoney(existing.money)}</Text>
        </View>
        <Card>{field('Paid now', <TextInput testID="person.payment" value={amount} onChangeText={setAmount} placeholder="0.00" placeholderTextColor={p.chev} keyboardType="decimal-pad" style={input} />, true)}</Card>
        {error ? <Text style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>{error}</Text> : null}
        <PrimaryButton
          testID="person.record"
          label="Record payment"
          onPress={() => {
            const m = tryParseAmount(amount, existing.money.currency);
            if (!m || m.minor <= 0) return setError('Enter an amount like 350');
            pay(Math.min(m.minor, left.minor));
          }}
        />
        <PrimaryButton testID="person.settle" tone="plain" label="Mark fully settled" onPress={() => pay(left.minor)} />
        <PrimaryButton
          tone="plain"
          label="Delete"
          onPress={() => {
            setPeople(people.filter((x) => x.id !== existing.id));
            close();
          }}
        />
      </SheetScreen>
    );
  }

  const save = () => {
    const m = tryParseAmount(amount, currency);
    if (!name.trim()) return setError('Add a name');
    if (!m || m.minor <= 0) return setError('Enter an amount like 1,200');
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return setError('Pick a due date, or clear it');
    setPeople([...people, { id: newId('iou'), name: name.trim(), direction, money: m, payments: [], ...(due ? { dueOn: due } : {}), ...(note.trim() ? { note: note.trim() } : {}) }]);
    close();
  };

  return (
    <SheetScreen title="New give or take" left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="person.save" label="Save" bold onPress={save} />}>
      <Segmented<'give' | 'take'>
        options={[
          { key: 'give', label: 'I gave' },
          { key: 'take', label: 'I took' },
        ]}
        value={direction}
        onChange={setDirection}
      />
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}
      <Card>
        {field('Who', <TextInput testID="person.name" value={name} onChangeText={setName} placeholder="Name" placeholderTextColor={p.chev} style={input} />)}
        {field(`Amount`, <TextInput testID="person.amount" value={amount} onChangeText={setAmount} placeholder={`${currency} 0.00`} placeholderTextColor={p.chev} keyboardType="decimal-pad" style={input} />)}
        {field('For', <TextInput value={note} onChangeText={setNote} placeholder="Rent, dinner…" placeholderTextColor={p.chev} style={input} />)}
        {field('Due', <DateField value={due} onChange={setDue} title="Due" placeholder="Optional" optional />, true)}
      </Card>
      {error ? (
        <Text testID="person.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : (
        <GroupLabel>{direction === 'give' ? 'They pay you back' : 'You pay them back'}</GroupLabel>
      )}
    </SheetScreen>
  );
}
