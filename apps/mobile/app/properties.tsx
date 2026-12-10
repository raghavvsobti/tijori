import { Image, Pressable, View } from 'react-native';
import { Text } from '../components/text';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Card, CircleButton, Empty, IconTile, NavLink, PrimaryButton, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { PROPERTIES_KEY, type Property } from '../lib/assets';
import { usePersisted } from '../lib/persisted';
import { useTheme } from '../lib/theme';

/** Properties as photo cards: value, gain since purchase, loan, document count. */
export default function Properties() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [list] = usePersisted<Property[]>(settings, PROPERTIES_KEY, []);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));

  return (
    <SheetScreen testID="properties.screen" title="Property" left={<NavLink label="Close" onPress={close} />} right={<CircleButton testID="properties.add" icon="plus" label="Add property" onPress={() => router.push('/property')} />}>
      {list.length === 0 ? (
        <Card>
          <Empty title="No property yet" body="Add a flat, villa or plot with its photos and papers." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add property" onPress={() => router.push('/property')} />
          </View>
        </Card>
      ) : (
        list.map((x) => {
          const fmt = (m: number) => formatMoney(money(m, x.currency));
          const gain = x.boughtMinor ? x.valueMinor - x.boughtMinor : null;
          return (
            <Pressable key={x.id} testID={`properties.row.${x.name}`} onPress={() => router.push({ pathname: '/property', params: { id: x.id } })} style={{ backgroundColor: p.card, borderRadius: 16, overflow: 'hidden' }}>
              {x.photos[0] ? <Image source={{ uri: x.photos[0].uri }} style={{ width: '100%', height: 150, backgroundColor: p.fill }} /> : null}
              <View style={{ padding: 14, gap: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  {!x.photos[0] ? <IconTile name="home2" tint="orange" /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{x.name}</Text>
                    <Text style={{ fontSize: 13, color: p.sub }}>
                      {x.kind}
                      {x.location ? ` · ${x.location}` : ''}
                      {x.boughtOn ? ` · since ${x.boughtOn.slice(0, 4)}` : ''}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{fmt(x.valueMinor)}</Text>
                </View>
                <Text style={{ fontSize: 13, color: p.sub }}>
                  {gain !== null ? `${gain >= 0 ? '+' : '−'}${fmt(Math.abs(gain))} since bought` : 'Purchase price not added'}
                  {x.loanMinor ? ` · loan ${fmt(x.loanMinor)}` : ''}
                  {x.docs.length ? ` · ${x.docs.length} doc${x.docs.length === 1 ? '' : 's'}` : ''}
                </Text>
              </View>
            </Pressable>
          );
        })
      )}
    </SheetScreen>
  );
}
