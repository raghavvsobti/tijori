import { useState } from 'react';
import { shopStats } from '../lib/shop';
import { twinOf } from '../lib/double-charge';
import { Image, Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { balancesAfter, cardPayment, formatMoney, money, outstanding, entryKindFor } from '@tijori/core';
import { Card, Empty, GroupLabel, Icon, IconTile, NavLink, Row, SheetScreen, noOutline } from '../components/ui';
import { FormInput, FormRow } from '../components/form';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { RECEIPTS_KEY, openAttachment, type Receipts } from '../lib/attachments';
import { nowLocal } from '../lib/clock';
import { SPLITS_KEY, applyEdit, editOf, equalShares, initials, sourceMessage, splitError, splitPeople, type EntryEdit, type Splits } from '../lib/entry-detail';
import { formatSigned } from '../lib/format';
import { newId } from '../lib/ids';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { accountLabel, whenLabel } from '../lib/present';
import { canCopy, copyParams } from '../lib/copy-entry';
import { categoryLook, tone, useTheme } from '../lib/theme';
import { DateField } from '../components/date-field';
import { todayIso } from '../lib/plans';
import { useSplit } from '../lib/split/use-split';
import { formatAbs } from '../lib/format';

interface Line {
  key: string;
  name: string;
  share: string;
}

const KIND_LABEL: Record<string, string> = { transfer: 'Transfer', refund: 'Refund', income: 'Income', adjustment: 'Balance update', opening: 'Opening balance', investment: 'Investment', expense: 'Expense' };

/** One transaction: where it came from, its details to edit, a bill split into Give & Take, delete. */
export default function EntryDetail() {
  const router = useRouter();
  const { p } = useTheme();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { store, version, accounts, categories, settings, updateEntry, deleteEntry } = useAppState();
  void version;
  const entry = store.entries().find((e) => e.id === id);
  const [receipts] = usePersisted<Receipts>(settings, RECEIPTS_KEY, {});
  const [people, setPeople] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const [splits, setSplits] = usePersisted<Splits>(settings, SPLITS_KEY, {});
  const [edit, setEdit] = useState<EntryEdit | null>(() => (entry ? editOf(entry) : null));
  const [lines, setLines] = useState<Line[]>([]);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'));
  const shop = entry ? shopStats(store.entries(), entry) : null;
  const twin = entry ? twinOf(entry, store.entries()) : undefined;
  const splitApi = useSplit();
  const splitInfo = entry ? splitApi.entrySplit(entry.id) : null;
  const back = <NavLink testID="entry.back" label="Activity" onPress={close} />;

  if (!entry || !edit) {
    return (
      <SheetScreen testID="entry.screen" title="Transaction detail" left={back}>
        <Empty testID="entry.missing" title="Transaction not found" body="It may have been deleted." />
      </SheetScreen>
    );
  }

  const set = (patch: Partial<EntryEdit>) => {
    setEdit({ ...edit, ...patch });
    setError('');
  };
  const account = accounts.find((a) => a.id === edit.accountId);
  const sms = sourceMessage(entry, store.recentMessages());
  const bill = receipts[entry.id];
  const look = categoryLook(edit.categoryId, entry.kind);
  const after = balancesAfter(store.entries()).get(entry.id);
  // Cash withdrawals and pot moves are transfers the app made itself; their category stays put.
  const categorized = entry.kind === 'expense' || entry.kind === 'income' || entry.kind === 'refund' || entry.kind === 'investment' || (entry.kind === 'transfer' && (!entry.transferId || !!entry.categoryId));
  const cats = categorized ? categories.filter((c) => (entry.money.minor > 0 ? c.kind === 'income' || c.kind === 'transfer' : c.kind !== 'income')) : [];
  const sameCurrency = accounts.filter((a) => a.currency === entry.money.currency);
  const canSplit = entry.money.minor < 0 && entry.kind !== 'transfer';
  const splitWith = (splits[entry.id] ?? []).map((pid) => people.find((x) => x.id === pid)).filter((x): x is Person => !!x);
  const title = edit.merchant.trim() || KIND_LABEL[entry.kind] || 'Transaction';

  const addPerson = () => {
    const next = [...lines, { key: newId('line'), name: '', share: '' }];
    const shares = equalShares(entry.money, splitWith.length + next.length);
    setLines(next.map((l, i) => ({ ...l, share: (shares[splitWith.length + i]!.minor / 100).toFixed(2) })));
    setError('');
  };

  const save = () => {
    const r = applyEdit(entry, edit, accounts, nowLocal());
    if ('error' in r) return setError(r.error);
    if (lines.length) {
      const shareLines = lines.map((l) => ({ name: l.name, minor: tryParseAmount(l.share, entry.money.currency)?.minor ?? NaN }));
      const already = splitWith.reduce((s, x) => s + x.money.minor, 0);
      const problem = splitError(money(Math.abs(entry.money.minor) - already, entry.money.currency), shareLines);
      if (problem) return setError(problem);
      const made = splitPeople(r.entry, shareLines, newId);
      setPeople([...people, ...made]);
      setSplits({ ...splits, [entry.id]: [...(splits[entry.id] ?? []), ...made.map((x) => x.id)] });
    }
    const picked = categories.find((c) => c.id === r.entry.categoryId);
    // The category decides the kind: transfers and deposits stop counting as spending. A refund stays a refund.
    const kind = categorized && picked ? (entry.kind === 'refund' && (picked.kind === 'expense' || picked.kind === 'income') ? 'refund' : entryKindFor(picked, entry.money.minor)) : r.entry.kind;
    updateEntry({ ...r.entry, kind });
    close();
  };

  const remove = () => {
    deleteEntry(entry.id);
    close();
  };

  return (
    <SheetScreen testID="entry.screen" title="Transaction detail" left={back} right={<NavLink testID="entry.save" label="Save" bold onPress={save} />}>
      <View style={{ alignItems: 'center', gap: 6, paddingTop: 8, paddingBottom: 4 }}>
        <IconTile name={look.icon} tint={look.tone} size={48} />
        <Text testID="entry.merchant-title" numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', color: p.text }}>
          {title}
        </Text>
        <Text testID="entry.amount" style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.6, color: entry.kind === 'transfer' ? p.sub : entry.money.minor > 0 ? p.pos : p.text }}>
          {formatSigned(entry.money)}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {whenLabel(entry.occurredAt, new Date())} · {accountLabel(accounts.find((a) => a.id === entry.accountId))}
        </Text>
        {after ? (
          <Text testID="entry.balance-after" style={{ fontSize: 13, fontWeight: '600', color: p.text }}>
            {accounts.find((a) => a.id === entry.accountId)?.kind === 'card'
              ? after.minor < 0
                ? `Owed ${formatMoney(money(-after.minor, after.currency))} after this`
                : 'Nothing owed after this'
              : `Balance after this: ${formatMoney(after)}`}
          </Text>
        ) : null}
      </View>

      {error ? (
        <Text testID="entry.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}

      {twin ? (
        <Card testID="entry.twin" style={{ padding: 14, gap: 6, borderWidth: 1, borderColor: p.neg }}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: p.neg }}>Charged twice?</Text>
          <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>
            The same amount went to {twin.merchant} at {twin.occurredAt.slice(11, 16)} too, from the same account. If you paid once, ask your bank to reverse one. If both are right, leave it.
          </Text>
          <Text testID="entry.twin.open" onPress={() => router.replace(`/entry?id=${twin.id}`)} style={{ fontSize: 15, fontWeight: '600', color: p.link }}>
            See the other payment
          </Text>
        </Card>
      ) : null}

      {splitInfo ? (
        <Card
          testID="entry.split-summary"
          onPress={() => router.push({ pathname: '/split/expense', params: { groupId: splitInfo.groupId, id: splitInfo.expenseId } })}
          style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}
        >
          <IconTile name="split" tint="teal" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Split with friends</Text>
            <Text testID="entry.split-text" style={{ fontSize: 14, color: p.sub }}>
              Your share {formatAbs(splitInfo.spent)}. Friends owe you {formatAbs(splitInfo.lent)}.
            </Text>
          </View>
          <Icon name="chevron" size={14} color={p.chev} width={2.4} />
        </Card>
      ) : canSplit ? (
        <Card testID="entry.split" onPress={() => router.push({ pathname: '/split/expense', params: { entry: entry.id } })} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconTile name="split" tint="teal" />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Split this</Text>
            <Text style={{ fontSize: 13, color: p.sub }}>Share it with friends. Only your part counts as your spending.</Text>
          </View>
          <Icon name="chevron" size={14} color={p.chev} width={2.4} />
        </Card>
      ) : null}

      {bill ? (
        <Card>
          <Pressable testID="entry.bill" onPress={() => void openAttachment(bill)} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, backgroundColor: pressed ? p.fill : 'transparent' })}>
            <Image source={{ uri: bill.uri }} style={{ width: 48, height: 64, borderRadius: 8, backgroundColor: p.fill }} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>Bill photo</Text>
              <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                {bill.name}
              </Text>
            </View>
            <Icon name="chevron" size={14} color={p.chev} width={2.4} />
          </Pressable>
        </Card>
      ) : null}

      {shop ? (
        <Card testID="entry.shop" style={{ padding: 14, gap: 4 }} onPress={() => router.push({ pathname: '/search', params: { q: entry.merchant ?? '' } })}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ flex: 1, fontSize: 15, fontWeight: '700', color: p.text }}>{shop.monthCount > 1 ? `${shop.monthCount} times here this month` : `${shop.allCount} times here so far`}</Text>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.link }}>See all</Text>
          </View>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
            {shop.monthCount > 1 ? `${formatMoney(money(shop.monthMinor, entry.money.currency))} this month. ` : ''}
            Usual bill {formatMoney(money(shop.usualMinor, entry.money.currency))}.
          </Text>
          {shop.times !== null ? (
            <Text testID="entry.shop.times" style={{ fontSize: 13, fontWeight: '600', color: shop.times > 1 ? p.neg : p.pos }}>
              {shop.times > 1 ? `This one is ${shop.times} times your usual bill here.` : 'This one is well under your usual bill here.'}
            </Text>
          ) : null}
        </Card>
      ) : null}

      {sms ? (
        <View style={{ gap: 6 }}>
          <GroupLabel>Original SMS</GroupLabel>
          <Card testID="entry.sms">
            <View style={{ padding: 14, gap: 6 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
                {sms.sender} · {whenLabel(sms.receivedAt, new Date())}
              </Text>
              <Text selectable style={{ fontSize: 15, lineHeight: 21, color: p.text }}>
                {sms.body}
              </Text>
            </View>
          </Card>
        </View>
      ) : null}

      {sms && cardPayment(sms.body) ? (
        <Card>
          <Row testID="entry.cards" icon="card" iconTone="purple" title="Credit card bill" meta="Paid from your bank, not counted as spending. See what the card owes now." chevron onPress={() => router.push('/cards')} last />
        </Card>
      ) : null}

      <GroupLabel>Details</GroupLabel>
      <Card>
        <FormRow label="Merchant">
          <FormInput testID="entry.merchant" value={edit.merchant} onChange={(t) => set({ merchant: t })} placeholder="Shop or person" />
        </FormRow>
        <FormRow label="Note">
          <FormInput testID="entry.note" value={edit.note} onChange={(t) => set({ note: t })} placeholder="Add a note" />
        </FormRow>
        <FormRow label="Date and time" last>
          <DateField testID="entry.when" value={edit.when} onChange={(t) => set({ when: t })} title="Date and time" max={todayIso()} time />
        </FormRow>
      </Card>

      {cats.length ? (
        <>
          <GroupLabel>Category</GroupLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {cats.map((c) => {
              const on = edit.categoryId === c.id;
              const cl = categoryLook(c.id);
              return (
                <Pressable
                  key={c.id}
                  testID={`entry.category.${c.id}`}
                  onPress={() => set({ categoryId: c.id })}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card }}
                >
                  <Icon name={cl.icon} size={15} color={tone(p, cl.tone).fg} />
                  <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {sameCurrency.length > 1 || !account ? (
        <>
          <GroupLabel>Account</GroupLabel>
          <Card>
            {sameCurrency.map((a, i) => (
              <Pressable
                key={a.id}
                testID={`entry.account.${a.id}`}
                onPress={() => set({ accountId: a.id })}
                style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: i === sameCurrency.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
              >
                <Text style={{ fontSize: 17, color: p.text }}>{accountLabel(a)}</Text>
                {a.id === edit.accountId ? <Icon name="check" size={18} color={p.link} width={2.6} /> : null}
              </Pressable>
            ))}
          </Card>
        </>
      ) : null}

      {canSplit ? (
        <View style={{ gap: 6 }}>
          <GroupLabel>Split this bill</GroupLabel>
          <Card>
            {splitWith.map((x) => (
              <Pressable
                key={x.id}
                testID={`entry.split.${x.name}`}
                onPress={() => router.push({ pathname: '/person', params: { id: x.id } })}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 10,
                  backgroundColor: pressed ? p.fill : 'transparent',
                  borderBottomWidth: 0.5,
                  borderBottomColor: p.sep,
                })}
              >
                <Avatar name={x.name} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{x.name}</Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>{outstanding(x).minor > 0 ? 'Owes you' : 'Paid back'}</Text>
                </View>
                <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{formatMoney(x.money)}</Text>
              </Pressable>
            ))}
            {lines.map((l, i) => (
              <View key={l.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
                <Avatar name={l.name || '?'} />
                <TextInput
                  testID={`entry.split-name.${i}`}
                  value={l.name}
                  onChangeText={(t) => setLines(lines.map((x) => (x.key === l.key ? { ...x, name: t } : x)))}
                  placeholder="Name"
                  placeholderTextColor={p.chev}
                  autoFocus={i === lines.length - 1 && !l.name}
                  style={{ ...noOutline, flex: 1, minWidth: 0, fontSize: 15, color: p.text, paddingVertical: 8 }}
                />
                <TextInput
                  testID={`entry.split-share.${i}`}
                  value={l.share}
                  onChangeText={(t) => setLines(lines.map((x) => (x.key === l.key ? { ...x, share: t } : x)))}
                  placeholder="0.00"
                  placeholderTextColor={p.chev}
                  keyboardType="decimal-pad"
                  style={{ ...noOutline, width: 90, fontSize: 15, color: p.text, textAlign: 'right', paddingVertical: 8 }}
                />
                <Pressable testID={`entry.split-remove.${i}`} accessibilityLabel="Remove person" hitSlop={8} onPress={() => setLines(lines.filter((x) => x.key !== l.key))}>
                  <Icon name="trash" size={16} color={p.sub} />
                </Pressable>
              </View>
            ))}
            <Pressable testID="entry.split-add" onPress={addPerson} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, backgroundColor: pressed ? p.fill : 'transparent' })}>
              <Icon name="plus" size={16} color={p.link} width={2.4} />
              <Text style={{ fontSize: 15, color: p.link }}>Add person · split equally</Text>
            </Pressable>
          </Card>
          <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>{lines.length ? 'Their share goes to Give & Take when you save.' : 'Their share goes to Give & Take.'}</Text>
        </View>
      ) : null}

      {canCopy(entry) ? (
        <Card style={{ marginTop: 8 }}>
          <Pressable
            testID="entry.duplicate"
            accessibilityRole="button"
            onPress={() => router.replace({ pathname: '/add-log', params: copyParams(entry, categories) })}
            style={({ pressed }) => ({ minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? p.fill : 'transparent' })}
          >
            <Text style={{ fontSize: 17, color: p.link }}>{entry.kind === 'income' ? 'Duplicate income' : 'Duplicate expense'}</Text>
          </Pressable>
        </Card>
      ) : null}

      <Card style={{ marginTop: canCopy(entry) ? 0 : 8 }}>
        <Pressable testID="entry.delete" onPress={remove} style={({ pressed }) => ({ minHeight: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: pressed ? p.fill : 'transparent' })}>
          <Text style={{ fontSize: 17, color: p.neg }}>Delete transaction</Text>
        </Pressable>
      </Card>
    </SheetScreen>
  );
}

function Avatar({ name }: { name: string }) {
  const { p } = useTheme();
  const t = tone(p, 'green');
  return (
    <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 12, fontWeight: '700', color: t.fg }}>{initials(name) || '?'}</Text>
    </View>
  );
}
