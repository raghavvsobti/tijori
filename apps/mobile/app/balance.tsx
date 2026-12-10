import { Pressable, View, useWindowDimensions } from 'react-native';
import { Text } from '../components/text';
import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { balanceOf, formatMoney, money, type CurrencyCode } from '@tijori/core';
import { GroupLabel, IconTile, NavLink, Segmented, SheetScreen } from '../components/ui';
import { useAppState } from '../lib/app-state';
import type { PartKey } from '../lib/assets';
import { outstandingOf } from '../lib/cards';
import { balanceAsOf } from '../lib/clock';
import { CURRENCY_NAME } from '../lib/present';
import { useTheme, type IconName, type Tone } from '../lib/theme';
import { useNetWorth } from '../lib/use-networth';

const PART_LOOK: Record<PartKey, { icon: IconName; href: Href }> = {
  accounts: { icon: 'bank', href: '/banks' },
  deposits: { icon: 'bank', href: '/deposits' },
  sips: { icon: 'insights', href: '/sips' },
  stocks: { icon: 'insights', href: '/stocks' },
  property: { icon: 'home', href: '/properties' },
  metals: { icon: 'wealth', href: '/assets' },
  other: { icon: 'wealth', href: '/assets' },
  lent: { icon: 'givetake', href: '/give-take' },
  owed: { icon: 'givetake', href: '/give-take' },
  loans: { icon: 'bills', href: '/loans' },
  emis: { icon: 'bills', href: '/loans' },
  cards: { icon: 'card', href: '/cards' },
};

/** The balance or net worth on Home, broken into one card per account or per kind of holding. */
export default function Balance() {
  const router = useRouter();
  const { p } = useTheme();
  const { width } = useWindowDimensions();
  const { accounts, store, netWorthByCurrency, cardOwedByCurrency, version } = useAppState();
  void version;
  const { currencies, byCurrency } = useNetWorth();
  const params = useLocalSearchParams<{ currency?: string; view?: string }>();
  const code = (currencies.includes(params.currency as CurrencyCode) ? params.currency : currencies[0]) as CurrencyCode | undefined;
  const view = params.view === 'networth' ? 'networth' : 'balance';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const tileW = (Math.min(width, 520) - 32 - 10) / 2;
  if (!code) return null;
  const fm = (minor: number) => formatMoney(money(minor, code));
  const entries = store.entries();
  const mine = accounts.filter((a) => a.currency === code);
  const held = mine.filter((a) => a.kind !== 'card').map((a) => ({ a, minor: balanceOf(a.id, code, entries, balanceAsOf()).minor }));
  const cards = mine.filter((a) => a.kind === 'card').map((a) => ({ a, minor: -outstandingOf(balanceOf(a.id, code, entries, balanceAsOf()).minor) }));
  const total = netWorthByCurrency[code] ?? 0;
  const owed = cardOwedByCurrency[code] ?? 0;
  const nw = byCurrency[code];

  const Tile = ({ id, icon, tint, title, meta, minor, href }: { id: string; icon: IconName; tint: Tone; title: string; meta: string; minor: number; href: Href }) => (
    <Pressable testID={`balance.tile.${id}`} onPress={() => router.push(href)} style={({ pressed }) => ({ width: tileW, backgroundColor: pressed ? p.fill : p.card, borderRadius: 16, padding: 14, gap: 8 })}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <IconTile name={icon} tint={tint} />
        {total > 0 && minor > 0 && view === 'balance' ? <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub }}>{Math.round((minor / total) * 100)}%</Text> : null}
      </View>
      <View style={{ gap: 2 }}>
        <Text numberOfLines={1} style={{ fontSize: 13, color: p.sub }}>
          {title}
        </Text>
        <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 19, fontWeight: '700', color: minor < 0 ? p.neg : p.text, fontVariant: ['tabular-nums'] }}>
          {fm(minor)}
        </Text>
        <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub }}>
          {meta}
        </Text>
      </View>
    </Pressable>
  );
  const Grid = ({ children }: { children: React.ReactNode }) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>{children}</View>;
  const accountTile = ({ a, minor }: { a: (typeof mine)[number]; minor: number }) => (
    <Tile
      key={a.id}
      id={a.id}
      icon={a.kind === 'cash' ? 'cash' : a.kind === 'card' ? 'card' : a.kind === 'pot' ? 'piggy' : 'bank'}
      tint={a.kind === 'cash' ? 'green' : a.kind === 'pot' ? 'pink' : a.kind === 'card' ? 'red' : 'blue'}
      title={a.kind === 'cash' ? 'Cash' : a.institution}
      meta={a.kind === 'cash' ? 'Wallet' : a.kind === 'pot' ? 'Savings pot' : a.kind === 'card' ? (minor < 0 ? 'Owed' : 'Nothing owed') : a.last4 ? `Bank ••${a.last4}` : 'Bank'}
      minor={minor}
      href={{ pathname: '/account', params: { id: a.id } }}
    />
  );

  return (
    <SheetScreen
      testID="balance.screen"
      title={view === 'balance' ? 'Total balance' : 'Net worth'}
      left={<NavLink testID="balance.close" label="Close" onPress={close} />}
      right={<NavLink label={view === 'balance' ? 'Accounts ›' : 'Wealth ›'} onPress={() => router.push(view === 'balance' ? '/banks' : '/wealth')} />}
    >
      <Segmented<'balance' | 'networth'>
        testID="balance.view"
        options={[
          { key: 'balance', label: 'Total balance' },
          { key: 'networth', label: 'Net worth' },
        ]}
        value={view}
        onChange={(v) => router.setParams({ view: v })}
      />
      {currencies.length > 1 ? <Segmented<string> testID="balance.currency" options={currencies.map((c) => ({ key: c, label: c }))} value={code} onChange={(c) => router.setParams({ currency: c })} /> : null}
      <View style={{ backgroundColor: p.card, borderRadius: 20, padding: 18, gap: 4 }}>
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>
          {CURRENCY_NAME[code] ?? code} · {view === 'balance' ? 'Total balance' : 'Net worth'}
        </Text>
        <Text testID="balance.total" numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.6, color: p.text, fontVariant: ['tabular-nums'] }}>
          {fm(view === 'balance' ? total : (nw?.total ?? 0))}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>
          {view === 'balance'
            ? `${held.length} account${held.length === 1 ? '' : 's'}${owed > 0 ? ` · Cards owe ${fm(owed)} · After cards ${fm(total - owed)}` : ''}`
            : `Assets ${fm(nw?.assetsMinor ?? 0)} · Owed ${fm(nw?.liabilitiesMinor ?? 0)}`}
        </Text>
      </View>

      {view === 'balance' ? (
        <>
          <GroupLabel>Accounts</GroupLabel>
          <Grid>{held.sort((x, y) => y.minor - x.minor).map(accountTile)}</Grid>
          {cards.length ? (
            <>
              <GroupLabel>Credit cards</GroupLabel>
              <Grid>{cards.map(accountTile)}</Grid>
            </>
          ) : null}
        </>
      ) : nw ? (
        <>
          <GroupLabel>What you own</GroupLabel>
          <Grid>
            {nw.assets.map((part) => (
              <Tile
                key={part.key}
                id={part.key}
                icon={PART_LOOK[part.key].icon}
                tint={part.tone}
                title={part.label}
                meta={nw.assetsMinor ? `${Math.round((part.minor / nw.assetsMinor) * 100)}% of assets` : ''}
                minor={part.minor}
                href={PART_LOOK[part.key].href}
              />
            ))}
          </Grid>
          {nw.liabilities.length ? (
            <>
              <GroupLabel>What you owe</GroupLabel>
              <Grid>
                {nw.liabilities.map((part) => (
                  <Tile key={part.key} id={part.key} icon={PART_LOOK[part.key].icon} tint={part.tone} title={part.label} meta="Taken off net worth" minor={-Math.abs(part.minor)} href={PART_LOOK[part.key].href} />
                ))}
              </Grid>
            </>
          ) : null}
        </>
      ) : null}
    </SheetScreen>
  );
}
