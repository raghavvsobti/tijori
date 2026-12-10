import { Pressable, ScrollView, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { formatMoney, money, type CurrencyCode } from '@tijori/core';
import { Icon } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { formatSigned } from '../lib/format';
import { PEOPLE_KEY, usePersisted, writeJson, type Person } from '../lib/persisted';
import { openTotals } from '../lib/plans';
import { categoryName, dayLabel, spentThisMonth } from '../lib/present';
import { SIMPLE_MODE_KEY, USER_NAME_KEY, greetingName, inrFirst, initialOf, recentEntries } from '../lib/simple-mode';
import { useTheme, type IconName } from '../lib/theme';

/** A big, plain home for someone who only needs the basics: what is in the bank, what went out this
 *  month, add an expense, and money lent or owed. */
export default function SimpleHome() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { p } = useTheme();
  const { store, settings, categories, netWorthByCurrency, version } = useAppState();
  void version;
  const [people] = usePersisted<Person[]>(settings, PEOPLE_KEY, []);
  const name = greetingName(settings.get(USER_NAME_KEY));
  const now = new Date();
  const entries = store.entries();
  const spent = spentThisMonth(entries, now);
  const totals = inrFirst(Object.keys(netWorthByCurrency) as CurrencyCode[]);
  const spentCodes = inrFirst(Object.keys(spent) as CurrencyCode[]);
  const iou = openTotals(people);
  const toGet = inrFirst(Object.keys(iou.give) as CurrencyCode[]).map((c) => formatMoney(money(iou.give[c]!, c)));
  const toGive = inrFirst(Object.keys(iou.take) as CurrencyCode[]).map((c) => formatMoney(money(iou.take[c]!, c)));
  const recent = recentEntries(entries, 8);
  const fmt = (minor: number, c: CurrencyCode) => formatMoney(money(minor, c));
  const full = () => {
    writeJson(settings, SIMPLE_MODE_KEY, false);
    router.replace('/');
  };
  const iouLine = [toGet.length ? `${toGet.join(' + ')} to get` : '', toGive.length ? `${toGive.join(' + ')} to give` : ''].filter(Boolean).join(' · ') || 'Nothing open';

  const bigButton = (label: string, sub: string, icon: IconName, onPress: () => void, testID: string, filled: boolean) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, minHeight: 120, borderRadius: 20, padding: 16, gap: 8, justifyContent: 'space-between', backgroundColor: filled ? p.accent : p.card, transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <Icon name={icon} size={30} color={filled ? p.onAccent : p.accent} width={2.4} />
      <View>
        <Text style={{ fontSize: 22, fontWeight: '700', color: filled ? p.onAccent : p.text }}>{label}</Text>
        <Text numberOfLines={2} style={{ fontSize: 15, fontWeight: '500', color: filled ? p.onAccent : p.sub2 }}>
          {sub}
        </Text>
      </View>
    </Pressable>
  );

  return (
    <ScrollView testID="simple.screen" style={{ flex: 1, backgroundColor: p.bg }} contentContainerStyle={{ paddingTop: insets.top + 16, paddingHorizontal: 18, paddingBottom: insets.bottom + 32, gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 26, fontWeight: '700', color: p.onAccent }}>{initialOf(name)}</Text>
        </View>
        <Text testID="simple.hello" numberOfLines={1} adjustsFontSizeToFit style={{ flex: 1, fontSize: 34, fontWeight: '800', color: p.text }}>
          Hello, {name}
        </Text>
      </View>

      <View testID="simple.banks" style={{ backgroundColor: p.card, borderRadius: 20, padding: 20, gap: 6 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', color: p.sub2 }}>Money in your banks</Text>
        {totals.length === 0 ? (
          <Text style={{ fontSize: 36, fontWeight: '800', color: p.text }}>{fmt(0, 'INR')}</Text>
        ) : (
          totals.map((c, i) => (
            <Text key={c} testID={`simple.banks.${c}`} numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: i === 0 ? 40 : 26, fontWeight: '800', letterSpacing: -0.5, color: p.text }}>
              {fmt(netWorthByCurrency[c] ?? 0, c)}
            </Text>
          ))
        )}
        <View style={{ height: 1, backgroundColor: p.sep, marginVertical: 8 }} />
        <Text testID="simple.spent" style={{ fontSize: 20, fontWeight: '600', color: p.text }}>
          Spent this month {spentCodes.length ? spentCodes.map((c) => fmt(spent[c]!, c)).join(' + ') : fmt(0, totals[0] ?? 'INR')}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 12 }}>
        {bigButton('Add expense', 'Write down what you spent', 'plus', () => router.push('/add-log'), 'simple.add', true)}
        {bigButton('Give & Take', iouLine, 'givetake', () => router.push('/give-take'), 'simple.givetake', false)}
      </View>

      <Text style={{ fontSize: 24, fontWeight: '700', color: p.text, marginTop: 4 }}>Recent</Text>
      <View style={{ backgroundColor: p.card, borderRadius: 20, overflow: 'hidden' }}>
        {recent.length === 0 ? (
          <Text style={{ padding: 20, fontSize: 18, color: p.sub2 }}>Nothing yet. Tap Add expense to start.</Text>
        ) : (
          recent.map((e, i) => (
            <View
              key={e.id}
              testID={`simple.recent.${e.id}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: i === recent.length - 1 ? 0 : 1, borderBottomColor: p.sep }}
            >
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 19, fontWeight: '600', color: p.text }}>
                  {e.merchant ?? categoryName(categories, e.categoryId) ?? (e.money.minor > 0 ? 'Money in' : 'Spent')}
                </Text>
                <Text style={{ fontSize: 15, color: p.sub2 }}>{dayLabel(e.occurredAt, now)}</Text>
              </View>
              <Text style={{ fontSize: 19, fontWeight: '700', color: e.money.minor > 0 ? p.pos : p.text }}>{formatSigned(e.money)}</Text>
            </View>
          ))
        )}
      </View>

      <Pressable testID="simple.full" accessibilityRole="button" onPress={full} style={{ minHeight: 56, borderRadius: 16, borderWidth: 1.5, borderColor: p.accent, alignItems: 'center', justifyContent: 'center', marginTop: 8 }}>
        <Text style={{ fontSize: 18, fontWeight: '600', color: p.link }}>Switch to full app</Text>
      </Pressable>
    </ScrollView>
  );
}
