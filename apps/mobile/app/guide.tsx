import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, TextInput } from '../components/text';
import { Card, Empty, GroupLabel, Icon, IconTile, NavLink, PrimaryButton, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { requestMarkets } from '../lib/market-open';
import { writeJson } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { GUIDE, TIPS_OFF_KEY, TIPS_SEEN_KEY, searchGuide, type GuideTopic } from '../lib/tour';

/** The guide: every feature as a short how-to, grouped, searchable, with a button that opens the page it talks about. */
export default function Guide() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  // ?topic=<id> opens that topic, as Settings does for the iPhone message Shortcut.
  const { topic } = useLocalSearchParams<{ topic?: string }>();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<string | null>(topic ?? null);
  const [tipsBack, setTipsBack] = useState(false);
  const sections = useMemo(() => searchGuide(query), [query]);
  const count = useMemo(() => GUIDE.reduce((n, s) => n + s.topics.length, 0), []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  const go = (t: GuideTopic) => {
    if (t.markets) {
      router.navigate('/');
      requestMarkets();
    } else if (t.href) router.navigate(t.href as never);
  };

  return (
    <SheetScreen testID="guide.screen" title="Guide" left={<NavLink testID="guide.back" label="Close" onPress={close} />}>
      <Card style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconTile name="book" tint="blue" size={40} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>The one minute tour</Text>
            <Text style={{ fontSize: 13, color: p.sub }}>Ten cards that show what Tijori does.</Text>
          </View>
        </View>
        <PrimaryButton testID="guide.tour" label="Play the tour" onPress={() => router.push('/tour')} />
        <Text
          testID="guide.tips"
          style={{ fontSize: 15, color: tipsBack ? p.sub : p.link, textAlign: 'center' }}
          onPress={() => {
            writeJson(settings, TIPS_SEEN_KEY, []);
            writeJson(settings, TIPS_OFF_KEY, false);
            setTipsBack(true);
          }}
        >
          {tipsBack ? 'Tips are back on Home' : 'Show the Home tips again'}
        </Text>
      </Card>

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: p.fill }}>
        <Icon name="search" size={17} color={p.sub} width={2.2} />
        <TextInput
          testID="guide.search"
          value={query}
          onChangeText={setQuery}
          placeholder={`Search ${count} how-tos`}
          placeholderTextColor={p.sub}
          autoCorrect={false}
          returnKeyType="search"
          style={[{ flex: 1, minWidth: 0, fontSize: 16, color: p.text, padding: 0 }, noOutline]}
        />
        {query ? (
          <Pressable onPress={() => setQuery('')} hitSlop={10} accessibilityLabel="Clear search">
            <Icon name="close" size={16} color={p.sub} />
          </Pressable>
        ) : null}
      </View>

      {sections.length === 0 ? <Empty testID="guide.empty" title="Nothing found" body="Try one word, such as gold, card or backup." /> : null}

      {sections.map((s) => (
        <View key={s.id} style={{ gap: 6 }}>
          <GroupLabel>{s.title}</GroupLabel>
          <Card>
            {s.topics.map((t, i) => {
              const on = open === t.id;
              return (
                <View key={t.id} style={{ borderBottomWidth: i === s.topics.length - 1 ? 0 : 0.5, borderBottomColor: p.sep }}>
                  <Pressable
                    testID={`guide.topic.${t.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: on }}
                    onPress={() => setOpen(on ? null : t.id)}
                    style={{ minHeight: 60, paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  >
                    <IconTile name={t.icon} tint={t.tone} size={36} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{t.title}</Text>
                      <Text numberOfLines={on ? undefined : 1} style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
                        {t.about}
                      </Text>
                    </View>
                    <View style={{ transform: [{ rotate: on ? '90deg' : '0deg' }] }}>
                      <Icon name="chevron" size={16} color={p.chev} width={2.4} />
                    </View>
                  </Pressable>
                  {on ? (
                    <View testID={`guide.steps.${t.id}`} style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
                      {t.steps.map((step, k) => (
                        <View key={step} style={{ flexDirection: 'row', gap: 10 }}>
                          <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center' }}>
                            <Text style={{ fontSize: 12, fontWeight: '700', color: p.text }}>{k + 1}</Text>
                          </View>
                          <Text style={{ flex: 1, fontSize: 15, lineHeight: 21, color: p.text }}>{step}</Text>
                        </View>
                      ))}
                      {t.open ? <PrimaryButton testID={`guide.open.${t.id}`} tone="plain" label={t.open} onPress={() => go(t)} /> : null}
                    </View>
                  ) : null}
                </View>
              );
            })}
          </Card>
        </View>
      ))}
    </SheetScreen>
  );
}
