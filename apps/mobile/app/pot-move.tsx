import { useState } from 'react';
import { Pressable } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type Entry } from '@tijori/core';
import { FormInput, FormRow, isDate } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, Segmented, SheetScreen } from '../components/ui';
import { PickFirst } from '../components/pick-first';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { balanceAsOf, nowLocal } from '../lib/clock';
import { newId } from '../lib/ids';
import { readJson } from '../lib/persisted';
import { POTS_KEY, type PotSettings } from '../lib/pots';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';
import { todayIso } from '../lib/plans';

/** Top up a savings pot from a bank, or take money out of it. Both are one transfer: not spending, not income. */
export default function PotMove() {
  const router = useRouter();
  const { p } = useTheme();
  const { id, dir } = useLocalSearchParams<{ id?: string; dir?: string }>();
  const { accounts, store, settings, addEntry, addPastEntry } = useAppState();
  const pot = accounts.find((a) => a.id === id && a.kind === 'pot');
  const banks = accounts.filter((a) => a.kind !== 'card' && a.kind !== 'pot' && a.currency === pot?.currency);
  const parent = pot ? readJson<PotSettings>(settings, POTS_KEY, {})[pot.id]?.parentId : undefined;
  const [mode, setMode] = useState<'in' | 'out'>(dir === 'out' ? 'out' : 'in');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(nowLocal().slice(0, 10));
  const [other, setOther] = useState<string>(parent ?? banks[0]?.id ?? '');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/banks'));
  if (!pot) return <PickFirst title="Moved on" />;
  const inPot = balanceOf(pot.id, pot.currency, store.entries(), balanceAsOf()).minor;

  const save = () => {
    const parsed = tryParseAmount(amount, pot.currency);
    if (!parsed || parsed.minor <= 0) return setError('Enter an amount, like 5,000');
    if (mode === 'out' && parsed.minor > inPot) return setError(`The pot has ${formatMoney(money(inPot, pot.currency))}`);
    if (!isDate(date) || date > nowLocal().slice(0, 10)) return setError('Pick a date, today or earlier');
    if (!other) return setError('Pick the bank account');
    const today = date === nowLocal().slice(0, 10);
    const at = today ? nowLocal() : `${date}T12:00`;
    const put = (e: Entry) => (today ? addEntry(e) : addPastEntry(e, false));
    const tid = newId('trf');
    const sign = mode === 'in' ? 1 : -1;
    put({ id: `${tid}_pot`, accountId: pot.id, kind: 'transfer', money: { minor: sign * parsed.minor, currency: pot.currency }, occurredAt: at, source: 'manual', transferId: tid, merchant: mode === 'in' ? 'Top up' : 'Withdrawal' });
    put({
      id: `${tid}_bank`,
      accountId: other,
      kind: 'transfer',
      money: { minor: -sign * parsed.minor, currency: pot.currency },
      occurredAt: at,
      source: 'manual',
      transferId: tid,
      merchant: mode === 'in' ? `To ${pot.institution}` : `From ${pot.institution}`,
    });
    close();
  };

  return (
    <SheetScreen testID="pot-move.screen" title={pot.institution} left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="pot-move.save" label="Save" bold onPress={save} />}>
      <Segmented<'in' | 'out'>
        testID="pot-move.mode"
        options={[
          { key: 'in', label: 'Top up' },
          { key: 'out', label: 'Withdraw' },
        ]}
        value={mode}
        onChange={setMode}
      />
      <Text style={{ fontSize: 13, color: p.sub }}>The pot holds {formatMoney(money(inPot, pot.currency))} now.</Text>
      <Card>
        <FormRow label="Amount">
          <FormInput testID="pot-move.amount" value={amount} onChange={setAmount} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Date" last>
          <DateField testID="pot-move.date" value={date} onChange={setDate} title="Moved on" max={todayIso()} />
        </FormRow>
      </Card>
      <GroupLabel>{mode === 'in' ? 'From' : 'To'}</GroupLabel>
      <Card>
        {banks.map((b, i) => (
          <Pressable
            key={b.id}
            testID={`pot-move.bank.${b.id}`}
            onPress={() => setOther(b.id)}
            style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === banks.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
          >
            <Text style={{ flex: 1, fontSize: 17, color: p.text }}>
              {b.institution}
              {b.last4 ? ` ••${b.last4}` : ''}
            </Text>
            {other === b.id ? <Icon name="check" size={18} color={p.link} /> : null}
          </Pressable>
        ))}
      </Card>
      {error ? (
        <Text testID="pot-move.error" style={{ fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      <Text style={{ fontSize: 13, color: p.sub }}>A move between your own accounts. It does not count as spending or income. Liv SMS for these moves are logged the same way on their own.</Text>
    </SheetScreen>
  );
}
