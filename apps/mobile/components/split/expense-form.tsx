import { Platform, Pressable, View } from 'react-native';
import { formatMoney, type CurrencyCode, type SplitType } from '@tijori/core';
import { Text, TextInput } from '../text';
import { Avatar } from './parts';
import { Card, Chip, GroupLabel, Icon, noOutline } from '../ui';
import { FormInput, FormRow } from '../form';
import { MULTI, evaluate, evenPercents, minorOf, switchType, type Draft, type DraftItem, type DraftPerson, type Evaluation } from '../../lib/split/draft';
import { useTheme } from '../../lib/theme';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];

const TYPES: { key: SplitType; label: string; hint: string }[] = [
  { key: 'equal', label: 'Equally', hint: 'Tap a person to leave them out.' },
  { key: 'exact', label: 'Exact', hint: 'Type what each person owes.' },
  { key: 'percent', label: 'Percent', hint: 'A percent for each person. It must reach 100.' },
  { key: 'shares', label: 'Shares', hint: '2 shares pay twice as much as 1 share.' },
  { key: 'adjust', label: 'Adjust', hint: 'Split equally, then add or take away an amount.' },
  { key: 'items', label: 'By item', hint: 'Add each item and who had it. Tax and tip follow what each person had.' },
];

const fixed = (minor: number) => (minor / 100).toFixed(2);

/** The whole add-bill form below the target row: amount, title, who paid, how to split with a live result. Pure view over a Draft. */
export function ExpenseEditor({
  draft,
  onChange,
  people,
  onScan,
  scanNote,
  scanning,
  showAmount = true,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  people: readonly DraftPerson[];
  onScan?: ((from: 'camera' | 'gallery') => void) | undefined;
  scanNote?: string | undefined;
  scanning?: boolean | undefined;
  showAmount?: boolean;
}) {
  const { p } = useTheme();
  const ev = evaluate(draft, people);
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const money = (minor: number) => formatMoney({ minor, currency: draft.currency });
  const isItems = draft.type === 'items';
  const typeInfo = TYPES.find((t) => t.key === draft.type)!;

  return (
    <View style={{ gap: 12 }}>
      {showAmount ? (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 6 }}>
          {isItems ? (
            <>
              <Text testID="expense.amount.total" style={{ fontSize: 44, fontWeight: '700', letterSpacing: -0.8, color: p.text }}>
                {money(ev.totalMinor)}
              </Text>
              <Text style={{ fontSize: 13, color: p.sub }}>Total from your items</Text>
            </>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center' }}>
              <TextInput
                testID="expense.amount"
                value={draft.amountText}
                onChangeText={(t) => set({ amountText: t })}
                placeholder="0.00"
                placeholderTextColor={p.chev}
                keyboardType="decimal-pad"
                style={{ ...noOutline, minWidth: 120, fontSize: 44, fontWeight: '700', letterSpacing: -0.8, color: p.text, textAlign: 'center', paddingVertical: 2 }}
              />
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {CURRENCIES.map((c) => (
              <Chip key={c} testID={`expense.currency.${c}`} label={c} on={draft.currency === c} onPress={() => set({ currency: c })} />
            ))}
          </View>
        </View>
      ) : null}

      <Card>
        <FormRow label="For" last>
          <FormInput testID="expense.title" value={draft.title} onChange={(t) => set({ title: t })} placeholder="Dinner, taxi, rent" />
        </FormRow>
      </Card>

      <GroupLabel>Who paid</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {people.map((x) => (
          <Chip key={x.key} testID={`expense.paid.${x.name}`} label={x.isMe ? 'You' : x.name} on={draft.payer === x.key} onPress={() => set({ payer: x.key })} />
        ))}
        {people.length > 2 ? <Chip testID="expense.paid.multi" label="Several people" on={draft.payer === MULTI} onPress={() => set({ payer: MULTI })} /> : null}
      </View>
      {draft.payer === MULTI ? (
        <Card testID="expense.payers">
          {people.map((x, i) => (
            <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 50, borderBottomWidth: i === people.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
              <Avatar name={x.name} size={30} />
              <Text style={{ flex: 1, fontSize: 16, color: p.text }}>{x.name}</Text>
              <TextInput
                testID={`expense.payer.${x.name}`}
                value={draft.payers[x.key] ?? ''}
                onChangeText={(t) => set({ payers: { ...draft.payers, [x.key]: t } })}
                placeholder="0.00"
                placeholderTextColor={p.chev}
                keyboardType="decimal-pad"
                style={{ ...noOutline, width: 100, fontSize: 16, color: p.text, textAlign: 'right', paddingVertical: 10 }}
              />
            </View>
          ))}
          <Left testID="expense.paid.left" label="paid so far" minor={ev.paidLeftMinor} money={money} />
        </Card>
      ) : null}

      <GroupLabel>Split</GroupLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {TYPES.map((t) => (
          <Chip key={t.key} testID={`expense.type.${t.key}`} label={t.label} on={draft.type === t.key} onPress={() => onChange(switchType(draft, people, t.key))} />
        ))}
      </View>
      <Text style={{ fontSize: 13, color: p.sub, marginHorizontal: 4, marginTop: -4 }}>{typeInfo.hint}</Text>

      {isItems ? <ItemsEditor draft={draft} onChange={onChange} people={people} ev={ev} onScan={onScan} scanNote={scanNote} scanning={scanning} /> : <PeopleRows draft={draft} onChange={onChange} people={people} ev={ev} />}
    </View>
  );
}

function Left({ minor, money, label, testID }: { minor: number | null; money: (m: number) => string; label?: string; testID?: string }) {
  const { p } = useTheme();
  if (minor === null) return null;
  const ok = minor === 0;
  return (
    <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, backgroundColor: p.fill }}>
      {ok ? <Icon name="check" size={16} color={p.pos} width={2.6} /> : null}
      <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: ok ? p.pos : minor < 0 ? p.neg : p.text }}>
        {ok ? (label === 'paid so far' ? 'All paid' : 'All assigned') : minor > 0 ? `${money(minor)} left to assign` : `${money(-minor)} too much`}
      </Text>
    </View>
  );
}

/** One row per person for equal, exact, percent, shares and adjust. */
function PeopleRows({ draft, onChange, people, ev }: { draft: Draft; onChange: (d: Draft) => void; people: readonly DraftPerson[]; ev: Evaluation }) {
  const { p } = useTheme();
  const money = (minor: number) => formatMoney({ minor, currency: draft.currency });
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const toggle = (key: string) => set({ included: draft.included.includes(key) ? draft.included.filter((k) => k !== key) : [...draft.included, key] });
  const t = draft.type;
  const inputStyle = { ...noOutline, width: 86, fontSize: 16, color: p.text, textAlign: 'right' as const, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: p.line };

  return (
    <Card testID="expense.people">
      {people.map((x, i) => {
        const on = draft.included.includes(x.key);
        const share = ev.perPerson[x.key];
        const result = on && share !== undefined ? money(share) : '';
        let control: React.ReactNode = null;
        if (t === 'exact')
          control = on ? (
            <TextInput
              testID={`expense.exact.${x.name}`}
              value={draft.exact[x.key] ?? ''}
              onChangeText={(v) => set({ exact: { ...draft.exact, [x.key]: v } })}
              placeholder="0.00"
              placeholderTextColor={p.chev}
              keyboardType="decimal-pad"
              style={inputStyle}
            />
          ) : null;
        if (t === 'percent')
          control = on ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
              <TextInput
                testID={`expense.percent.${x.name}`}
                value={draft.percent[x.key] ?? ''}
                onChangeText={(v) => set({ percent: { ...draft.percent, [x.key]: v } })}
                placeholder="0"
                placeholderTextColor={p.chev}
                keyboardType="decimal-pad"
                style={{ ...inputStyle, width: 60 }}
              />
              <Text style={{ fontSize: 16, color: p.sub }}>%</Text>
            </View>
          ) : null;
        if (t === 'shares') control = on ? <Stepper testID={`expense.shares.${x.name}`} value={draft.shares[x.key] ?? '1'} onChange={(v) => set({ shares: { ...draft.shares, [x.key]: v } })} /> : null;
        if (t === 'adjust') control = on ? <SignedInput testID={`expense.adjust.${x.name}`} value={draft.adjust[x.key] ?? ''} onChange={(v) => set({ adjust: { ...draft.adjust, [x.key]: v } })} /> : null;
        return (
          <View key={x.key} style={{ borderBottomWidth: i === people.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 56, opacity: on ? 1 : 0.5 }}>
              <Pressable
                testID={`expense.include.${x.name}`}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                accessibilityLabel={`${x.name} is in`}
                onPress={() => toggle(x.key)}
                hitSlop={8}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}
              >
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: on ? p.accent : p.chev, backgroundColor: on ? p.accent : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <Icon name="check" size={14} color={p.onAccent} width={3} /> : null}
                </View>
                <Avatar name={x.name} size={32} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '500', color: p.text }}>
                    {x.name}
                  </Text>
                  {t !== 'exact' && t !== 'equal' && result ? (
                    <Text testID={`expense.result.${x.name}`} style={{ fontSize: 13, color: p.sub }}>
                      {result}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
              {control}
              {t === 'equal' ? (
                <Text testID={`expense.result.${x.name}`} style={{ fontSize: 16, fontWeight: '700', color: on ? p.text : p.sub, fontVariant: ['tabular-nums'] }}>
                  {on && share !== undefined ? money(share) : '–'}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
      {t === 'exact' ? <Left testID="expense.left" minor={ev.leftMinor} money={money} /> : null}
      {t === 'percent' ? (
        <View testID="expense.left" style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 44, backgroundColor: p.fill }}>
          <Text style={{ flex: 1, fontSize: 14, fontWeight: '600', color: ev.leftPercent === 0 ? p.pos : (ev.leftPercent ?? 0) < 0 ? p.neg : p.text }}>
            {ev.leftPercent === 0 ? 'Adds up to 100%' : (ev.leftPercent ?? 0) > 0 ? `${ev.leftPercent}% left to assign` : `${-(ev.leftPercent ?? 0)}% too much`}
          </Text>
          <Pressable testID="expense.percent.even" accessibilityRole="button" onPress={() => set({ percent: evenPercents(draft.included) })} hitSlop={8}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: p.link }}>Split evenly</Text>
          </Pressable>
        </View>
      ) : null}
    </Card>
  );
}

function Stepper({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID: string }) {
  const { p } = useTheme();
  const n = Number(value) || 0;
  const btn = (label: string, delta: number, id: string) => (
    <Pressable
      testID={`${testID}.${id}`}
      accessibilityRole="button"
      accessibilityLabel={id === 'minus' ? 'Fewer shares' : 'More shares'}
      onPress={() => onChange(String(Math.max(0, n + delta)))}
      hitSlop={6}
      style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ fontSize: 18, fontWeight: '700', color: p.text, marginTop: -2 }}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      {btn('−', -1, 'minus')}
      <Text testID={testID} style={{ minWidth: 22, textAlign: 'center', fontSize: 16, fontWeight: '700', color: p.text }}>
        {value || '0'}
      </Text>
      {btn('+', 1, 'plus')}
    </View>
  );
}

function SignedInput({ value, onChange, testID }: { value: string; onChange: (v: string) => void; testID: string }) {
  const { p } = useTheme();
  const neg = value.trim().startsWith('-');
  const mag = value.replace(/^[+-]\s*/, '');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Pressable
        testID={`${testID}.sign`}
        accessibilityRole="button"
        accessibilityLabel={neg ? 'Takes away' : 'Adds'}
        onPress={() => onChange(`${neg ? '+' : '-'}${mag}`)}
        hitSlop={6}
        style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ fontSize: 18, fontWeight: '700', color: neg ? p.neg : p.pos, marginTop: -2 }}>{neg ? '−' : '+'}</Text>
      </Pressable>
      <TextInput
        testID={testID}
        value={mag}
        onChangeText={(v) => onChange(`${neg ? '-' : '+'}${v.replace(/^[+-]/, '')}`)}
        placeholder="0.00"
        placeholderTextColor={p.chev}
        keyboardType="decimal-pad"
        style={{ ...noOutline, width: 72, fontSize: 16, color: p.text, textAlign: 'right', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: p.line }}
      />
    </View>
  );
}

let nextItem = 1;
const newItem = (): DraftItem => ({ id: `n${Date.now().toString(36)}${nextItem++}`, name: '', priceText: '', who: 'everyone' });

function ItemsEditor({
  draft,
  onChange,
  people,
  ev,
  onScan,
  scanNote,
  scanning,
}: {
  draft: Draft;
  onChange: (d: Draft) => void;
  people: readonly DraftPerson[];
  ev: Evaluation;
  onScan?: ((from: 'camera' | 'gallery') => void) | undefined;
  scanNote?: string | undefined;
  scanning?: boolean | undefined;
}) {
  const { p } = useTheme();
  const money = (minor: number) => formatMoney({ minor, currency: draft.currency });
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  const setItem = (id: string, patch: Partial<DraftItem>) => set({ items: draft.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) });
  const subtotal = draft.items.reduce((a, i) => a + (minorOf(i.priceText, draft.currency) ?? 0), 0);
  const tipLabel = 'Tip or service';
  const inc = people.filter((x) => draft.included.includes(x.key));

  const toggleWho = (item: DraftItem, key: string) => {
    const now = item.who === 'everyone' ? inc.map((x) => x.key) : item.who;
    const next = now.includes(key) ? now.filter((k) => k !== key) : [...now, key];
    setItem(item.id, { who: next.length === inc.length && inc.every((x) => next.includes(x.key)) ? 'everyone' : next });
  };

  return (
    <View style={{ gap: 12 }}>
      {onScan && Platform.OS !== 'web' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Pressable
            testID="expense.scan"
            accessibilityRole="button"
            onPress={() => onScan('camera')}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, backgroundColor: p.card }}
          >
            <Icon name="camera" size={18} color={p.link} />
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>Scan bill</Text>
          </Pressable>
          <Pressable
            testID="expense.scan.gallery"
            accessibilityRole="button"
            onPress={() => onScan('gallery')}
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, backgroundColor: p.card }}
          >
            <Icon name="doc" size={18} color={p.link} />
            <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>From photos</Text>
          </Pressable>
        </View>
      ) : null}
      {scanning || scanNote ? (
        <Text testID="expense.scan.note" style={{ fontSize: 13, color: p.sub, marginHorizontal: 4 }}>
          {scanning ? 'Reading the bill…' : scanNote}
        </Text>
      ) : null}

      {draft.items.map((item, n) => (
        <Card key={item.id} testID={`expense.item.${n}`} style={{ padding: 12, gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TextInput
              testID={`expense.item.${n}.name`}
              value={item.name}
              onChangeText={(v) => setItem(item.id, { name: v })}
              placeholder="Item"
              placeholderTextColor={p.chev}
              style={{ ...noOutline, flex: 1, fontSize: 16, fontWeight: '500', color: p.text, paddingVertical: 6 }}
            />
            <TextInput
              testID={`expense.item.${n}.price`}
              value={item.priceText}
              onChangeText={(v) => setItem(item.id, { priceText: v })}
              placeholder="0.00"
              placeholderTextColor={p.chev}
              keyboardType="decimal-pad"
              style={{ ...noOutline, width: 86, fontSize: 16, color: p.text, textAlign: 'right', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: p.line }}
            />
            <Pressable testID={`expense.item.${n}.remove`} accessibilityRole="button" accessibilityLabel="Remove item" hitSlop={8} onPress={() => set({ items: draft.items.filter((i) => i.id !== item.id) })}>
              <Icon name="close" size={16} color={p.sub} />
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip testID={`expense.item.${n}.who.everyone`} label="Everyone" on={item.who === 'everyone'} onPress={() => setItem(item.id, { who: 'everyone' })} />
            {inc.map((x) => (
              <Chip key={x.key} testID={`expense.item.${n}.who.${x.name}`} label={x.isMe ? 'You' : x.name} on={item.who !== 'everyone' && item.who.includes(x.key)} onPress={() => toggleWho(item, x.key)} />
            ))}
          </View>
        </Card>
      ))}
      <Pressable
        testID="expense.items.add"
        accessibilityRole="button"
        onPress={() => set({ items: [...draft.items, newItem()] })}
        style={{ height: 44, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: p.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 }}
      >
        <Icon name="plus" size={16} color={p.accent} width={2.4} />
        <Text style={{ fontSize: 15, fontWeight: '600', color: p.accent }}>Add an item</Text>
      </Pressable>

      <Card>
        <FormRow label="Tax">
          <FormInput testID="expense.tax" value={draft.tax} onChange={(v) => set({ tax: v })} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label={tipLabel}>
          <FormInput testID="expense.tip" value={draft.tip} onChange={(v) => set({ tip: v })} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
        <FormRow label="Discount" last>
          <FormInput testID="expense.discount" value={draft.discount} onChange={(v) => set({ discount: v })} placeholder="0.00" keyboard="decimal-pad" />
        </FormRow>
      </Card>
      <Text style={{ fontSize: 12, color: p.sub, marginHorizontal: 4, marginTop: -6 }}>Tax, tip and discount are shared by what each person had.</Text>

      <GroupLabel>Each person</GroupLabel>
      <Card testID="expense.items.result">
        {inc.map((x, i) => (
          <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 48, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
            <Avatar name={x.name} size={28} />
            <Text style={{ flex: 1, fontSize: 16, color: p.text }}>{x.isMe ? 'You' : x.name}</Text>
            <Text testID={`expense.result.${x.name}`} style={{ fontSize: 16, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
              {money(ev.perPerson[x.key] ?? 0)}
            </Text>
          </View>
        ))}
        <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 2, backgroundColor: p.fill }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 13, color: p.sub }}>Items</Text>
            <Text style={{ fontSize: 13, color: p.sub }}>{money(subtotal)}</Text>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: p.text }}>Total</Text>
            <Text testID="expense.items.total" style={{ fontSize: 14, fontWeight: '700', color: p.text }}>
              {money(ev.totalMinor)}
            </Text>
          </View>
        </View>
      </Card>
    </View>
  );
}

export { fixed as fixedMinor };
