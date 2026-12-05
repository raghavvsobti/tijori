import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Card, GroupLabel, Icon, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { tryParseAmount } from '../lib/amount';
import { newId } from '../lib/ids';
import { accountLabel } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';

type Kind = 'expense' | 'income';

const two = (n: number) => String(n).padStart(2, '0');
const nowLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}T${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** A manual entry for spend that never arrives by SMS: cash, a friend's transfer. */
export default function AddLog() {
  const router = useRouter();
  const { p } = useTheme();
  const params = useLocalSearchParams<{ account?: string }>();
  const { accounts, categories, addEntry } = useAppState();
  const [kind, setKind] = useState<Kind>('expense');
  const [accountId, setAccountId] = useState(params.account ?? accounts[0]?.id ?? '');
  const [amountText, setAmountText] = useState('');
  const [merchant, setMerchant] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>(undefined);
  const [error, setError] = useState('');
  const account = accounts.find((a) => a.id === accountId) ?? accounts[0];
  const cats = categories.filter((c) => c.kind === kind);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const save = () => {
    if (!account) return;
    const parsed = tryParseAmount(amountText, account.currency);
    if (!parsed || parsed.minor === 0) {
      setError('Enter an amount like 95 or 1,250.50');
      return;
    }
    const minor = Math.abs(parsed.minor);
    addEntry({
      id: newId('ent'),
      accountId: account.id,
      kind,
      money: { ...parsed, minor: kind === 'expense' ? -minor : minor },
      occurredAt: nowLocal(),
      source: 'manual',
      ...((categoryId ?? cats[0]?.id) ? { categoryId: (categoryId ?? cats[0]?.id)! } : {}),
      ...(merchant.trim() ? { merchant: merchant.trim() } : {}),
    });
    close();
  };

  return (
    <SheetScreen
      testID="add-log.screen"
      title="New log"
      left={<NavLink label="Cancel" onPress={close} />}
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

      <GroupLabel>Account</GroupLabel>
      <Card>
        {accounts.map((a, i) => (
          <Pressable
            key={a.id}
            onPress={() => setAccountId(a.id)}
            style={{ minHeight: 44, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderBottomWidth: i === accounts.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}
          >
            <Text style={{ fontSize: 17, color: p.text }}>{accountLabel(a)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text style={{ fontSize: 15, color: p.sub }}>{a.currency}</Text>
              {a.id === account?.id ? <Icon name="check" size={18} color={p.accent} width={2.6} /> : <View style={{ width: 18 }} />}
            </View>
          </Pressable>
        ))}
      </Card>

      <GroupLabel>Category</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {cats.map((c) => {
          const on = (categoryId ?? cats[0]?.id) === c.id;
          const look = categoryLook(c.id);
          const t = tone(p, look.tone);
          return (
            <Pressable
              key={c.id}
              onPress={() => setCategoryId(c.id)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 18, borderWidth: 2, borderColor: on ? '#0A66D6' : p.card, backgroundColor: p.card }}
            >
              <Icon name={look.icon} size={15} color={t.fg} />
              <Text style={{ fontSize: 14, fontWeight: '500', color: p.text }}>{c.name}</Text>
            </Pressable>
          );
        })}
      </View>
    </SheetScreen>
  );
}
