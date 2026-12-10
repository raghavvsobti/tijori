import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money, type CurrencyCode, type Entry } from '@tijori/core';
import { FormInput, FormRow, FormSwitch, num } from '../components/form';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { BILLS_KEY, REPEAT_LABEL, billAmount, billState, billTotals, markPaid, shortDate, unmarkPaid, type Bill, type BillState } from '../lib/bills';
import { nowLocal } from '../lib/clock';
import { newId } from '../lib/ids';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { accountLabel, categoryName, CURRENCY_NAME } from '../lib/present';
import { tone, useTheme, type Tone } from '../lib/theme';

const STATUS_TONE: Record<BillState['status'], Tone> = { overdue: 'red', soon: 'orange', upcoming: 'gray', paid: 'green' };

/** Bills and when they are due. Tap a due date to mark it paid, and optionally log the expense. */
export default function Bills() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings, accounts, categories, addEntry, deleteEntry } = useAppState();
  const [bills, setBills] = usePersisted<Bill[]>(settings, BILLS_KEY, []);
  const [paying, setPaying] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [asExpense, setAsExpense] = useState(true);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));
  const totals = billTotals(bills, today);
  const sorted = bills.map((b) => ({ b, s: billState(b, today) })).sort((x, y) => (x.s.status === 'paid' ? 1 : 0) - (y.s.status === 'paid' ? 1 : 0) || x.s.due.localeCompare(y.s.due));
  const byCur = new Map<CurrencyCode, typeof sorted>();
  for (const r of sorted) byCur.set(r.b.currency, [...(byCur.get(r.b.currency) ?? []), r]);

  const payFrom = (b: Bill) => accounts.find((a) => a.id === b.accountId) ?? accounts.find((a) => a.currency === b.currency && a.kind === 'bank') ?? accounts.find((a) => a.currency === b.currency);

  const tapDue = (b: Bill, s: BillState) => {
    if (s.status === 'paid' && s.paid) {
      if (s.paid.entryId) deleteEntry(s.paid.entryId);
      setBills(bills.map((x) => (x.id === b.id ? unmarkPaid(x, s.due) : x)));
      return;
    }
    if (paying === b.id) return setPaying(null);
    const a = billAmount(b);
    setAmount(a > 0 ? String(a / 100) : '');
    setAsExpense(Boolean(payFrom(b)));
    setPaying(b.id);
  };

  const confirm = (b: Bill, s: BillState) => {
    const minor = Math.round((num(amount) || 0) * 100);
    const from = payFrom(b);
    let entryId: string | undefined;
    if (asExpense && from && minor > 0) {
      const entry: Entry = {
        id: newId('ent'),
        accountId: from.id,
        kind: 'expense',
        money: money(-minor, b.currency),
        occurredAt: nowLocal(),
        merchant: b.name,
        source: 'manual',
        ...(b.categoryId ? { categoryId: b.categoryId } : {}),
      };
      addEntry(entry);
      entryId = entry.id;
    }
    setBills(bills.map((x) => (x.id === b.id ? markPaid(x, s.due, today, minor, entryId) : x)));
    setPaying(null);
  };

  return (
    <SheetScreen testID="bills.screen" title="Bills" left={<NavLink testID="bills.back" label="Wealth" onPress={close} />} right={<NavLink testID="bills.add" label="+ Add bill" onPress={() => router.push('/bill')} />}>
      {bills.length === 0 ? (
        <Card>
          <Empty testID="bills.empty" title="No bills yet" body="Add rent, power, phone or school fees. Tijori reminds you before each one is due." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="bills.addFirst" label="Add bill" onPress={() => router.push('/bill')} />
          </View>
        </Card>
      ) : (
        [...byCur.entries()].map(([c, list]) => {
          const t = totals[c];
          return (
            <View key={c} style={{ gap: 6 }}>
              {byCur.size > 1 ? <GroupLabel>{CURRENCY_NAME[c] ?? c}</GroupLabel> : null}
              <Card testID={`bills.summary.${c}`} style={{ flexDirection: 'row', paddingVertical: 14 }}>
                {[
                  ['Due this month', t?.dueMinor ?? 0, `${t?.dueCount ?? 0} bill${t?.dueCount === 1 ? '' : 's'}`, p.text],
                  ['Paid', t?.paidMinor ?? 0, `${t?.paidCount ?? 0} done`, tone(p, 'green').fg],
                  ['Overdue', t?.overdueMinor ?? 0, `${t?.overdueCount ?? 0} left`, t?.overdueCount ? p.neg : p.text],
                ].map(([label, minor, sub, color], i) => (
                  <View key={label as string} style={{ flex: 1, paddingHorizontal: 12, borderLeftWidth: i ? 0.5 : 0, borderLeftColor: p.sep, gap: 2 }}>
                    <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{label as string}</Text>
                    <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 17, fontWeight: '700', color: color as string }}>
                      {fmt(minor as number, c)}
                    </Text>
                    <Text style={{ fontSize: 12, color: p.sub }}>{sub as string}</Text>
                  </View>
                ))}
              </Card>
              <Card>
                {list.map(({ b, s }, i) => {
                  const t2 = tone(p, STATUS_TONE[s.status]);
                  const from = accounts.find((a) => a.id === b.accountId);
                  const meta = [from ? accountLabel(from) : null, categoryName(categories, b.categoryId), REPEAT_LABEL[b.repeat]].filter(Boolean).join(' · ');
                  const amt = s.paid?.amountMinor || billAmount(b);
                  const chip = s.status === 'paid' ? '✓ Paid' : s.status === 'overdue' ? `Overdue ${shortDate(s.due)}` : s.daysLeft === 0 ? 'Today' : shortDate(s.due);
                  const open = paying === b.id;
                  return (
                    <View key={b.id} style={{ borderBottomWidth: i === list.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16 }}>
                        <Pressable testID={`bills.row.${b.id}`} onPress={() => router.push({ pathname: '/bill', params: { id: b.id } })} style={{ flex: 1, minWidth: 0 }}>
                          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '500', color: p.text }}>
                            {b.name}
                          </Text>
                          {meta ? (
                            <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
                              {meta}
                            </Text>
                          ) : null}
                          <Text numberOfLines={1} style={{ fontSize: 12, color: s.status === 'paid' ? t2.fg : p.sub }}>
                            {s.status === 'paid' && s.paid ? `✓ paid on ${shortDate(s.paid.on)}` : b.remindDays > 0 ? `Reminds ${b.remindDays} day${b.remindDays === 1 ? '' : 's'} before` : 'Reminds on the day'}
                          </Text>
                        </Pressable>
                        <View style={{ alignItems: 'flex-end', gap: 4 }}>
                          <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>{amt > 0 ? `${b.varies && !s.paid ? '~' : ''}${fmt(amt, c)}` : 'Varies'}</Text>
                          <Pressable
                            testID={`bills.due.${b.id}`}
                            accessibilityLabel={s.status === 'paid' ? `Mark ${b.name} unpaid` : `Mark ${b.name} paid`}
                            onPress={() => tapDue(b, s)}
                            hitSlop={6}
                            style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8, backgroundColor: t2.tint }}
                          >
                            <Text style={{ fontSize: 12, fontWeight: '700', color: t2.fg }}>{chip}</Text>
                          </Pressable>
                        </View>
                      </View>
                      {open ? (
                        <View testID={`bills.pay.${b.id}`} style={{ marginHorizontal: 12, marginBottom: 12, borderRadius: 12, backgroundColor: p.fill }}>
                          <FormRow label="Amount paid">
                            <FormInput testID="bills.pay.amount" value={amount} onChange={setAmount} placeholder={`${c} 0`} keyboard="decimal-pad" />
                          </FormRow>
                          {payFrom(b) ? <FormSwitch label="Also add it as an expense" hint={`From ${accountLabel(payFrom(b))}`} value={asExpense} onChange={setAsExpense} /> : null}
                          <View style={{ flexDirection: 'row', gap: 8, padding: 10 }}>
                            <View style={{ flex: 1 }}>
                              <PrimaryButton testID="bills.pay.cancel" tone="plain" label="Cancel" onPress={() => setPaying(null)} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <PrimaryButton testID="bills.pay.confirm" label="Mark paid" onPress={() => confirm(b, s)} />
                            </View>
                          </View>
                        </View>
                      ) : null}
                    </View>
                  );
                })}
              </Card>
            </View>
          );
        })
      )}
      <Text style={{ marginHorizontal: 4, fontSize: 13, color: p.sub }}>Tap a due date to mark it paid. Bills found in bank SMS or e-bills fill in the amount on their own.</Text>
    </SheetScreen>
  );
}
