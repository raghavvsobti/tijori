import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney } from '@tijori/core';
import { Text } from '../../components/text';
import { DateField } from '../../components/date-field';
import { FormInput, FormRow } from '../../components/form';
import { ExpenseEditor, fixedMinor } from '../../components/split/expense-form';
import { GroupBadge, Avatar } from '../../components/split/parts';
import { Card, Chip, GroupLabel, Icon, NavLink, PrimaryButton, SheetScreen } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { removeAttachment, takeBillPhoto } from '../../lib/attachments';
import { nowLocal } from '../../lib/clock';
import { readReceipt } from '../../lib/receipt';
import { readImageText } from '../../modules/sms-reader';
import { todayIso } from '../../lib/plans';
import { parseBillItems } from '../../lib/split/bill-items';
import { MULTI, applyBill, applyHabit, atFor, draftFromExpense, evaluate, friendPeople, newDraft, retarget, toInput, type Draft, type DraftPerson } from '../../lib/split/draft';
import { confirmAction } from '../../lib/split/share';
import { useSplit } from '../../lib/split/use-split';
import { categoryLook, useTheme } from '../../lib/theme';

type Target = { kind: 'group'; id: string } | { kind: 'friend'; id: string };

/** Add a bill, or with ?groupId=&id= change one. With ?entry= it starts from a card spend and offers how you usually split it. */
export default function ExpenseSheet() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { store, accounts, categories } = useAppState();
  const params = useLocalSearchParams<{ groupId?: string; friendId?: string; id?: string; entry?: string; amount?: string }>();
  const editing = params.groupId && params.id ? s.expense(params.groupId, params.id) : null;
  const entry = params.entry ? store.entries().find((e) => e.id === params.entry) : undefined;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  const suggestion = useMemo(() => {
    if (!entry) return null;
    const past = store
      .entries()
      .filter((e) => e.id !== entry.id && e.money.minor < 0)
      .map((e) => e.merchant);
    return s.suggestFor({ ...(entry.merchant ? { merchant: entry.merchant } : {}), money: entry.money, ...(entry.categoryId ? { categoryId: entry.categoryId } : {}), occurredAt: entry.occurredAt }, past);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id]);

  const defaultCurrency = accounts[0]?.currency ?? 'AED';
  const peopleFor = (t: Target | null): DraftPerson[] => {
    if (!t) return [];
    if (t.kind === 'friend') return friendPeople(s.friends.find((f) => f.id === t.id)?.name ?? 'Friend');
    const g = s.group(t.id);
    const involved = new Set(editing ? [...Object.keys(editing.paid), ...Object.keys(editing.shares)] : []);
    return (g?.members ?? []).filter((m) => !m.removed || involved.has(m.id)).map((m) => ({ key: m.id, name: m.name, isMe: m.isMe }));
  };

  const memoryFor = (t: Target, title: string, categoryId?: string): { memberIds: string[]; splitType: Parameters<typeof applyHabit>[2]['splitType']; reason: string } | null => {
    if (t.kind !== 'group') return null;
    const habit = s.habitFor({ ...(title.trim() ? { merchant: title.trim() } : {}), ...(categoryId ? { categoryId } : {}) });
    if (habit && habit.groupId === t.id) return { memberIds: habit.memberIds, splitType: habit.splitType, reason: habit.reason };
    const a = s.groupActivity(t.id).find((x) => x.kind === 'expense');
    const e = a ? s.expense(t.id, a.id) : null;
    if (!e) return null;
    return { memberIds: Object.keys(e.shares).filter((k) => (e.shares[k] ?? 0) > 0), splitType: e.split.type, reason: 'Same people and split as your last bill here.' };
  };

  const [target, setTarget] = useState<Target | null>(() => {
    if (editing) return { kind: 'group', id: editing.groupId };
    if (params.groupId) return { kind: 'group', id: params.groupId };
    if (params.friendId) return { kind: 'friend', id: params.friendId };
    if (suggestion) return { kind: 'group', id: suggestion.groupId };
    // A new bill starts in your most recent group, so it takes fewer taps. The chips above change it.
    const recent = s.groups.find((g) => !g.archived);
    return recent ? { kind: 'group', id: recent.id } : null;
  });
  const [smartNote, setSmartNote] = useState(() => (!editing && !entry && target ? (memoryFor(target, '', undefined)?.reason ?? '') : ''));
  const [categoryId, setCategoryId] = useState<string | undefined>(editing?.categoryId ?? entry?.categoryId);
  const [note, setNote] = useState(editing?.note ?? '');
  const [draft, setDraft] = useState<Draft>(() => {
    const people = peopleFor(target);
    const g = target?.kind === 'group' ? s.group(target.id) : null;
    const currency = editing?.currency ?? entry?.money.currency ?? g?.currency ?? defaultCurrency;
    if (editing) return draftFromExpense(editing, people);
    let d = newDraft(people, { currency, date: todayIso() });
    if (entry) {
      const base = s.draftFromEntry(entry, suggestion);
      d = { ...d, title: base.title, currency: base.currency, amountText: fixedMinor(base.totalMinor), date: base.at.slice(0, 10) };
      if (suggestion) d = applyHabit(d, people, suggestion);
    }
    if (!entry && target) {
      const mem = memoryFor(target, '', undefined);
      if (mem) d = applyHabit(d, people, mem);
    }
    if (params.amount) d = { ...d, amountText: params.amount };
    return d;
  });
  const [error, setError] = useState('');
  const [scanNote, setScanNote] = useState('');
  const [scanning, setScanning] = useState(false);
  const people = useMemo(() => peopleFor(target), [target, s.friends, s.groups]); // eslint-disable-line react-hooks/exhaustive-deps
  const ev = evaluate(draft, people);

  const choose = (t: Target) => {
    const ps = peopleFor(t);
    const g = t.kind === 'group' ? s.group(t.id) : null;
    let d = retarget(draft, ps);
    if (g && !draft.amountText.trim()) d = { ...d, currency: g.currency };
    const mem = memoryFor(t, draft.title, categoryId);
    if (mem) {
      d = applyHabit(d, ps, mem);
      setSmartNote(mem.reason);
    } else setSmartNote('');
    setTarget(t);
    setDraft(d);
    setError('');
  };

  const scan = async (from: 'camera' | 'gallery') => {
    setScanNote('');
    try {
      const photo = await takeBillPhoto(from);
      if (!photo) return;
      setScanning(true);
      const text = await readImageText(photo.uri);
      removeAttachment(photo);
      const parsed = parseBillItems(text);
      const guess = readReceipt(text);
      setDraft((d) => applyBill(d, parsed, guess.merchant));
      if (!parsed.items.length) setScanNote('Could not read the items. Add them by hand.');
      else if (parsed.gapMinor) setScanNote('Read the items. They do not match the total on the bill, so check the prices, tax and tip.');
      else setScanNote('Filled from the bill. Check it, then pick who had what.');
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  const save = () => {
    if (!target) return setError('Pick a group or a friend.');
    const input = toInput(draft, people, atFor(draft.date, nowLocal()));
    if (!input) return setError(ev.error ?? 'Check the bill.');
    const extra = {
      ...(categoryId ? { categoryId } : {}),
      ...(note.trim() ? { note: note.trim() } : {}),
      ...(editing?.merchant ? { merchant: editing.merchant } : {}),
      ...(entry ? { entryId: entry.id, source: 'sms' as const, ...(entry.merchant ? { merchant: entry.merchant } : {}) } : {}),
    };
    const r = editing ? s.editExpense(editing.groupId, editing.id, { ...input, ...extra }) : s.addExpense({ ...(target.kind === 'group' ? { groupId: target.id } : { friendId: target.id }), ...input, ...extra });
    if (!r.ok) return setError(r.error);
    close();
  };

  const remove = async () => {
    if (!editing) return;
    const ok = await confirmAction('Delete this bill?', 'It goes for everyone in the group.', 'Delete');
    if (!ok) return;
    const r = s.deleteExpense(editing.groupId, editing.id);
    if (!r.ok) return setError(r.error);
    close();
  };

  const meKey = people.find((x) => x.isMe)?.key ?? '';
  const money = (minor: number) => formatMoney({ minor, currency: draft.currency });
  const summary = (() => {
    if (!target || ev.totalMinor <= 0) return null;
    if (draft.type === 'exact' && ev.leftMinor) return { ok: false, text: ev.leftMinor > 0 ? `${money(ev.leftMinor)} left to assign` : `${money(-ev.leftMinor)} too much` };
    if (draft.type === 'percent' && ev.leftPercent) return { ok: false, text: ev.leftPercent > 0 ? `${ev.leftPercent}% left to assign` : `${-ev.leftPercent}% too much` };
    if (draft.payer === MULTI && ev.paidLeftMinor) return { ok: false, text: ev.paidLeftMinor > 0 ? `${money(ev.paidLeftMinor)} of what was paid is missing` : `${money(-ev.paidLeftMinor)} paid too much` };
    if (!ev.ready) return null;
    const share = ev.perPerson[meKey] ?? 0;
    const paid = ev.paid === 'me' ? ev.totalMinor : ev.paid ? (ev.paid[meKey] ?? 0) : 0;
    const net = paid - share;
    return { ok: true, text: net > 0 ? `You lend ${money(net)}` : net < 0 ? `You owe ${money(-net)}` : `Your share is ${money(share)}` };
  })();
  const spendCats = categories.filter((c) => c.kind !== 'income' && c.kind !== 'transfer').slice(0, 12);
  const targetName = target ? (target.kind === 'friend' ? s.friends.find((f) => f.id === target.id)?.name : s.group(target.id)?.name) : undefined;
  const hasTargets = s.groups.length + s.friends.length > 0;

  return (
    <SheetScreen
      testID="expense.screen"
      title={editing ? 'Edit bill' : 'Add a bill'}
      left={<NavLink testID="expense.cancel" label="Cancel" onPress={close} />}
      right={<NavLink testID="expense.save" label="Save" bold onPress={save} />}
      footer={
        <>
          {error ? (
            <Text testID="expense.error" style={{ fontSize: 13, color: p.neg, textAlign: 'center' }}>
              {error}
            </Text>
          ) : summary ? (
            <View testID="expense.summary" style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              {summary.ok ? <Icon name="check" size={14} color={p.pos} width={2.8} /> : null}
              <Text testID="expense.summary.text" style={{ fontSize: 14, fontWeight: '700', color: summary.ok ? p.pos : p.text }}>
                {summary.text}
              </Text>
            </View>
          ) : !ev.ready && draft.title.trim() && ev.totalMinor > 0 ? (
            <Text testID="expense.hint" style={{ fontSize: 13, color: p.sub, textAlign: 'center' }}>
              {ev.error}
            </Text>
          ) : null}
          <PrimaryButton testID="expense.submit" label={editing ? 'Save changes' : 'Save bill'} disabled={!target || !ev.ready} onPress={save} />
        </>
      }
    >
      {entry ? (
        <Card testID="expense.entry" style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="link" size={16} color={p.accent} />
          <Text style={{ flex: 1, fontSize: 13, color: p.sub }}>From your card spend. Only your share counts as your spending.</Text>
        </Card>
      ) : null}

      {editing ? null : (
        <>
          <GroupLabel>Split with</GroupLabel>
          {hasTargets ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
              {s.groups
                .filter((g) => !g.archived)
                .map((g) => (
                  <TargetChip key={g.id} testID={`expense.target.${g.name}`} on={target?.kind === 'group' && target.id === g.id} onPress={() => choose({ kind: 'group', id: g.id })} label={g.name} icon={<GroupBadge group={g} size={26} />} />
                ))}
              {s.friends.map((f) => (
                <TargetChip
                  key={f.id}
                  testID={`expense.target.${f.name}`}
                  on={target?.kind === 'friend' && target.id === f.id}
                  onPress={() => choose({ kind: 'friend', id: f.id })}
                  label={f.name}
                  icon={<Avatar name={f.name} emoji={f.emoji} size={26} />}
                />
              ))}
            </ScrollView>
          ) : (
            <Card testID="expense.no-targets" style={{ padding: 14, gap: 10 }}>
              <Text style={{ fontSize: 15, color: p.text }}>Add a friend or a group first. It takes a few seconds.</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <PrimaryButton testID="expense.add-friend" tone="plain" label="Add a friend" onPress={() => router.push('/split/add-friend')} />
                </View>
                <View style={{ flex: 1 }}>
                  <PrimaryButton testID="expense.add-group" tone="plain" label="New group" onPress={() => router.push('/split/add-group')} />
                </View>
              </View>
            </Card>
          )}
        </>
      )}
      {editing && targetName ? <Text style={{ fontSize: 13, color: p.sub, marginHorizontal: 4 }}>In {targetName}</Text> : null}

      {smartNote ? (
        <Card testID="expense.smart" style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="bolt" size={16} color={p.accent} />
          <Text style={{ flex: 1, fontSize: 13, color: p.text }}>{smartNote}</Text>
        </Card>
      ) : suggestion && target?.kind === 'group' && target.id === suggestion.groupId ? (
        <Card testID="expense.smart" style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Icon name="bolt" size={16} color={p.accent} />
          <Text style={{ flex: 1, fontSize: 13, color: p.text }}>{suggestion.reason}</Text>
        </Card>
      ) : null}

      {target ? (
        <>
          <ExpenseEditor draft={draft} onChange={(d) => (setDraft(d), setError(''))} people={people} onScan={scan} scanNote={scanNote} scanning={scanning} />
          <GroupLabel>Details</GroupLabel>
          <Card>
            <FormRow label="Date">
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <DateField testID="expense.date" value={draft.date} onChange={(v) => setDraft({ ...draft, date: v })} title="Paid on" max={todayIso()} />
              </View>
            </FormRow>
            <FormRow label="Note" last>
              <FormInput testID="expense.note" value={note} onChange={setNote} placeholder="Optional" />
            </FormRow>
          </Card>
          <GroupLabel>Category</GroupLabel>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingRight: 8 }}>
            {spendCats.map((c) => (
              <Chip key={c.id} testID={`expense.category.${c.name}`} label={c.name} on={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? undefined : c.id)} />
            ))}
          </ScrollView>
          {editing ? <PrimaryButton testID="expense.delete" tone="plain" label="Delete this bill" onPress={() => void remove()} /> : null}
        </>
      ) : (
        <Card>
          <Text testID="expense.pick" style={{ padding: 20, fontSize: 15, color: p.sub, textAlign: 'center' }}>
            Pick who you are splitting with. Then enter the amount.
          </Text>
        </Card>
      )}
    </SheetScreen>
  );
}

function TargetChip({ label, on, onPress, icon, testID }: { label: string; on: boolean; onPress: () => void; icon: React.ReactNode; testID: string }) {
  const { p } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        height: 42,
        paddingLeft: 8,
        paddingRight: 14,
        borderRadius: 21,
        backgroundColor: on ? p.accent : p.card,
        borderWidth: p.modern ? 1 : 0,
        borderColor: on ? p.accent : p.line,
      }}
    >
      {icon}
      <Text style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );
}
