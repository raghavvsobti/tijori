import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { Card, CircleButton, Empty, NavLink, PrimaryButton, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { ASSETS_KEY, isMetal, type AssetKind, type OtherAsset } from '../lib/assets';
import { usePersisted } from '../lib/persisted';
import type { IconName, Tone } from '../lib/theme';

const LOOK: Record<AssetKind, { icon: IconName; tone: Tone }> = {
  Gold: { icon: 'metal', tone: 'orange' },
  Silver: { icon: 'metal', tone: 'gray' },
  'PF / PPF': { icon: 'lock', tone: 'teal' },
  Crypto: { icon: 'transfer', tone: 'purple' },
  Insurance: { icon: 'health', tone: 'red' },
  Other: { icon: 'other', tone: 'gray' },
};

/** Gold, PF/PPF, crypto, policies and anything else of value. */
export default function Assets() {
  const router = useRouter();
  const { settings } = useAppState();
  const { group } = useLocalSearchParams<{ group?: 'metals' | 'other' }>();
  const [all] = usePersisted<OtherAsset[]>(settings, ASSETS_KEY, []);
  const list = group === 'metals' ? all.filter((a) => isMetal(a.kind)) : group === 'other' ? all.filter((a) => !isMetal(a.kind)) : all;
  const addHref = group === 'metals' ? { pathname: '/asset' as const, params: { kind: 'Gold' } } : group === 'other' ? { pathname: '/asset' as const, params: { kind: 'PF / PPF' } } : '/asset';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/invest'));
  return (
    <SheetScreen
      testID="assets.screen"
      title={group === 'metals' ? 'Gold and silver' : group === 'other' ? 'Other assets' : 'Assets'}
      left={<NavLink label="Close" onPress={close} />}
      right={<CircleButton testID="assets.add" icon="plus" label="Add asset" onPress={() => router.push(addHref as never)} />}
    >
      {list.length === 0 ? (
        <Card>
          <Empty title="Nothing here yet" body="Gold, PF or PPF, crypto, insurance with a cash value, or anything else you own." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton label="Add asset" onPress={() => router.push(addHref as never)} />
          </View>
        </Card>
      ) : (
        <Card>
          {list.map((a, i) => (
            <Row
              key={a.id}
              testID={`assets.row.${a.name}`}
              icon={LOOK[a.kind].icon}
              iconTone={LOOK[a.kind].tone}
              title={a.name}
              meta={`${a.grams ? `${a.grams} g ${a.purity ?? ''}` : a.kind}${a.investedMinor ? ` · paid ${formatMoney(money(a.investedMinor, a.currency))}` : ''}${a.boughtOn ? ` · ${a.boughtOn}` : ''}`}
              value={formatMoney(money(a.valueMinor, a.currency))}
              chevron
              onPress={() => router.push({ pathname: '/asset', params: { id: a.id } })}
              last={i === list.length - 1}
            />
          ))}
        </Card>
      )}
    </SheetScreen>
  );
}
