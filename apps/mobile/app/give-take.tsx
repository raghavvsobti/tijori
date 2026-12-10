import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, outstanding, type CurrencyCode } from '@tijori/core';
import { Bar, Card, CircleButton, Empty, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { PEOPLE_KEY, usePersisted, type Person } from '../lib/persisted';
import { openTotals, personOverdue, todayIso } from '../lib/plans';
import { tone, useTheme } from '../lib/theme';

type Filter = 'All' | 'give' | 'take';
const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((w) => w[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase();
const shortDate = (iso: string) => new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

/** Money you lent (give) or owe (take), per person. Tap a person to record a payment. */
export default function GiveTake() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const [filter, setFilter] = useState<Filter>('All');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const totals = openTotals(people);
  const today = todayIso();
  const open = people.filter((x) => outstanding(x).minor > 0);
  const settled = people.filter((x) => outstanding(x).minor <= 0);
  const shown = open.filter((x) => filter === 'All' || x.direction === filter);
  const amounts = (m: Record<string, number>) => Object.entries(m).map(([c, minor]) => formatMoney({ minor, currency: c as CurrencyCode }));

  return (
    <SheetScreen testID="give-take.screen" title="Give & Take" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="give-take.add" icon="plus" label="Add give or take" onPress={() => router.push('/person')} />}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {(['give', 'take'] as const).map((side) => (
          <View key={side} style={{ flex: 1, backgroundColor: p.card, borderRadius: 16, padding: 14, gap: 2 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{side === 'give' ? 'You get back' : 'You owe'}</Text>
            {amounts(totals[side]).length ? (
              amounts(totals[side]).map((a) => (
                <Text key={a} style={{ fontSize: 20, fontWeight: '700', color: side === 'give' ? p.pos : p.text }}>
                  {a}
                </Text>
              ))
            ) : (
              <Text style={{ fontSize: 20, fontWeight: '700', color: p.chev }}>Nothing</Text>
            )}
          </View>
        ))}
      </View>

      <Segmented<Filter>
        options={[
          { key: 'All', label: 'All' },
          { key: 'give', label: 'I gave' },
          { key: 'take', label: 'I took' },
        ]}
        value={filter}
        onChange={setFilter}
      />

      {shown.length === 0 ? (
        <Card>
          <Empty title="All square" body="Tap + when you lend money to someone or borrow from them." />
        </Card>
      ) : (
        <Card>
          {shown.map((x, i) => {
            const left = outstanding(x);
            const paid = x.money.minor - left.minor;
            const late = personOverdue(x, today);
            const t = tone(p, x.direction === 'give' ? 'green' : 'orange');
            return (
              <Pressable
                key={x.id}
                testID={`give-take.row.${x.name}`}
                onPress={() => router.push({ pathname: '/person', params: { id: x.id } })}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 11,
                  backgroundColor: pressed ? p.fill : 'transparent',
                  borderBottomWidth: i === shown.length - 1 ? 0 : 0.5,
                  borderBottomColor: p.sep,
                })}
              >
                <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: t.fg }}>{initials(x.name)}</Text>
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={{ fontSize: 15, fontWeight: '500', color: p.text }}>{x.name}</Text>
                  <Text style={{ fontSize: 13, color: late ? p.neg : p.sub }}>
                    {x.direction === 'give' ? 'Owes you' : 'You owe'}
                    {x.note ? ` · ${x.note}` : ''}
                    {x.dueOn ? ` · ${late ? 'overdue since' : 'due'} ${shortDate(x.dueOn)}` : ''}
                  </Text>
                  {paid > 0 ? (
                    <View style={{ gap: 3, marginTop: 4 }}>
                      <Bar pct={Math.round((paid / x.money.minor) * 100)} color={t.fg} />
                      <Text style={{ fontSize: 12, color: p.sub }}>
                        Paid {formatMoney({ minor: paid, currency: x.money.currency })} of {formatMoney(x.money)}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={{ fontSize: 15, fontWeight: '600', color: x.direction === 'give' ? p.pos : p.text }}>{formatMoney(left)}</Text>
              </Pressable>
            );
          })}
        </Card>
      )}

      {settled.length > 0 ? <Text style={{ textAlign: 'center', fontSize: 13, color: p.sub }}>{settled.length} settled</Text> : null}
    </SheetScreen>
  );
}
