import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type Entry } from '@tijori/core';
import { FormInput, FormRow, isDate } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, SheetScreen } from '../components/ui';
import { PickFirst } from '../components/pick-first';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { balanceAsOf, nowLocal } from '../lib/clock';
import { outstandingOf } from '../lib/cards';
import { newId } from '../lib/ids';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';
import { todayIso } from '../lib/plans';

/** Pay off some of a card's bill. The card's owed amount drops and, if you pick one, the bank balance drops by the same amount. */
export default function CardPay() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { accounts, store, addEntry, addPastEntry } = useAppState();
  const card = accounts.find((a) => a.id === id && a.kind === 'card');
  const banks = accounts.filter((a) => a.kind !== 'card' && a.currency === card?.currency);
  const owed = card ? outstandingOf(balanceOf(card.id, card.currency, store.entries(), balanceAsOf()).minor) : 0;
  const [amount, setAmount] = useState(owed ? String(owed / 100) : '');
  const [date, setDate] = useState(nowLocal().slice(0, 10));
  const [from, setFrom] = useState<string>(banks.find((b) => b.kind === 'bank')?.id ?? '');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/cards'));
  if (!card) return <PickFirst title="Pay card bill" />;

  const save = () => {
    const parsed = tryParseAmount(amount, card.currency);
    if (!parsed || parsed.minor <= 0) return setError('Enter the amount you paid, like 12,000');
    if (!isDate(date) || date > nowLocal().slice(0, 10)) return setError('Pick a date, today or earlier');
    const at = date === nowLocal().slice(0, 10) ? nowLocal() : `${date}T12:00`;
    const put = (e: Entry) => (date === nowLocal().slice(0, 10) ? addEntry(e) : addPastEntry(e, false));
    put({ id: newId('ent'), accountId: card.id, kind: 'transfer', money: { minor: parsed.minor, currency: card.currency }, occurredAt: at, source: 'manual', merchant: 'Card payment' });
    if (from) put({ id: newId('ent'), accountId: from, kind: 'transfer', money: { minor: -parsed.minor, currency: card.currency }, occurredAt: at, source: 'manual', merchant: `${card.institution} card payment` });
    close();
  };

  return (
    <SheetScreen testID="card-pay.screen" title="Pay card bill" left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="card-pay.save" label="Save" bold onPress={save} />}>
      <Text style={{ fontSize: 13, color: p.sub }}>
        {card.institution} {card.last4 ? `••${card.last4}` : ''} owes {formatMoney(money(owed, card.currency))} right now.
      </Text>
      <Card>
        <FormRow label="Amount paid">
          <FormInput testID="card-pay.amount" value={amount} onChange={setAmount} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Date" last>
          <DateField testID="card-pay.date" value={date} onChange={setDate} title="Paid on" max={todayIso()} />
        </FormRow>
      </Card>
      <GroupLabel>Paid from</GroupLabel>
      <Card>
        {[...banks, null].map((b, i, list) => {
          const key = b?.id ?? '';
          return (
            <Pressable
              key={key || 'none'}
              testID={`card-pay.from.${key || 'none'}`}
              onPress={() => setFrom(key)}
              style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, borderBottomWidth: i === list.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
            >
              <Text style={{ flex: 1, fontSize: 17, color: p.text }}>{b ? (b.kind === 'cash' ? 'Cash wallet' : `${b.institution}${b.last4 ? ` ••${b.last4}` : ''}`) : 'Not tracked here'}</Text>
              {from === key ? <Icon name="check" size={18} color={p.link} /> : null}
            </Pressable>
          );
        })}
      </Card>
      <Text style={{ fontSize: 13, color: p.sub }}>The bank you pick goes down by the same amount. A payment is a transfer, so it does not count as spending.</Text>
    </SheetScreen>
  );
}
