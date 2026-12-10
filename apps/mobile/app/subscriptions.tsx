import { useMemo } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { formatMoney, money } from '@tijori/core';
import { RollingText } from '../components/fx';
import { HeroCard, heroInk } from '../components/hero';
import { Text } from '../components/text';
import { Card, Empty, GroupLabel, NavLink, Row, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { shortDate } from '../lib/bills';
import { todayIso } from '../lib/plans';
import { findSubscriptions, subscriptionTotals, type Subscription } from '../lib/subscriptions';
import { categoryLook, useTheme } from '../lib/theme';

/** Charges that come back every month or year, found from past entries: what they cost, when the next one lands, and which got dearer. */
export default function Subscriptions() {
  const router = useRouter();
  const { p } = useTheme();
  const ink = heroInk(p);
  const { store, version } = useAppState();
  const today = todayIso();
  const subs = useMemo(() => findSubscriptions(store.entries(), today), [store, version, today]);
  const live = subs.filter((s) => !s.quiet);
  const quiet = subs.filter((s) => s.quiet);
  const totals = Object.entries(subscriptionTotals(subs));
  const close = () => (router.canGoBack() ? router.back() : router.replace('/insights'));
  const fmt = (minor: number, s: Subscription) => formatMoney(money(minor, s.currency));

  const row = (s: Subscription, i: number, list: Subscription[]) => {
    const look = categoryLook(s.categoryId, 'expense');
    const meta = s.quiet ? `Last charged ${shortDate(s.lastOn)}. Cancelled?` : s.raised ? `Went up from ${fmt(s.prevMinor, s)} · next ${shortDate(s.nextOn)}` : `Next ${shortDate(s.nextOn)} · charged ${s.count} times`;
    return (
      <Row
        key={s.key}
        testID={`subs.row.${i}`}
        icon={look.icon === 'unknown' ? 'stream' : look.icon}
        iconTone={look.tone}
        title={s.name}
        meta={meta}
        {...(s.raised && !s.quiet ? { metaColor: p.neg } : {})}
        value={fmt(s.lastMinor, s)}
        subValue={s.every === 'year' ? 'a year' : 'a month'}
        last={i === list.length - 1}
      />
    );
  };

  return (
    <SheetScreen testID="subs.screen" title="Subscriptions" left={<NavLink testID="subs.back" label="Close" onPress={close} />}>
      {subs.length === 0 ? (
        <Card>
          <Empty testID="subs.empty" title="No repeating charges yet" body="Tijori spots a subscription after three monthly charges, or two yearly ones, from the same name." />
        </Card>
      ) : (
        <>
          {totals.length ? (
            <HeroCard style={{ padding: 18, gap: 4 }}>
              <Text style={{ fontSize: 13, fontWeight: '600', color: ink.sub }}>Subscriptions cost you each month</Text>
              {totals.map(([cur, minor]) => (
                <View key={cur}>
                  <RollingText testID={`subs.total.${cur}`} text={formatMoney(money(minor, cur as Subscription['currency']))} style={{ fontSize: 32, fontWeight: '800', letterSpacing: -0.5, color: ink.text }} />
                  <Text style={{ fontSize: 13, color: ink.sub }}>{formatMoney(money(minor * 12, cur as Subscription['currency']))} a year</Text>
                </View>
              ))}
            </HeroCard>
          ) : null}
          {live.length ? (
            <>
              <GroupLabel>{`Running · ${live.length}`}</GroupLabel>
              <Card>{live.map(row)}</Card>
            </>
          ) : null}
          {quiet.length ? (
            <>
              <GroupLabel>{`Gone quiet · ${quiet.length}`}</GroupLabel>
              <Card>{quiet.map(row)}</Card>
            </>
          ) : null}
          <Text style={{ marginHorizontal: 4, fontSize: 13, lineHeight: 18, color: p.sub }}>Found from your saved entries. A yearly charge is spread over 12 months in the total.</Text>
        </>
      )}
    </SheetScreen>
  );
}
