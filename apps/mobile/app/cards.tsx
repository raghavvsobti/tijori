import { useMemo, useState } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { balanceOf, formatMoney, money, type Account, type CurrencyCode, type Entry } from '@tijori/core';
import { FormInput, FormRow, num } from '../components/form';
import { CardFace } from '../components/card-face';
import { CARD_COLORS, CARD_PATTERNS, cardLook } from '../lib/card-look';
import { Bar, Card, Empty, GroupLabel, Icon, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { shortDate } from '../lib/bills';
import { CARD_SETTINGS_KEY, cardDueDate, cycleEntries, cycleSpend, cycleWindow, isCard, outstandingOf, utilisation, type CardSetting, type CardSettings } from '../lib/cards';
import { balanceAsOf } from '../lib/clock';
import { LOANS_KEY, blockedOn, loansOn, monthlyOn, type Loan } from '../lib/loans';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { entryMeta } from '../lib/present';
import { categoryLook, tone, useTheme } from '../lib/theme';

/** Credit cards: what's owed, how much of the limit is used, this cycle's spend and the due date. */
export default function Cards() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts, store, version } = useAppState();
  const [all, setAll] = usePersisted<CardSettings>(settings, CARD_SETTINGS_KEY, {});
  const [loans] = usePersisted<Loan[]>(settings, LOANS_KEY, []);
  const cards = accounts.filter(isCard);
  const entries = useMemo(() => (void version, store.entries()), [store, version]);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));
  const { width } = useWindowDimensions();
  const tileW = Math.min(width - 40, 420);
  const [sel, setSel] = useState(0);
  const shown = cards[Math.min(sel, cards.length)];

  return (
    <SheetScreen testID="cards.screen" title="Credit cards" left={<NavLink testID="cards.back" label="Wealth" onPress={close} />}>
      {cards.length === 0 ? (
        <Card>
          <Empty testID="cards.empty" title="No credit cards" body="Add a card to see its bill, limit and due date here." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="cards.add" label="Add a credit card" onPress={() => router.push({ pathname: '/bank', params: { kind: 'card' } })} />
          </View>
        </Card>
      ) : (
        <>
          <ScrollView
            testID="cards.slider"
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={tileW + 10}
            decelerationRate="fast"
            contentContainerStyle={{ gap: 10 }}
            style={{ marginHorizontal: -4 }}
            onMomentumScrollEnd={(e) => setSel(Math.max(0, Math.min(cards.length, Math.round(e.nativeEvent.contentOffset.x / (tileW + 10)))))}
          >
            {cards.map((a, i) => {
              const raw = balanceOf(a.id, a.currency, entries, balanceAsOf()).minor;
              const owed = outstandingOf(raw);
              const credit = raw > 0 ? raw : 0;
              const use = utilisation(owed + blockedOn(loans, a.id, todayIso()), (all[a.id] ?? {}).limitMinor);
              const f = (m: number) => formatMoney(money(m, a.currency));
              const look = cardLook(all[a.id], i);
              const ink = look.color.ink;
              const soft = ink === '#FFFFFF' ? 'rgba(255,255,255,0.82)' : `${ink}CC`;
              return (
                <Pressable key={a.id} testID={`cards.tile.${a.id}`} onPress={() => setSel(i)}>
                  <CardFace color={look.color} pattern={look.pattern} width={tileW} height={170} dim={i !== sel}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 15, fontWeight: '700', color: ink }}>{a.institution}</Text>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: soft }}>{a.currency}</Text>
                    </View>
                    <View style={{ paddingRight: 80 }}>
                      <Text style={{ fontSize: 12, color: soft }}>{credit ? 'Credit (nothing owed)' : 'Owed'}</Text>
                      <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 26, fontWeight: '700', color: ink, fontVariant: ['tabular-nums'] }}>
                        {f(owed)}
                      </Text>
                    </View>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 15, fontWeight: '600', letterSpacing: 2, color: ink }}>{`•••• ${a.last4 ?? '····'}`}</Text>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: soft }}>{use ? `Available ${f(use.availableMinor)}` : 'No limit set'}</Text>
                    </View>
                  </CardFace>
                </Pressable>
              );
            })}
            <Pressable
              testID="cards.add-tile"
              onPress={() => router.push({ pathname: '/bank', params: { kind: 'card' } })}
              style={{ width: tileW, height: 170, borderRadius: 18, backgroundColor: p.card, alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Icon name="plus" size={28} color={p.link} />
              <Text style={{ fontSize: 16, fontWeight: '600', color: p.link }}>Add a card</Text>
            </Pressable>
          </ScrollView>
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6 }}>
            {[...cards.map((a) => a.id), 'add'].map((k, j) => (
              <View key={k} style={{ width: j === sel ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: j === sel ? p.text : p.chev }} />
            ))}
          </View>
          {shown ? (
            <CardBlock
              key={shown.id}
              index={Math.min(sel, cards.length - 1)}
              account={shown}
              setting={all[shown.id] ?? {}}
              onSave={(st) => setAll({ ...all, [shown.id]: st })}
              owedMinor={outstandingOf(balanceOf(shown.id, shown.currency, entries, balanceAsOf()).minor)}
              loans={loans}
              entries={entries}
            />
          ) : (
            <Text style={{ textAlign: 'center', fontSize: 15, color: p.sub }}>Tap Add a card to track another one.</Text>
          )}
        </>
      )}
    </SheetScreen>
  );
}

function CardBlock({
  account: a,
  index,
  setting: s,
  onSave,
  owedMinor,
  loans,
  entries,
}: {
  account: Account;
  index: number;
  setting: CardSetting;
  onSave: (s: CardSetting) => void;
  owedMinor: number;
  loans: readonly Loan[];
  entries: readonly Entry[];
}) {
  const router = useRouter();
  const { p } = useTheme();
  const { categories } = useAppState();
  const [editing, setEditing] = useState(false);
  const today = todayIso();
  const c: CurrencyCode = a.currency;
  const fmt = (minor: number) => formatMoney(money(minor, c));
  const w = cycleWindow(s.statementDay, today);
  const look = cardLook(s, index);
  const spend = cycleSpend(entries, a.id, w);
  const list = cycleEntries(entries, a.id, w);
  const blocked = blockedOn(loans, a.id, today);
  const monthly = monthlyOn(loans, a.id, today);
  const mine = loansOn(loans, a.id);
  const use = utilisation(owedMinor + blocked, s.limitMinor);
  const due = cardDueDate(s, today);
  const usedTone = use && use.pct >= 80 ? tone(p, 'red').fg : use && use.pct >= 30 ? tone(p, 'orange').fg : tone(p, 'green').fg;

  return (
    <View style={{ gap: 6 }}>
      <Card style={{ padding: 16, gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Outstanding</Text>
          <Text testID={`cards.owed.${a.id}`} style={{ fontSize: 28, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>
            {fmt(owedMinor)}
          </Text>
          <View style={{ flexDirection: 'row', gap: 18, marginTop: 2 }}>
            <Text testID={`cards.update.${a.id}`} style={{ fontSize: 15, color: p.link }} onPress={() => router.push({ pathname: '/bank', params: { id: a.id } })}>
              Update amount owed
            </Text>
            <Text testID={`cards.entries.${a.id}`} style={{ fontSize: 15, color: p.link }} onPress={() => router.push({ pathname: '/account', params: { id: a.id } })}>
              See entries
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <PrimaryButton testID={`cards.spend.${a.id}`} label="Add spend" onPress={() => router.push({ pathname: '/add-log', params: { account: a.id } })} />
          </View>
          <View style={{ flex: 1 }}>
            <PrimaryButton testID={`cards.pay.${a.id}`} tone="plain" label="Pay bill" onPress={() => router.push({ pathname: '/card-pay', params: { id: a.id } })} />
          </View>
        </View>
        <Text testID={`cards.emi.${a.id}`} style={{ fontSize: 15, color: p.link }} onPress={() => router.push({ pathname: '/loan', params: { card: a.id } })}>
          Add a card loan
        </Text>
        {use ? (
          <View style={{ gap: 6 }}>
            <Bar pct={use.pct} color={usedTone} />
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text testID={`cards.used.${a.id}`} style={{ fontSize: 13, color: p.sub }}>{`Used ${use.pct}% of ${fmt(s.limitMinor!)}`}</Text>
              <Text style={{ fontSize: 13, color: p.sub }}>{`Available ${fmt(use.availableMinor)}`}</Text>
            </View>
          </View>
        ) : (
          <Text style={{ fontSize: 13, color: p.sub }}>Add the card limit to see how much is used.</Text>
        )}
      </Card>

      <Card>
        {mine.map((l) => (
          <Row key={l.id} testID={`cards.loan.${l.id}`} title={l.name} meta={`EMI ${fmt(l.emiMinor)} a month`} value={fmt(blockedOn([l], a.id, today))} chevron onPress={() => router.push({ pathname: '/loan', params: { id: l.id } })} />
        ))}
        {mine.length ? <Row testID={`cards.loans.${a.id}`} title="Loans on this card" meta={monthly ? `${fmt(monthly)} a month goes out as EMI` : 'All paid off'} value={`Blocks ${fmt(blocked)}`} /> : null}
        <Row title="This cycle spend" meta={`${shortDate(w.start)} to ${shortDate(w.end)}`} value={fmt(spend)} />
        <Row title="Due date" value={due ? shortDate(due) : 'Not set'} valueColor={due ? p.text : p.sub} />
        <Row title="Minimum due" value={s.minDueMinor ? fmt(s.minDueMinor) : 'Not known'} valueColor={s.minDueMinor ? p.text : p.sub} last={!editing} />
        {editing ? (
          <CardForm
            setting={s}
            currency={c}
            onCancel={() => setEditing(false)}
            onSave={(next) => {
              onSave(next);
              setEditing(false);
            }}
            testID={`cards.form.${a.id}`}
          />
        ) : (
          <View style={{ padding: 10, paddingTop: 0 }}>
            <PrimaryButton testID={`cards.edit.${a.id}`} tone="plain" label="Edit limit and dates" onPress={() => setEditing(true)} />
          </View>
        )}
      </Card>

      <GroupLabel>Card design</GroupLabel>
      <Card testID={`cards.design.${a.id}`} style={{ padding: 14, gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {CARD_COLORS.map((c) => {
            const on = look.color.id === c.id;
            return (
              <Pressable
                key={c.id}
                testID={`cards.color.${c.id}`}
                accessibilityRole="button"
                accessibilityLabel={c.name}
                accessibilityState={{ selected: on }}
                onPress={() => onSave({ ...s, color: c.id })}
                style={{ width: 40, height: 40, borderRadius: 20, padding: 3, borderWidth: 2, borderColor: on ? p.text : 'transparent' }}
              >
                <View style={{ flex: 1, borderRadius: 16, backgroundColor: c.from, overflow: 'hidden' }}>
                  <View style={{ position: 'absolute', right: 0, bottom: 0, width: '55%', height: '55%', borderTopLeftRadius: 16, backgroundColor: c.to }} />
                </View>
              </Pressable>
            );
          })}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {CARD_PATTERNS.map((x) => {
            const on = look.pattern === x.id;
            return (
              <Pressable
                key={x.id}
                testID={`cards.pattern.${x.id}`}
                onPress={() => onSave({ ...s, pattern: x.id })}
                style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? p.text : p.fill }}
              >
                <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.bg : p.text }}>{x.name}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontSize: 13, color: p.sub }}>{look.color.name}. Each card keeps its own colour and pattern.</Text>
      </Card>

      <GroupLabel>This cycle</GroupLabel>
      <Card testID={`cards.cycle.${a.id}`}>
        {list.length === 0 ? (
          <Empty title="Nothing this cycle" />
        ) : (
          list.map((e, i) => {
            const look = categoryLook(e.categoryId, e.kind);
            return (
              <Row
                key={e.id}
                icon={look.icon}
                iconTone={look.tone}
                title={e.merchant ?? entryMeta(e, categories).split(' · ')[0]!}
                meta={`${shortDate(e.occurredAt.slice(0, 10))} · ${entryMeta(e, categories)}`}
                value={formatMoney(e.money, { signed: true })}
                valueColor={e.money.minor > 0 ? p.pos : p.text}
                last={i === list.length - 1}
              />
            );
          })
        )}
      </Card>
    </View>
  );
}

function CardForm({ setting: s, currency, onSave, onCancel, testID }: { setting: CardSetting; currency: CurrencyCode; onSave: (s: CardSetting) => void; onCancel: () => void; testID: string }) {
  const { p } = useTheme();
  const [limit, setLimit] = useState(s.limitMinor ? String(s.limitMinor / 100) : '');
  const [statement, setStatement] = useState(s.statementDay ? String(s.statementDay) : '');
  const [dueDay, setDueDay] = useState(s.dueDay ? String(s.dueDay) : '');
  const [minDue, setMinDue] = useState(s.minDueMinor ? String(s.minDueMinor / 100) : '');
  const [error, setError] = useState('');
  const dayOf = (t: string) => {
    const d = Math.round(num(t));
    return d >= 1 && d <= 31 ? d : undefined;
  };
  const save = () => {
    if ((statement.trim() && !dayOf(statement)) || (dueDay.trim() && !dayOf(dueDay))) return setError('Days are 1 to 31');
    const l = Math.round(num(limit) * 100);
    const m = Math.round(num(minDue) * 100);
    const sd = dayOf(statement);
    const dd = dayOf(dueDay);
    onSave({
      ...(s.color ? { color: s.color } : {}),
      ...(s.pattern ? { pattern: s.pattern } : {}),
      ...(l > 0 ? { limitMinor: l } : {}),
      ...(sd ? { statementDay: sd } : {}),
      ...(dd ? { dueDay: dd } : {}),
      ...(m > 0 ? { minDueMinor: m } : {}),
    });
  };
  return (
    <View testID={testID} style={{ borderTopWidth: 0.5, borderTopColor: p.sep }}>
      <FormRow label="Card limit">
        <FormInput testID="cards.form.limit" value={limit} onChange={setLimit} placeholder={`${currency} 0`} keyboard="decimal-pad" />
      </FormRow>
      <FormRow label="Statement day">
        <FormInput testID="cards.form.statement" value={statement} onChange={setStatement} placeholder="1 to 31" keyboard="number-pad" />
      </FormRow>
      <FormRow label="Due day">
        <FormInput testID="cards.form.due" value={dueDay} onChange={setDueDay} placeholder="1 to 31" keyboard="number-pad" />
      </FormRow>
      <FormRow label="Minimum due">
        <FormInput testID="cards.form.min" value={minDue} onChange={setMinDue} placeholder="Optional" keyboard="decimal-pad" />
      </FormRow>
      {error ? <Text style={{ marginHorizontal: 16, marginTop: 8, fontSize: 13, color: p.neg }}>{error}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="cards.form.cancel" tone="plain" label="Cancel" onPress={onCancel} />
        </View>
        <View style={{ flex: 1 }}>
          <PrimaryButton testID="cards.form.save" label="Save" onPress={save} />
        </View>
      </View>
    </View>
  );
}
