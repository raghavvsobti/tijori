import { useState } from 'react';
import { matchShops, recentShops } from '../lib/shop';
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { NewCategory, PlusIcon } from '../components/new-category';
import { Card, GroupLabel, Icon, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { recordGiveTake, useAppState } from '../lib/app-state';
import { PersonPicker } from '../components/person-pick';
import type { PersonPick } from '../lib/give-take-link';
import { tryParseAmount } from '../lib/amount';
import { newId } from '../lib/ids';
import { nowLocal } from '../lib/clock';
import { anchorAfter } from '../lib/backdate';
import { FormSwitch, isDate } from '../components/form';
import { GIVE_TAKE_CATEGORY_ID, type Entry } from '@tijori/core';
import { accountLabel } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';
import { RECEIPTS_KEY, keepBill, removeAttachment, takeBillPhoto, type Receipts } from '../lib/attachments';
import type { Attachment } from '../lib/assets';
import { usePersisted } from '../lib/persisted';
import { readReceipt } from '../lib/receipt';
import { readImageText } from '../modules/sms-reader';
import { DateField } from '../components/date-field';

type Kind = 'expense' | 'income';

/** A manual entry for spend that never arrives by SMS: cash, a friend's transfer. */
export default function AddLog() {
  const router = useRouter();
  const { p } = useTheme();
  const params = useLocalSearchParams<{ kind?: string; account?: string; category?: string; amount?: string; merchant?: string; date?: string; bill?: string; billName?: string; billMime?: string; note?: string }>();
  const { accounts, categories, addEntry, addPastEntry, store, settings } = useAppState();
  const [receipts, setReceipts] = usePersisted<Receipts>(settings, RECEIPTS_KEY, {});
  // A bill shared to Tijori arrives as a file in the cache; keep a copy so it stays with the entry.
  const [bill, setBill] = useState<Attachment | null>(() => (params.bill ? keepBill(params.bill, params.billName ?? 'bill', params.billMime) : null));
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState(params.bill ? (params.note ?? (params.amount ? 'Filled from the bill. Check the amount before you save.' : 'Could not find the total. Type it in.')) : '');
  const [kind, setKind] = useState<Kind>(params.kind === 'income' ? 'income' : 'expense');
  const [accountId, setAccountId] = useState(params.account ?? accounts.find((a) => a.kind !== 'cash')?.id ?? accounts[0]?.id ?? '');
  const [amountText, setAmountText] = useState(params.amount && /^[\d.,]+$/.test(params.amount) ? params.amount : '');
  const [merchant, setMerchant] = useState(params.merchant ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(params.category);
  const [error, setError] = useState('');
  const [date, setDate] = useState(params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && params.date <= nowLocal().slice(0, 10) ? params.date : nowLocal().slice(0, 10));
  // null until the user flips the switch: a card defaults to "not in what I owe", anything else to "already in my balance".
  const [keepChoice, setKeep] = useState<boolean | null>(null);
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const keep = keepChoice ?? account?.kind !== 'card';
  // Give & take sits with both expenses and income: money lent out, or borrowed and paid back in.
  const cats = categories.filter((c) => c.kind === kind || c.id === GIVE_TAKE_CATEGORY_ID);
  const [person, setPerson] = useState<PersonPick | null>(null);
  // A shop paid before brings its category along, until a category is picked by hand.
  const known = kind === 'expense' ? recentShops(store.entries(), 200).find((sh) => sh.merchant.toLowerCase() === merchant.trim().toLowerCase())?.categoryId : undefined;
  // No silent first-in-the-list pick: a wrong category is worse than one more tap.
  const pickedId = categoryId ?? (known && cats.some((c) => c.id === known) ? known : undefined);
  // Behind the account's last balance update? Then the bank balance the user typed likely includes it.
  const past = !!account && isDate(date) && !!anchorAfter(store.entries(), account.id, `${date}T12:00`);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const scan = async (from: 'camera' | 'gallery') => {
    setScanNote('');
    try {
      const photo = await takeBillPhoto(from);
      if (!photo) return;
      if (bill) removeAttachment(bill);
      setBill(photo);
      setScanning(true);
      const guess = readReceipt(await readImageText(photo.uri));
      if (guess.amount) setAmountText(guess.amount);
      if (guess.merchant && !merchant.trim()) setMerchant(guess.merchant);
      if (guess.date && guess.date <= nowLocal().slice(0, 10)) setDate(guess.date);
      setKind('expense');
      setScanNote(guess.amount ? 'Filled from the bill. Check the amount before you save.' : 'Could not find the total. Type it in.');
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : String(e));
    } finally {
      setScanning(false);
    }
  };

  const shops = matchShops(recentShops(store.entries(), 12), merchant).slice(0, 6);
  const save = () => {
    if (!account) return;
    const parsed = tryParseAmount(amountText, account.currency);
    if (!parsed || parsed.minor === 0) {
      setError('Enter an amount like 95 or 1,250.50');
      return;
    }
    const minor = Math.abs(parsed.minor);
    if (!isDate(date) || date > nowLocal().slice(0, 10)) {
      setError('Pick a date, today or earlier');
      return;
    }
    if (!pickedId && cats.length > 0) {
      setError('Pick a category');
      return;
    }
    const giveTake = pickedId === GIVE_TAKE_CATEGORY_ID;
    if (giveTake && !person) {
      setError('Pick who this money is with');
      return;
    }
    const today = date === nowLocal().slice(0, 10);
    const signed = { ...parsed, minor: kind === 'expense' ? -minor : minor };
    let lent: { personId: string; note: string } | null = null;
    if (giveTake && person) {
      try {
        lent = recordGiveTake(settings, person, signed);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
        return;
      }
    }
    const entry: Entry = {
      id: newId('ent'),
      accountId: account.id,
      kind: lent ? 'transfer' : kind,
      money: signed,
      occurredAt: today ? nowLocal() : `${date}T12:00`,
      source: 'manual',
      ...(pickedId ? { categoryId: pickedId! } : {}),
      ...(merchant.trim() ? { merchant: merchant.trim() } : {}),
      // Kept with the person, never paired with another account as a transfer.
      ...(lent ? { note: lent.note, transferId: `gt_${lent.personId}_${Date.now()}` } : {}),
    };
    if (today) addEntry(entry);
    else addPastEntry(entry, past && keep);
    if (bill) setReceipts({ ...receipts, [entry.id]: bill });
    close();
  };

  return (
    <SheetScreen
      testID="add-log.screen"
      title="New log"
      left={
        <NavLink
          label="Cancel"
          onPress={() => {
            if (bill) removeAttachment(bill);
            close();
          }}
        />
      }
      right={<NavLink testID="add-log.save" label="Save" bold onPress={save} />}
    >
      <Segmented<Kind>
        options={[
          { key: 'expense', label: 'Expense' },
          { key: 'income', label: 'Income' },
        ]}
        value={kind}
        onChange={(k) => {
          setKind(k);
          setCategoryId(undefined);
        }}
      />

      {Platform.OS !== 'web' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable testID="add-log.scan" onPress={() => void scan('camera')} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, backgroundColor: p.card }}>
            <Icon name="camera" size={18} color={p.link} />
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>Scan bill</Text>
          </Pressable>
          <Pressable
            testID="add-log.bill-gallery"
            onPress={() => void scan('gallery')}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, backgroundColor: p.card }}
          >
            <Icon name="doc" size={18} color={p.link} />
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>From photos</Text>
          </Pressable>
        </View>
      ) : null}
      {bill || scanning || scanNote ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {bill ? <Image source={{ uri: bill.uri }} style={{ width: 48, height: 64, borderRadius: 8, backgroundColor: p.fill }} /> : null}
          {scanning ? <ActivityIndicator /> : null}
          <Text style={{ flex: 1, fontSize: 13, color: p.sub }}>{scanning ? 'Reading the bill…' : scanNote}</Text>
        </View>
      ) : null}

      <View style={{ alignItems: 'center', gap: 10, paddingTop: 18, paddingBottom: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
          <Text style={{ fontSize: 24, fontWeight: '600', color: p.sub }}>{account?.currency ?? ''}</Text>
          <TextInput
            testID="add-log.amount"
            value={amountText}
            onChangeText={(t) => {
              setAmountText(t);
              setError('');
            }}
            placeholder="0.00"
            placeholderTextColor={p.chev}
            keyboardType="decimal-pad"
            autoFocus
            style={{ ...noOutline, minWidth: 160, fontSize: 56, fontWeight: '700', letterSpacing: -1, color: p.text, textAlign: 'center', padding: 0 }}
          />
        </View>
        {error ? (
          <Text testID="add-log.error" style={{ fontSize: 13, color: p.neg }}>
            {error}
          </Text>
        ) : null}
      </View>

      <Card>
        <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 17, color: p.text, width: 70 }}>Where</Text>
          <TextInput
            testID="add-log.merchant"
            value={merchant}
            onChangeText={setMerchant}
            placeholder="Shop or person"
            placeholderTextColor={p.chev}
            style={{ ...noOutline, flex: 1, fontSize: 17, color: p.text, textAlign: 'right', paddingVertical: 10 }}
          />
        </View>
      </Card>

      {kind === 'expense' && shops.length > 0 ? (
        <ScrollView testID="add-log.shops" horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }} style={{ marginHorizontal: -16, marginTop: -4 }}>
          {shops.map((sh) => (
            <Pressable
              key={sh.merchant}
              testID={`add-log.shop.${sh.merchant}`}
              accessibilityRole="button"
              accessibilityLabel={`Fill in ${sh.merchant}`}
              onPress={() => {
                setMerchant(sh.merchant);
                if (sh.categoryId && categories.some((c) => c.id === sh.categoryId)) setCategoryId(sh.categoryId);
                if (!params.account && accounts.some((a) => a.id === sh.accountId)) setAccountId(sh.accountId);
              }}
              style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, flexDirection: 'row', alignItems: 'center', gap: 6 }}
            >
              <Icon name="refresh" size={13} color={p.sub} />
              <Text style={{ fontSize: 14, fontWeight: '600', color: p.text }}>{sh.merchant}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      <Card>
        <View style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 17, color: p.text, width: 70 }}>Date</Text>
          <DateField testID="add-log.date" value={date} onChange={setDate} title="Date" max={nowLocal().slice(0, 10)} />
        </View>
        {past ? (
          <FormSwitch
            label={account?.kind === 'card' ? 'Already in what I owe' : 'Already in my balance'}
            hint={account?.kind === 'card' ? 'Adds it to history, keeps today’s owed amount' : 'Adds it to history, keeps today’s balance'}
            value={keep}
            onChange={setKeep}
            last
          />
        ) : null}
      </Card>

      <GroupLabel>Account</GroupLabel>
      <Card>
        {accounts.map((a, i) => (
          <Pressable
            key={a.id}
            onPress={() => {
              setAccountId(a.id);
              setKeep(null);
            }}
            style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: i === accounts.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
          >
            <Text style={{ fontSize: 17, color: p.text }}>{accountLabel(a)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ fontSize: 15, color: p.sub }}>{a.currency}</Text>
              {a.id === account?.id ? <Icon name="check" size={18} color={p.link} width={2.6} /> : <View style={{ width: 18 }} />}
            </View>
          </Pressable>
        ))}
      </Card>

      <GroupLabel>Category</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {cats.map((c) => {
          const on = pickedId === c.id;
          const look = categoryLook(c.id);
          const t = tone(p, look.tone);
          return (
            <Pressable
              key={c.id}
              onPress={() => {
                setCategoryId(c.id);
                setError('');
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card }}
            >
              <Icon name={look.icon} size={15} color={t.fg} />
              <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{c.name}</Text>
            </Pressable>
          );
        })}
        <NewCategory
          kind={kind}
          testID="addlog.new"
          onCreated={(c) => setCategoryId(c.id)}
          render={(open, press) => (
            <Pressable
              testID="addlog.new.tile"
              onPress={press}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: open ? p.accent : p.card, backgroundColor: p.card }}
            >
              <PlusIcon color={p.accent} />
              <Text style={{ fontSize: 14, fontWeight: '500', color: p.link }}>New</Text>
            </Pressable>
          )}
        />
      </View>
      {pickedId === GIVE_TAKE_CATEGORY_ID && account ? <PersonPicker currency={account.currency} out={kind === 'expense'} value={person} onChange={setPerson} /> : null}
    </SheetScreen>
  );
}
