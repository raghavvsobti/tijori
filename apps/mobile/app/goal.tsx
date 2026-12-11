import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { FormInput, FormRow, isDate, num } from '../components/form';
import { Card, GroupLabel, Icon, NavLink, Row, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { balanceAsOf } from '../lib/clock';
import { GOALS_KEY, accountBalances, addMove, goalView, linkedMinor, planLine, type Goal, type GoalLink, type GoalMove } from '../lib/goals';
import { newId } from '../lib/ids';
import { DEPOSITS_KEY, depositHeld, type Deposit } from '../lib/investments';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { accountLabel } from '../lib/present';
import { useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';

type Source = 'log' | 'account' | 'deposit';

/** Add or edit a savings goal, and log money moved in or out of it. */
export default function GoalSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { settings, accounts, store, version } = useAppState();
  void version;
  const [goals, setGoals] = usePersisted<Goal[]>(settings, GOALS_KEY, []);
  const [deposits] = usePersisted<Deposit[]>(settings, DEPOSITS_KEY, []);
  const ex = goals.find((g) => g.id === id);
  const today = todayIso();
  const currencies = [...new Set<CurrencyCode>([...accounts.map((a) => a.currency), ...(ex ? [ex.currency] : []), 'INR'])];
  const [name, setName] = useState(ex?.name ?? '');
  const [target, setTarget] = useState(ex ? String(ex.targetMinor / 100) : '');
  const [currency, setCurrency] = useState<CurrencyCode>(ex?.currency ?? currencies[0] ?? 'INR');
  const [targetOn, setTargetOn] = useState(ex?.targetOn ?? '');
  const [startOn, setStartOn] = useState(ex?.startOn ?? today);
  const [source, setSource] = useState<Source>(ex?.link?.kind ?? 'log');
  const [linkId, setLinkId] = useState(ex?.link?.id ?? '');
  const [moves, setMoves] = useState<GoalMove[]>(ex?.moves ?? []);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/goals'));
  const fmt = (m: number) => formatMoney(money(m, currency));

  const linkAccounts = accounts.filter((a) => a.currency === currency);
  const linkDeposits = deposits.filter((d) => d.currency === currency);
  const link: GoalLink | undefined = source !== 'log' && linkId ? { kind: source, id: linkId } : undefined;
  const draft: Goal = {
    id: ex?.id ?? 'draft',
    name: name.trim(),
    currency,
    targetMinor: Math.max(0, Math.round((num(target) || 0) * 100)),
    startOn: isDate(startOn) ? startOn : today,
    moves,
    ...(isDate(targetOn) ? { targetOn } : {}),
    ...(link ? { link } : {}),
  };
  const balances = accountBalances(accounts, store.entries(), balanceAsOf());
  const v = goalView(draft, linkedMinor(draft, deposits, balances, today), today);

  const move = (sign: 1 | -1) => {
    const n = num(amount);
    if (!(n > 0)) return setError('Type an amount first');
    const next = addMove(draft, { id: newId('gm'), on: today, minor: sign * Math.round(n * 100) });
    setMoves(next.moves);
    setAmount('');
    setError('');
    // An existing goal keeps its log at once, so Cancel does not lose money already moved.
    if (ex) setGoals(goals.map((g) => (g.id === ex.id ? { ...g, moves: next.moves } : g)));
  };
  const dropMove = (m: GoalMove) => {
    const next = moves.filter((x) => x.id !== m.id);
    setMoves(next);
    if (ex) setGoals(goals.map((g) => (g.id === ex.id ? { ...g, moves: next } : g)));
  };

  const save = () => {
    if (!name.trim()) return setError('Give the goal a name');
    if (!(num(target) > 0)) return setError('Add a target amount');
    if (targetOn.trim() && !isDate(targetOn.trim())) return setError('Pick a real target date');
    if (!isDate(startOn)) return setError('Pick the start date');
    if (source !== 'log' && !link) return setError(source === 'account' ? 'Pick an account' : 'Pick a deposit');
    const g: Goal = { ...draft, id: ex?.id ?? newId('goal') };
    setGoals(ex ? goals.map((x) => (x.id === ex.id ? g : x)) : [...goals, g]);
    close();
  };

  const pick = (key: string, title: string, meta: string, last: boolean) => (
    <Row key={key} testID={`goal.link.${key}`} title={title} meta={meta} onPress={() => setLinkId(key)} trailing={linkId === key ? <Icon name="check" size={18} color={p.link} width={2.4} /> : null} last={last} />
  );

  return (
    <SheetScreen testID="goal.screen" title={ex ? 'Edit goal' : 'New goal'} left={<NavLink testID="goal.cancel" label="Cancel" onPress={close} />} right={<NavLink testID="goal.save" label="Save" bold onPress={save} />}>
      <Card>
        <FormRow label="Name">
          <FormInput testID="goal.name" value={name} onChange={setName} placeholder="New car" />
        </FormRow>
        <FormRow label="Target">
          <FormInput testID="goal.target" value={target} onChange={setTarget} placeholder={`${currency} 0`} keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Reach it by">
          <DateField testID="goal.date" value={targetOn} onChange={setTargetOn} title="Reach it by" placeholder="Optional" min={todayIso()} optional />
        </FormRow>
        <FormRow label="Started on" last>
          <DateField testID="goal.start" value={startOn} onChange={setStartOn} title="Started on" />
        </FormRow>
      </Card>
      {currencies.length > 1 ? (
        <Segmented<CurrencyCode>
          testID="goal.currency"
          options={currencies.map((c) => ({ key: c, label: c }))}
          value={currency}
          onChange={(c) => {
            setCurrency(c);
            setLinkId('');
          }}
        />
      ) : null}

      <GroupLabel>Saved amount</GroupLabel>
      <Segmented<Source>
        testID="goal.source"
        options={[
          { key: 'log', label: 'I log it' },
          { key: 'account', label: 'An account' },
          { key: 'deposit', label: 'A deposit' },
        ]}
        value={source}
        onChange={(s) => {
          setSource(s);
          setLinkId('');
        }}
      />
      {source === 'account' ? (
        <Card>
          {linkAccounts.length ? (
            linkAccounts.map((a, i) => pick(a.id, accountLabel(a), `Balance ${fmt(balances[a.id]?.minor ?? 0)}`, i === linkAccounts.length - 1))
          ) : (
            <Text style={{ padding: 16, fontSize: 15, color: p.sub }}>No {currency} accounts yet.</Text>
          )}
        </Card>
      ) : null}
      {source === 'deposit' ? (
        <Card>
          {linkDeposits.length ? (
            linkDeposits.map((d, i) => pick(d.id, `${d.bank} ${d.kind}${d.ref ? ` ••${d.ref}` : ''}`, `Holds ${fmt(depositHeld(d, today))}`, i === linkDeposits.length - 1))
          ) : (
            <Text style={{ padding: 16, fontSize: 15, color: p.sub }}>No {currency} deposits yet. A Liv Goal shows up here once it is added as a deposit.</Text>
          )}
        </Card>
      ) : null}

      <Card style={{ padding: 16, gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Saved so far</Text>
        <Text testID="goal.saved" style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.4, color: p.text, fontVariant: ['tabular-nums'] }}>
          {fmt(v.saved)}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {v.pct}% of {fmt(draft.targetMinor)} · {planLine(draft, v, today)}
        </Text>
      </Card>

      {source === 'log' ? (
        <>
          <Card>
            <FormRow label="Amount" last>
              <FormInput testID="goal.move.amount" value={amount} onChange={setAmount} placeholder={`${currency} 0`} keyboard="decimal-pad" />
            </FormRow>
          </Card>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            {[
              { key: 'add', label: 'Add money', sign: 1 as const },
              { key: 'out', label: 'Take out', sign: -1 as const },
            ].map((b) => (
              <Pressable key={b.key} testID={`goal.move.${b.key}`} onPress={() => move(b.sign)} style={{ flex: 1, height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontSize: 17, fontWeight: '600', color: b.sign > 0 ? p.accent : p.neg }}>{b.label}</Text>
              </Pressable>
            ))}
          </View>
          {moves.length ? (
            <>
              <GroupLabel>History</GroupLabel>
              <Card>
                {[...moves].reverse().map((m, i) => (
                  <Row
                    key={m.id}
                    testID={`goal.move.row.${m.id}`}
                    icon={m.minor > 0 ? 'income' : 'refund'}
                    iconTone={m.minor > 0 ? 'green' : 'orange'}
                    title={m.minor > 0 ? 'Added' : 'Took out'}
                    meta={m.note ? `${m.on} · ${m.note}` : m.on}
                    value={formatMoney(money(m.minor, currency), { signed: true })}
                    trailing={
                      <Pressable testID={`goal.move.row.${m.id}.remove`} accessibilityLabel="Remove" hitSlop={10} onPress={() => dropMove(m)}>
                        <Icon name="trash" size={16} color={p.sub} />
                      </Pressable>
                    }
                    last={i === moves.length - 1}
                  />
                ))}
              </Card>
            </>
          ) : null}
        </>
      ) : null}

      {error ? (
        <Text testID="goal.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : null}
      {ex ? (
        <Pressable
          testID="goal.delete"
          onPress={() => {
            setGoals(goals.filter((g) => g.id !== ex.id));
            close();
          }}
          style={{ height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Delete goal</Text>
        </Pressable>
      ) : null}
    </SheetScreen>
  );
}
