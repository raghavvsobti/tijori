import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Bar, Card, GroupLabel, Icon, NavLink, PrimaryButton, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { BUDGETS_KEY, usePersisted, type Budget } from '../lib/persisted';
import { spentIn } from '../lib/plans';
import { categoryLook, tone, useTheme, type IconName, type Tone } from '../lib/theme';
import { LookPicker } from '../components/look-picker';

/** New budget (no params) or one budget (?category=&currency=): set the monthly amount, add an
 *  expense against it, or remove it. A budget never changes a balance by itself: only expenses do,
 *  and each expense comes off both the budget and the account it was paid from. */
export default function BudgetSheet() {
  const router = useRouter();
  const { p, setLook } = useTheme();
  const params = useLocalSearchParams<{ category?: string; currency?: string; fresh?: string }>();
  const { accounts, categories, store, settings, addCategory, renameCategory, version } = useAppState();
  void version;
  const [budgets, setBudgets] = usePersisted<Budget[]>(settings, BUDGETS_KEY, []);
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const existing = budgets.find((b) => b.categoryId === params.category && b.currency === params.currency);
  const [currency, setCurrency] = useState<CurrencyCode>((params.currency as CurrencyCode) ?? currencies[0] ?? 'AED');
  // From a No limit yet row: a new budget with its category already picked.
  const [categoryId, setCategoryId] = useState<string | undefined>(existing?.categoryId ?? (params.fresh ? params.category : undefined));
  const [newName, setNewName] = useState('');
  const [making, setMaking] = useState(false);
  const [amount, setAmount] = useState(existing ? String(existing.limitMinor / 100) : '');
  const [error, setError] = useState('');
  const [look, setLookDraft] = useState<{ icon: IconName; tone: Tone } | null>(existing ? categoryLook(existing.categoryId) : null);
  const [rename, setRename] = useState(categories.find((c) => c.id === existing?.categoryId)?.name ?? '');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/budgets'));
  const taken = new Set(budgets.filter((b) => b.currency === currency && b !== existing).map((b) => b.categoryId));
  const choices = categories.filter((c) => c.kind === 'expense' && !taken.has(c.id));

  const save = () => {
    const m = tryParseAmount(amount, currency);
    if (!m || m.minor <= 0) return setError('Enter a monthly amount, like 300');
    let id = categoryId;
    if (making) {
      if (!newName.trim()) return setError('Name the new budget, like Vacation');
      id = addCategory(newName).id;
    }
    if (!id) return setError('Pick what this budget is for');
    if (existing && rename.trim() && rename.trim() !== categories.find((c) => c.id === id)?.name) renameCategory(id, rename);
    if (look) setLook(id, look);
    const rest = budgets.filter((b) => b !== existing && !(b.categoryId === id && b.currency === currency));
    setBudgets([...rest, { categoryId: id, currency, limitMinor: m.minor }]);
    close();
  };

  if (existing) {
    const cat = categories.find((c) => c.id === existing.categoryId);
    const spent = spentIn(store.entries(), existing.categoryId, existing.currency);
    const left = existing.limitMinor - spent;
    const pct = Math.round((spent / existing.limitMinor) * 100);
    const shown = look ?? categoryLook(existing.categoryId);
    const fmt = (minor: number) => formatMoney(money(minor, existing.currency));
    return (
      <SheetScreen testID="budget.screen" title={rename || cat?.name || 'Budget'} left={<NavLink label="Close" onPress={close} />} right={<NavLink testID="budget.save" label="Save" bold onPress={save} />}>
        <View style={{ alignItems: 'center', paddingVertical: 14, gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase' }}>{left < 0 ? 'Over budget' : 'Left this month'}</Text>
          <Text testID="budget.left" style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.6, color: left < 0 ? p.neg : p.text }}>
            {fmt(Math.abs(left))}
          </Text>
          <Text style={{ fontSize: 15, color: p.sub }}>
            {fmt(spent)} spent of {fmt(existing.limitMinor)}
          </Text>
        </View>
        <Bar pct={pct} color={left < 0 ? p.neg : pct >= 80 ? tone(p, 'orange').fg : tone(p, shown.tone).fg} />
        <PrimaryButton testID="budget.add-expense" label={`Add ${cat?.name ?? ''} expense`} onPress={() => router.push({ pathname: '/add-log', params: { category: existing.categoryId } })} />
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>An expense comes off this budget and off the account you paid from. Setting the budget changes no balance.</Text>
        <GroupLabel>Monthly amount</GroupLabel>
        <Card>
          <View style={{ minHeight: 50, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
            <Text style={{ fontSize: 17, color: p.sub }}>{existing.currency}</Text>
            <TextInput testID="budget.amount" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" style={{ ...noOutline, flex: 1, textAlign: 'right', fontSize: 17, color: p.text, paddingVertical: 12 }} />
          </View>
        </Card>
        <GroupLabel>Name</GroupLabel>
        <Card>
          <TextInput testID="budget.name" value={rename} onChangeText={setRename} placeholder="Budget name" placeholderTextColor={p.chev} style={{ ...noOutline, fontSize: 17, color: p.text, paddingHorizontal: 16, paddingVertical: 12 }} />
        </Card>
        <LookPicker icon={look?.icon ?? 'other'} tint={look?.tone ?? 'purple'} onChange={setLookDraft} />
        {error ? <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>{error}</Text> : null}
        <Pressable
          testID="budget.remove"
          onPress={() => {
            setBudgets(budgets.filter((b) => b !== existing));
            close();
          }}
          style={{ marginTop: 8, height: 44, borderRadius: 14, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 17, color: p.neg }}>Remove budget</Text>
        </Pressable>
      </SheetScreen>
    );
  }

  return (
    <SheetScreen testID="budget.screen" title="New budget" left={<NavLink label="Cancel" onPress={close} />} right={<NavLink testID="budget.save" label="Save" bold onPress={save} />}>
      {currencies.length > 1 ? <Segmented<CurrencyCode> options={currencies.map((c) => ({ key: c, label: c }))} value={currency} onChange={setCurrency} /> : null}
      <View style={{ alignItems: 'center', paddingVertical: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TextInput
            testID="budget.amount"
            value={amount}
            onChangeText={(t) => {
              setAmount(t);
              setError('');
            }}
            placeholder="0"
            placeholderTextColor={p.chev}
            keyboardType="decimal-pad"
            autoFocus
            style={{ ...noOutline, minWidth: 120, fontSize: 48, fontWeight: '700', color: p.text, textAlign: 'center', padding: 0 }}
          />
        </View>
        <Text style={{ fontSize: 15, color: p.sub }}>{currency} every month</Text>
      </View>

      <GroupLabel>For</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {choices.map((c) => {
          const on = !making && categoryId === c.id;
          const look = categoryLook(c.id);
          const t = tone(p, look.tone);
          return (
            <Pressable
              key={c.id}
              testID={`budget.category.${c.name}`}
              onPress={() => {
                setMaking(false);
                setCategoryId(c.id);
                setLookDraft(null);
              }}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: on ? p.accent : p.card, backgroundColor: p.card }}
            >
              <Icon name={look.icon} size={15} color={t.fg} />
              <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{c.name}</Text>
            </Pressable>
          );
        })}
        <Pressable
          testID="budget.category.new"
          onPress={() => {
            setMaking(true);
            setLookDraft({ icon: 'other', tone: 'purple' });
          }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: making ? p.accent : p.card, backgroundColor: p.card }}
        >
          <Icon name="plus" size={15} color={p.link} />
          <Text style={{ fontSize: 14, fontWeight: '500', color: p.link }}>New</Text>
        </Pressable>
      </View>
      {making ? (
        <Card>
          <TextInput
            testID="budget.new-name"
            value={newName}
            onChangeText={setNewName}
            placeholder="Name, like Vacation or Gym"
            placeholderTextColor={p.chev}
            autoFocus
            style={{ ...noOutline, fontSize: 17, color: p.text, paddingHorizontal: 16, paddingVertical: 12 }}
          />
        </Card>
      ) : null}
      {making || categoryId ? (
        <LookPicker
          icon={(look ?? categoryLook(making ? undefined : categoryId)).icon === 'unknown' ? 'other' : (look ?? categoryLook(making ? undefined : categoryId)).icon}
          tint={(look ?? categoryLook(making ? undefined : categoryId)).tone}
          onChange={setLookDraft}
        />
      ) : null}
      {error ? (
        <Text testID="budget.error" style={{ marginHorizontal: 4, fontSize: 13, color: p.neg }}>
          {error}
        </Text>
      ) : (
        <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Your balance stays the same. Each expense in this category comes off this budget and off your account.</Text>
      )}
    </SheetScreen>
  );
}
