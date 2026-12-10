import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { daysBetween, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Card, CircleButton, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { INSURANCE_KEY, POLICY_LOOK, POLICY_TYPES, coverLabel, dueText, isActive, nextPremiumDate, shortDate, totalsByCurrency, type Policy, type PolicyType } from '../lib/insurance';
import { usePersisted } from '../lib/persisted';
import { todayIso } from '../lib/plans';
import { CURRENCY_NAME } from '../lib/present';
import { tone, useTheme } from '../lib/theme';

const FREQ_SHORT = { monthly: '/mo', quarterly: '/qtr', 'half-yearly': '/half-yr', yearly: '/yr' } as const;

/** Insurance policies by currency: cover, yearly premiums, the next premium due. */
export default function Insurance() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [policies] = usePersisted<Policy[]>(settings, INSURANCE_KEY, []);
  const [type, setType] = useState<PolicyType | null>(null);
  const today = todayIso();
  const close = () => (router.canGoBack() ? router.back() : router.replace('/wealth'));
  const add = () => router.push('/policy');
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));
  const types = POLICY_TYPES.filter((t) => policies.some((x) => x.type === t));
  const shown = policies.filter((x) => !type || x.type === type).sort((a, b) => Number(isActive(b, today)) - Number(isActive(a, today)) || (nextPremiumDate(a, today) ?? '9999').localeCompare(nextPremiumDate(b, today) ?? '9999'));
  const byCur = new Map<CurrencyCode, Policy[]>();
  for (const x of shown) byCur.set(x.currency, [...(byCur.get(x.currency) ?? []), x]);
  const totals = totalsByCurrency(policies, today);
  const chip = (label: string, on: boolean, onPress: () => void, testID: string) => (
    <Pressable key={testID} testID={testID} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <SheetScreen testID="insurance.screen" title="Insurance" left={<NavLink testID="insurance.back" label="Wealth" onPress={close} />} right={<CircleButton testID="insurance.add" icon="plus" label="Add policy" onPress={add} />}>
      {policies.length === 0 ? (
        <Card>
          <Empty title="No policies yet" body="Add life, health, car or home cover. Tijori reminds you 30 days before each premium." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="insurance.empty.add" label="Add policy" onPress={add} />
          </View>
        </Card>
      ) : (
        <>
          {totals.map((t) => (
            <Card key={t.currency} testID={`insurance.summary.${t.currency}`} style={{ padding: 16, flexDirection: 'row', gap: 12 }}>
              {[
                ['Total cover', fmt(t.coverMinor, t.currency)],
                ['Premiums a year', fmt(t.yearlyPremiumMinor, t.currency)],
                ['Next due', t.nextDue ? shortDate(t.nextDue.on) : 'None'],
              ].map(([k, v]) => (
                <View key={k} style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{k}</Text>
                  <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 17, fontWeight: '700', color: p.text, fontVariant: ['tabular-nums'] }}>
                    {v}
                  </Text>
                </View>
              ))}
            </Card>
          ))}
          {types.length > 1 ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 2 }}>
              {chip('All', type === null, () => setType(null), 'insurance.type.all')}
              {types.map((t) => chip(t, type === t, () => setType(type === t ? null : t), `insurance.type.${t}`))}
            </ScrollView>
          ) : null}
          {[...byCur.entries()].map(([c, list]) => (
            <View key={c} style={{ gap: 6 }}>
              {byCur.size > 1 || totals.length > 1 ? <GroupLabel>{CURRENCY_NAME[c] ?? c}</GroupLabel> : null}
              <Card>
                {list.map((x, i) => {
                  const look = POLICY_LOOK[x.type];
                  const next = nextPremiumDate(x, today);
                  const soon = next !== null && daysBetween(today, next) <= 30;
                  const ended = !isActive(x, today);
                  return (
                    <Row
                      key={x.id}
                      testID={`insurance.row.${x.id}`}
                      icon={look.icon}
                      iconTone={ended ? 'gray' : look.tone}
                      title={x.name}
                      meta={[x.insurer, x.type, x.policyNo].filter(Boolean).join(' · ')}
                      trailing={
                        <View style={{ alignItems: 'flex-end', gap: 1 }}>
                          <Text style={{ fontSize: 12, color: p.sub }}>
                            {coverLabel(x.type)} <Text style={{ color: p.text, fontWeight: '600' }}>{fmt(x.coverMinor, c)}</Text>
                          </Text>
                          {x.premiumMinor > 0 ? (
                            <Text style={{ fontSize: 12, color: p.sub }}>
                              Premium{' '}
                              <Text style={{ color: p.text, fontWeight: '600' }}>
                                {fmt(x.premiumMinor, c)}
                                {FREQ_SHORT[x.frequency]}
                              </Text>
                            </Text>
                          ) : null}
                          <Text style={{ fontSize: 12, fontWeight: '600', color: ended ? p.sub : soon ? tone(p, 'orange').fg : p.sub }}>{dueText(x, today)}</Text>
                        </View>
                      }
                      onPress={() => router.push({ pathname: '/policy', params: { id: x.id } })}
                      last={i === list.length - 1}
                    />
                  );
                })}
              </Card>
            </View>
          ))}
        </>
      )}
    </SheetScreen>
  );
}
