import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, type CurrencyCode } from '@tijori/core';
import { Text } from '../../components/text';
import { DateField } from '../../components/date-field';
import { FormInput, FormRow } from '../../components/form';
import { Celebrate } from '../../components/split/celebrate';
import { Avatar } from '../../components/split/parts';
import { Card, Chip, GroupLabel, Icon, NavLink, PrimaryButton, SheetScreen } from '../../components/ui';
import { tryParseAmount } from '../../lib/amount';
import { useAppState } from '../../lib/app-state';
import { nowLocal } from '../../lib/clock';
import { todayIso } from '../../lib/plans';
import { formatAbs } from '../../lib/format';
import { ledgerMatches } from '../../lib/split/link';
import { confirmAction } from '../../lib/split/share';
import { ME, FRIEND } from '../../lib/split/store';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];
const fixed = (minor: number) => (minor / 100).toFixed(2);

/** Record a payment: who paid whom and how much. The amount starts at what is owed. Links to your ledger if you like. */
export default function Settle() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { store } = useAppState();
  const { friendId, groupId, currency: currencyParam, id: paymentId } = useLocalSearchParams<{ friendId?: string; groupId?: string; currency?: string; id?: string }>();
  const friend = friendId ? s.friends.find((f) => f.id === friendId) : undefined;
  const group = groupId ? s.group(groupId) : null;
  const existing = groupId && paymentId ? s.payment(groupId, paymentId) : null;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  // People you can pick from.
  const people =
    friend && !group
      ? [
          { key: ME, name: 'You', isMe: true },
          { key: FRIEND, name: friend.name, isMe: false },
        ]
      : (group?.members.filter((m) => !m.removed).map((m) => ({ key: m.id, name: m.name, isMe: m.isMe })) ?? []);
  const meKey = people.find((x) => x.isMe)?.key ?? '';
  const nameOf = (k: string) => people.find((x) => x.key === k)?.name ?? 'Someone';

  // A good first guess: what is owed, in the direction it is owed.
  const startCurrency = (CURRENCIES.includes(currencyParam as CurrencyCode) ? currencyParam : (friend?.balances[0]?.currency ?? group?.plans[0]?.currency ?? group?.currency ?? 'AED')) as CurrencyCode;
  const guess = (() => {
    if (friend && !group) {
      const bal = friend.balances.find((m) => m.currency === startCurrency)?.minor ?? 0;
      return bal === 0 ? { from: meKey, to: FRIEND, minor: 0 } : bal > 0 ? { from: FRIEND, to: ME, minor: bal } : { from: ME, to: FRIEND, minor: -bal };
    }
    const plan = group?.plans.find((x) => x.currency === startCurrency);
    const list = plan ? (group?.simplify ? plan.simplified : plan.detailed) : [];
    const t = list.find((x) => x.from === group?.me || x.to === group?.me) ?? list[0];
    return t ? { from: t.from, to: t.to, minor: t.amountMinor } : { from: meKey, to: people.find((x) => !x.isMe)?.key ?? '', minor: 0 };
  })();

  const [currency, setCurrency] = useState<CurrencyCode>(startCurrency);
  const [from, setFrom] = useState(guess.from);
  const [to, setTo] = useState(guess.to);
  const [amount, setAmount] = useState(guess.minor ? fixed(guess.minor) : '');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [entryId, setEntryId] = useState<string | null>(null);
  const [showLedger, setShowLedger] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<null | { text: string; zero: boolean }>(null);
  const [burst, setBurst] = useState(0);

  if (existing) {
    const g = s.group(existing.groupId);
    const nm = (mid: string) => g?.members.find((m) => m.id === mid)?.name ?? 'Someone';
    return (
      <SheetScreen testID="settle.screen" title="Payment" left={<NavLink testID="settle.close" label="Close" onPress={close} />}>
        <Card style={{ padding: 20, alignItems: 'center', gap: 6 }}>
          <Icon name="check" size={28} color={p.pos} width={2.6} />
          <Text testID="settle.view.text" style={{ fontSize: 17, fontWeight: '700', color: p.text, textAlign: 'center' }}>
            {nm(existing.from)} paid {nm(existing.to)} {formatMoney({ minor: existing.amountMinor, currency: existing.currency })}
          </Text>
          <Text style={{ fontSize: 13, color: p.sub }}>{existing.at.slice(0, 10)}</Text>
          {existing.note ? <Text style={{ fontSize: 14, color: p.sub2 }}>{existing.note}</Text> : null}
        </Card>
        <PrimaryButton
          testID="settle.delete"
          tone="plain"
          label="Delete this payment"
          onPress={() =>
            void confirmAction('Delete this payment?', 'The balance goes back to what it was.', 'Delete').then((ok) => {
              if (!ok) return;
              const r = s.deletePayment(existing.groupId, existing.id);
              if (r.ok) close();
              else setError(r.error);
            })
          }
        />
        {error ? <Text style={{ fontSize: 13, color: p.neg }}>{error}</Text> : null}
      </SheetScreen>
    );
  }

  if (!friend && !group) {
    return (
      <SheetScreen testID="settle.screen" title="Settle up" left={<NavLink testID="settle.close" label="Close" onPress={close} />}>
        <Card>
          <Text testID="settle.missing" style={{ padding: 20, fontSize: 15, color: p.sub, textAlign: 'center' }}>
            Open a friend or a group first, then tap Settle up.
          </Text>
        </Card>
      </SheetScreen>
    );
  }

  const parsed = tryParseAmount(amount, currency);
  const iPaid = from === meKey;
  const involvesMe = from === meKey || to === meKey;
  const owedMinor = friend && !group ? Math.abs(friend.balances.find((m) => m.currency === currency)?.minor ?? 0) : guess.minor;
  const ledger = involvesMe && parsed ? ledgerMatches(store.entries(), { currency, amountMinor: parsed.minor, iPaid, today: todayIso() }) : [];

  const swap = () => {
    setFrom(to);
    setTo(from);
  };

  const save = () => {
    if (!parsed || parsed.minor <= 0) return setError('Enter an amount above zero.');
    if (from === to) return setError('Pick two different people.');
    const at = date === todayIso() ? nowLocal() : `${date}T12:00`;
    const whole = !!friend && !group && owedMinor > 0 && parsed.minor === owedMinor && from === guess.from && !entryId && date === todayIso();
    const r = whole
      ? s.settleFriend(friend!.id, currency, note.trim() || undefined)
      : s.settleUp({ ...(group ? { groupId: group.id } : {}), ...(friend ? { friendId: friend.id } : {}), from, to, currency, amountMinor: parsed.minor, at, ...(note.trim() ? { note: note.trim() } : {}), ...(entryId ? { entryId } : {}) });
    if (!r.ok) return setError(r.error);
    const only = group?.plans.length === 1 && group.plans[0]!.currency === currency && group.plans[0]!.simplified.length === 1 ? group.plans[0]!.simplified[0]! : null;
    const zero = friend && !group ? owedMinor > 0 && parsed.minor >= owedMinor : !!only && parsed.minor >= only.amountMinor;
    setDone({ text: `${from === meKey ? 'You paid' : `${nameOf(from)} paid`} ${to === meKey ? 'you' : nameOf(to)} ${formatAbs({ minor: parsed.minor, currency })}`, zero });
    if (zero) setBurst(1);
  };

  if (done) {
    return (
      <>
        <SheetScreen testID="settle.screen" title="Settle up" left={<NavLink testID="settle.close" label="Done" onPress={close} />} footer={<PrimaryButton testID="settle.done" label="Done" onPress={close} />}>
          <View style={{ alignItems: 'center', gap: 10, paddingTop: 40 }}>
            <View style={{ width: 88, height: 88, borderRadius: 44, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="check" size={44} color={p.pos} width={2.6} />
            </View>
            <Text testID="settle.done.title" style={{ fontSize: 24, fontWeight: '700', color: p.text }}>
              {done.zero ? 'All settled up' : 'Payment recorded'}
            </Text>
            <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center' }}>{done.text}</Text>
          </View>
        </SheetScreen>
        <Celebrate burst={burst} label="All settled up" />
      </>
    );
  }

  return (
    <SheetScreen
      testID="settle.screen"
      title="Settle up"
      left={<NavLink testID="settle.cancel" label="Cancel" onPress={close} />}
      right={<NavLink testID="settle.save" label="Save" bold onPress={save} />}
      footer={<PrimaryButton testID="settle.record" label="Record payment" disabled={!parsed || parsed.minor <= 0} onPress={save} />}
    >
      <Card style={{ padding: 16, gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 }}>
          <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
            <Avatar name={nameOf(from)} emoji={from === FRIEND ? friend?.emoji : undefined} size={56} />
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: p.text }}>
              {nameOf(from)}
            </Text>
          </View>
          <Pressable
            testID="settle.swap"
            accessibilityRole="button"
            accessibilityLabel="Swap who paid whom"
            onPress={swap}
            hitSlop={10}
            style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="transfer" size={20} color={p.accent} />
          </Pressable>
          <View style={{ alignItems: 'center', gap: 4, flex: 1 }}>
            <Avatar name={nameOf(to)} emoji={to === FRIEND ? friend?.emoji : undefined} size={56} />
            <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: p.text }}>
              {nameOf(to)}
            </Text>
          </View>
        </View>
        <Text testID="settle.sentence" style={{ textAlign: 'center', fontSize: 15, color: p.sub }}>
          {nameOf(from)} {from === meKey ? 'pay' : 'pays'} {to === meKey ? 'you' : nameOf(to)}
        </Text>
      </Card>

      {group && people.length > 2 ? (
        <>
          <GroupLabel>Who paid</GroupLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {people.map((x) => (
              <Chip key={x.key} testID={`settle.from.${x.name}`} label={x.name} on={from === x.key} onPress={() => (setFrom(x.key), to === x.key && setTo(from))} />
            ))}
          </View>
          <GroupLabel>Paid to</GroupLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {people.map((x) => (
              <Chip key={x.key} testID={`settle.to.${x.name}`} label={x.name} on={to === x.key} onPress={() => (setTo(x.key), from === x.key && setFrom(to))} />
            ))}
          </View>
        </>
      ) : null}

      <Card>
        <FormRow label="Amount">
          <FormInput testID="settle.amount" value={amount} onChange={(t) => (setAmount(t), setError(''))} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Currency">
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {CURRENCIES.map((c) => (
                <Chip key={c} testID={`settle.currency.${c}`} label={c} on={currency === c} onPress={() => setCurrency(c)} />
              ))}
            </View>
          </View>
        </FormRow>
        <FormRow label="Date">
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <DateField testID="settle.date" value={date} onChange={setDate} title="Paid on" max={todayIso()} />
          </View>
        </FormRow>
        <FormRow label="Note" last>
          <FormInput testID="settle.note" value={note} onChange={setNote} placeholder="Optional" />
        </FormRow>
      </Card>
      {owedMinor > 0 && parsed?.minor !== owedMinor ? (
        <Pressable testID="settle.full" accessibilityRole="button" onPress={() => setAmount(fixed(owedMinor))} hitSlop={8} style={{ alignSelf: 'flex-start', marginHorizontal: 4 }}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: p.link }}>Use the full {formatAbs({ minor: owedMinor, currency })}</Text>
        </Pressable>
      ) : null}

      {involvesMe ? (
        <>
          <Card onPress={() => setShowLedger(!showLedger)} testID="settle.link" style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="link" size={18} color={p.accent} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{entryId ? 'Linked to your ledger' : 'Link to your ledger'}</Text>
              <Text style={{ fontSize: 12, color: p.sub }}>{iPaid ? 'Pick the payment you made' : 'Pick the money you got'}. Optional.</Text>
            </View>
            <Icon name="chevron" size={14} color={p.chev} width={2.4} />
          </Card>
          {showLedger ? (
            ledger.length ? (
              <Card>
                {ledger.map((e, i) => (
                  <Pressable
                    key={e.id}
                    testID={`settle.entry.${e.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: entryId === e.id }}
                    onPress={() => (setEntryId(entryId === e.id ? null : e.id), setShowLedger(false))}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 10,
                      paddingHorizontal: 16,
                      minHeight: 48,
                      backgroundColor: pressed ? p.fill : 'transparent',
                      borderBottomWidth: i === ledger.length - 1 ? 0 : 0.5,
                      borderBottomColor: p.sep,
                    })}
                  >
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, color: p.text }}>
                      {e.merchant || e.note || 'Entry'} · {e.occurredAt.slice(5, 10)}
                    </Text>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{formatAbs(e.money)}</Text>
                    {entryId === e.id ? <Icon name="check" size={16} color={p.pos} width={2.6} /> : null}
                  </Pressable>
                ))}
              </Card>
            ) : (
              <Text style={{ fontSize: 13, color: p.sub, marginHorizontal: 4 }}>No payment like this in your ledger in the last 90 days.</Text>
            )
          ) : null}
        </>
      ) : null}

      {error ? (
        <Text testID="settle.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}
    </SheetScreen>
  );
}
