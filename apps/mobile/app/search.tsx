import { useState, useMemo } from 'react';
import { recentShops } from '../lib/shop';
import { Pressable, ScrollView, View } from 'react-native';
import { Text, TextInput } from '../components/text';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, type CurrencyCode, balancesAfter } from '@tijori/core';
import { AvoidKeyboard, Card, Empty, GroupLabel, Icon, NavLink, Row, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { balanceLine, formatSigned } from '../lib/format';
import { entryMeta } from '../lib/present';
import { groupByMonth, searchEntries, totalsOf, type Scope } from '../lib/search';
import { ask, askExamples } from '../lib/ask';
import { localDate } from '../lib/present';
import { categoryLook, useTheme } from '../lib/theme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const SCOPES: { key: Scope; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'out', label: 'Money out' },
  { key: 'in', label: 'Money in' },
];

const sums = (m: Partial<Record<CurrencyCode, number>>) =>
  Object.entries(m)
    .map(([c, minor]) => formatMoney({ minor: minor!, currency: c as CurrencyCode }))
    .join(' + ');

/** Finds entries by merchant, note, category, account or amount ("142", "142.30", ">500", "out"). */
export default function Search() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { store, categories, accounts, version } = useAppState();
  void version;
  const { q: startWith } = useLocalSearchParams<{ q?: string }>();
  const [query, setQuery] = useState(startWith ?? '');
  const shops = recentShops(store.entries(), 8);
  const [scope, setScope] = useState<Scope>('all');
  const [currency, setCurrency] = useState<CurrencyCode | null>(null);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/activity'));
  const currencies = [...new Set(accounts.map((a) => a.currency))];
  const after = useMemo(() => balancesAfter(store.entries()), [store, version]);
  const pool = store.entries().filter((e) => !currency || e.money.currency === currency);
  // A question ("how much on fuel last month") gets an answer and the entries behind it. Anything else is a plain search.
  const answer = useMemo(() => ask(query, pool, categories, localDate(new Date())), [query, pool, categories]);
  const results = answer ? answer.entries : searchEntries(pool, query, scope, categories, accounts);
  const examples = useMemo(() => askExamples(store.entries(), categories), [store, categories, version]);
  const totals = totalsOf(results);
  const typed = query.trim();

  const chip = (id: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable key={id} testID={`search.scope.${id}`} onPress={onPress} style={{ paddingVertical: 7, paddingHorizontal: 14, borderRadius: 16, backgroundColor: on ? p.accent : p.card }}>
      <Text style={{ fontSize: 14, fontWeight: '600', color: on ? p.onAccent : p.text }}>{label}</Text>
    </Pressable>
  );

  return (
    <View testID="search.screen" style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 10, borderRadius: 10, backgroundColor: p.fill }}>
          <Icon name="search" size={16} color={p.sub} width={2.2} />
          <TextInput
            testID="search.input"
            value={query}
            onChangeText={setQuery}
            placeholder="Merchant, category, amount"
            placeholderTextColor={p.sub}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            clearButtonMode="while-editing"
            style={{ ...noOutline, flex: 1, fontSize: 17, color: p.text, paddingVertical: 0 }}
          />
        </View>
        <NavLink testID="search.cancel" label="Cancel" onPress={close} />
      </View>

      <AvoidKeyboard>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: insets.bottom + 32, gap: 12 }} keyboardShouldPersistTaps="handled">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
            {SCOPES.map((s) => chip(s.key, s.label, scope === s.key, () => setScope(s.key)))}
            {currencies.length > 1 ? currencies.map((c) => chip(c, c, currency === c, () => setCurrency(currency === c ? null : c))) : null}
          </ScrollView>

          {!typed ? (
            <>
              <Empty testID="search.hint" title="Search your activity" body="Try a shop, a category or an amount like 142.30. Or ask a question in plain words." />
              <View testID="search.ask" style={{ gap: 8, marginTop: -20 }}>
                {examples.map((x) => (
                  <Pressable
                    key={x}
                    accessibilityRole="button"
                    onPress={() => setQuery(x)}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 14, backgroundColor: p.card }}
                  >
                    <Icon name="insights" size={18} color={p.accent} />
                    <Text style={{ flex: 1, fontSize: 15, color: p.text }}>{x}</Text>
                  </Pressable>
                ))}
              </View>
              {shops.length > 0 ? (
                <View testID="search.recent" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
                  {shops.map((sh) => (
                    <Pressable
                      key={sh.merchant}
                      testID={`search.shop.${sh.merchant}`}
                      accessibilityRole="button"
                      accessibilityLabel={`Search ${sh.merchant}`}
                      onPress={() => setQuery(sh.merchant)}
                      style={{ height: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, justifyContent: 'center' }}
                    >
                      <Text style={{ fontSize: 14, fontWeight: '600', color: p.text }}>{sh.merchant}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}
            </>
          ) : answer && results.length === 0 ? (
            <AnswerCard answer={answer} />
          ) : results.length === 0 ? (
            <Empty testID="search.empty" title={`No results for “${typed}”`} body="Check the spelling or try fewer words." />
          ) : (
            <>
              {answer ? <AnswerCard answer={answer} /> : null}
              <View testID="search.summary" style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 4, paddingHorizontal: 4 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
                  {totals.count} {totals.count === 1 ? 'result' : 'results'}
                </Text>
                <Text style={{ fontSize: 13, color: p.sub }}>{[sums(totals.out) ? `Out ${sums(totals.out)}` : '', sums(totals.in) ? `In ${sums(totals.in)}` : ''].filter(Boolean).join(' · ')}</Text>
              </View>
              {groupByMonth(results).map((g) => (
                <View key={g.month} style={{ gap: 6 }}>
                  <GroupLabel>{g.month}</GroupLabel>
                  <Card>
                    {g.rows.map((e, i) => {
                      const look = categoryLook(e.categoryId, e.kind);
                      const label = e.merchant ?? entryMeta(e, categories).split(' · ')[0]!;
                      return (
                        <Row
                          key={e.id}
                          testID={`search.row.${e.id}`}
                          icon={look.icon}
                          iconTone={look.tone}
                          title={label}
                          meta={`${entryMeta(e, categories)} · ${Number(e.occurredAt.slice(8, 10))} ${g.month.slice(0, 3)}${e.note ? ` · ${e.note}` : ''}`}
                          value={formatSigned(e.money)}
                          valueColor={e.kind === 'transfer' ? p.sub : e.money.minor > 0 ? p.pos : p.text}
                          {...balanceLine(after.get(e.id), accounts.find((a) => a.id === e.accountId)?.kind === 'card')}
                          {...balanceLine(after.get(e.id), accounts.find((a) => a.id === e.accountId)?.kind === 'card')}
                          onPress={() => router.push({ pathname: '/entry', params: { id: e.id } })}
                          last={i === g.rows.length - 1}
                        />
                      );
                    })}
                  </Card>
                </View>
              ))}
            </>
          )}
        </ScrollView>
      </AvoidKeyboard>
    </View>
  );
}

/** The answer to a question typed in Search. */
function AnswerCard({ answer }: { answer: NonNullable<ReturnType<typeof ask>> }) {
  const { p } = useTheme();
  return (
    <Card testID="search.answer" style={{ padding: 16, gap: 4, borderWidth: 1, borderColor: p.accent }}>
      <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 0.4, textTransform: 'uppercase', color: p.accent }}>{answer.title}</Text>
      <Text testID="search.answer.value" style={{ fontSize: 34, lineHeight: 40, fontWeight: '800', letterSpacing: -0.8, color: p.text }} numberOfLines={1} adjustsFontSizeToFit>
        {answer.value}
      </Text>
      <Text style={{ fontSize: 14, lineHeight: 19, color: p.sub }}>{answer.detail}</Text>
    </Card>
  );
}
