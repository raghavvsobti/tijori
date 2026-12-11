import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { useAppState } from '../lib/app-state';
import { requestMarkets } from '../lib/market-open';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';
import { TIPS_OFF_KEY, TIPS_SEEN_KEY, TOUR_SEEN_KEY, nextTip, tipsLeft } from '../lib/tour';
import { Text } from './text';
import { Card, IconTile } from './ui';

/** One tip at a time on Home, until each was seen once. "Got it" moves to the next, "No more tips" ends them. The guide can bring them back. */
export function HomeTips() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [seen, setSeen] = usePersisted<string[]>(settings, TIPS_SEEN_KEY, []);
  const [off, setOff] = usePersisted<boolean>(settings, TIPS_OFF_KEY, false);
  const [tourSeen] = usePersisted<boolean>(settings, TOUR_SEEN_KEY, false);
  const tip = nextTip(seen, tourSeen, off);
  if (!tip) return null;
  const left = tipsLeft(seen, tourSeen);
  const done = () => setSeen([...seen, tip.id]);
  const act = () => {
    const a = tip.action;
    done();
    if (a?.markets) requestMarkets();
    else if (a?.href) router.push(a.href as never);
  };
  return (
    <Card testID="home.tip" style={{ padding: 14, gap: 10, borderWidth: 1, borderColor: p.accent }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <IconTile name={tip.icon} tint={tip.tone} size={38} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ fontSize: 11, fontWeight: '700', letterSpacing: 0.4, color: p.accent }}>TIP · {left} LEFT</Text>
          <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{tip.title}</Text>
        </View>
      </View>
      <Text style={{ fontSize: 14, lineHeight: 20, color: p.sub }}>{tip.body}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 18 }}>
        {tip.action ? (
          <Text testID="home.tip.action" style={{ fontSize: 15, fontWeight: '700', color: p.link }} onPress={act}>
            {tip.action.label}
          </Text>
        ) : null}
        <Text testID="home.tip.next" style={{ fontSize: 15, fontWeight: '600', color: p.link }} onPress={done}>
          {left > 1 ? 'Next tip' : 'Got it'}
        </Text>
        <View style={{ flex: 1 }} />
        <Text testID="home.tip.off" style={{ fontSize: 14, color: p.sub }} onPress={() => setOff(true)}>
          No more tips
        </Text>
      </View>
    </Card>
  );
}
