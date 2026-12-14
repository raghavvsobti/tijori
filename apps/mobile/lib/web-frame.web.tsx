import { useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Pressable, ScrollView, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { formatMoney, isEarning, money } from '@tijori/core';
import { Text } from '../components/text';
import { BrandMark, Card, Icon, Row } from '../components/ui';
import { useAppState } from './app-state';
import { STATUS_KEY, VAULT_KEY, type CloudStatus, type LinkedVault } from './cloud/cloud';
import { isLiveWeb } from './cloud/where';
import { formatSigned } from './format';
import { TABS } from './nav';
import { usePersisted } from './persisted';
import { entryMeta, entryTitle, localDate, monthName, spentThisMonth } from './present';
import { shortDate } from './bills';
import { categoryLook, useTheme, type IconName } from './theme';
import { useNetWorth } from './use-networth';
import { useUpcoming } from './use-upcoming';

/** On a narrow window the web app is a phone-wide column, so every page looks as it does on the phone. */
export const FRAME_WIDTH = 480;
/** From this window width up the web app is a desktop app: a side menu, the page, and a summary beside it. */
export const WIDE_FROM = 1000;
const RAIL_FROM = 1340;
const SIDE = 252;
const MAIN = 660;
const RAIL = 348;

/** Pages that stand alone, before the app proper: no side menu around them. */
const BARE = ['/sign-in', '/setup', '/tour', '/sms-in', '/notif-open', '/lock'];

// Every page sizes its art from the window: tell them the width of the column they sit in, not the monitor's.
type Dim = { width: number; height: number; scale: number; fontScale: number };
let shellOn = false;
const columnWidth = (real: number): number => (shellOn && real >= WIDE_FROM ? MAIN : Math.min(real, FRAME_WIDTH));
const clamp = (d: Dim): Dim => {
  const width = columnWidth(d.width);
  return width === d.width ? d : { ...d, width };
};
const D = Dimensions as unknown as {
  get(k: 'window' | 'screen'): Dim;
  addEventListener(type: 'change', fn: (e: { window: Dim; screen: Dim }) => void): { remove(): void };
  __framed?: boolean;
};
if (!D.__framed) {
  D.__framed = true;
  const get = D.get.bind(D);
  const listen = D.addEventListener.bind(D);
  D.get = (k) => (k === 'window' ? clamp(get(k)) : get(k));
  D.addEventListener = (type, fn) => listen(type, (e) => fn({ ...e, window: clamp(e.window) }));
}

// Desktop manners: a sheet or picker is a centred panel, not a strip across the monitor. Things you can click show a hand.
if (typeof document !== 'undefined' && !document.getElementById('tijori-wide')) {
  const style = document.createElement('style');
  style.id = 'tijori-wide';
  style.textContent = `@media (min-width:${WIDE_FROM}px){[aria-modal="true"]>div>div{width:100%;max-width:560px;align-self:center}[role="button"],[role="link"],[role="tab"]{cursor:pointer}*{scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.35) transparent}}`;
  document.head.appendChild(style);
}

/** The browser window's true width, which the pages themselves never see. */
function useRealWidth(): number {
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 0 : window.innerWidth));
  useEffect(() => {
    const on = () => setW(window.innerWidth);
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return w;
}

/** True on a wide browser window, where the web app shows its side menu. */
export const useWide = (): boolean => useRealWidth() >= WIDE_FROM;

/** The web app's frame. Narrow window: a phone-wide column. Wide window: side menu, page, summary. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { p } = useTheme();
  const real = useRealWidth();
  const pathname = usePathname();
  const { signedIn, onboarded } = useAppState();
  const wide = real >= WIDE_FROM;
  const bare = !signedIn || !onboarded || BARE.some((b) => pathname === b || pathname.startsWith(`${b}/`)) || pathname.startsWith('/__test');
  const shell = wide && !bare;
  // Set while rendering, so the pages drawn below already read the right column width.
  shellOn = !bare;

  // The sign-in page lays itself out across a wide window.
  if (wide && pathname === '/sign-in' && isLiveWeb()) return <View style={{ flex: 1, backgroundColor: p.bg }}>{children}</View>;

  if (!shell) {
    // Before the app proper (setup, the tour, linking the family Tijori): one panel. On a wide window it floats in the middle.
    return (
      <View style={{ flex: 1, backgroundColor: p.dark ? '#050807' : '#D9D6CE', alignItems: 'center', justifyContent: 'center' }}>
        <View
          style={{
            flex: 1,
            width: '100%',
            maxWidth: FRAME_WIDTH,
            overflow: 'hidden',
            backgroundColor: p.bg,
            boxShadow: '0 0 40px rgba(0,0,0,0.18)',
            ...(wide ? { flexGrow: 0, flexBasis: 'auto', height: '92%', maxHeight: 900, borderRadius: 28 } : {}),
          }}
        >
          {children}
        </View>
      </View>
    );
  }
  const rail = real >= RAIL_FROM;
  return (
    <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', backgroundColor: p.bg }}>
      <Sidebar />
      <View testID="web.main" style={{ width: MAIN, overflow: 'hidden', backgroundColor: p.bg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: p.line }}>
        {children}
      </View>
      {rail ? <Rail /> : null}
    </View>
  );
}

/** The side menu: every main page, search and a way to add an entry. */
function Sidebar() {
  const { p } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const { settings } = useAppState();
  const [vault] = usePersisted<LinkedVault | null>(settings, VAULT_KEY, null);
  const [status] = usePersisted<CloudStatus | null>(settings, STATUS_KEY, null);
  const [hover, setHover] = useState('');
  // A main page replaces whatever is open. Other pages open over it.
  const go = (href: string) => {
    if (router.canDismiss()) router.dismissAll();
    router.replace(href as never);
  };
  const item = (key: string, label: string, icon: IconName, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      testID={`side.${key}`}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      onHoverIn={() => setHover(key)}
      onHoverOut={() => setHover((h) => (h === key ? '' : h))}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: on ? p.fill : hover === key ? p.card : 'transparent' }}
    >
      <Icon name={icon} size={20} color={on ? p.accent : p.sub} width={on ? 2.1 : 1.8} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: on ? '700' : '500', color: on ? p.text : p.sub }}>
        {label}
      </Text>
    </Pressable>
  );
  const syncLine = !vault ? 'Not linked yet' : status?.needsLogin ? 'Sign in again' : status && !status.ok ? 'Sync needs a look' : status ? `Synced ${status.at.slice(11, 16)}` : 'Linked';
  const syncBad = !!vault && !!status && (!status.ok || !!status.needsLogin);
  return (
    <View testID="web.side" style={{ width: SIDE, paddingHorizontal: 14, paddingTop: 22, paddingBottom: 16, gap: 14 }}>
      <Pressable onPress={() => go('/')} accessibilityRole="link" accessibilityLabel="Tijori, home" style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8 }}>
        <BrandMark size={34} />
        <Text style={{ fontSize: 22, fontWeight: '800', letterSpacing: -0.4, color: p.text }}>Tijori</Text>
      </Pressable>
      <Pressable
        testID="side.search"
        accessibilityRole="link"
        accessibilityLabel="Search or ask"
        onPress={() => router.push('/search')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: p.fill }}
      >
        <Icon name="search" size={16} color={p.sub} />
        <Text style={{ fontSize: 14, color: p.sub }}>Search or ask</Text>
      </Pressable>
      <Pressable
        testID="side.add"
        accessibilityRole="button"
        accessibilityLabel="Add entry"
        onPress={() => router.push('/add-log')}
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, height: 44, borderRadius: 12, backgroundColor: p.accent }}
      >
        <Icon name="plus" size={18} color={p.onAccent} width={2.4} />
        <Text style={{ fontSize: 15, fontWeight: '700', color: p.onAccent }}>Add entry</Text>
      </Pressable>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2 }} showsVerticalScrollIndicator={false}>
        {TABS.map((t) => item(t.key, t.label, t.icon, pathname === t.href, () => go(t.href)))}
      </ScrollView>
      <Pressable
        testID="side.sync"
        accessibilityRole="link"
        accessibilityLabel="Family sync"
        onPress={() => router.push('/cloud')}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: p.line }}
      >
        <Icon name="cloud" size={18} color={syncBad ? p.neg : p.accent} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '700', color: p.text }}>
            {vault?.name ?? 'Family sync'}
          </Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: syncBad ? p.neg : p.sub }}>
            {syncLine}
          </Text>
        </View>
      </Pressable>
    </View>
  );
}

/** The summary beside the page: what you have, this month, what is due and the latest entries. */
function Rail() {
  const { p } = useTheme();
  const router = useRouter();
  const { store, categories, version } = useAppState();
  void version;
  const { currencies, byCurrency } = useNetWorth();
  const soon = useUpcoming(30);
  const now = new Date();
  const entries = store.entries();
  const spent = spentThisMonth(entries, now);
  const month = localDate(now).slice(0, 7);
  const earned: Record<string, number> = {};
  for (const e of entries) if (isEarning(e) && e.occurredAt.startsWith(month)) earned[e.money.currency] = (earned[e.money.currency] ?? 0) + e.money.minor;
  const recent = entries
    .filter((e) => e.kind !== 'opening')
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
    .slice(0, 6);
  const head = (title: string, onMore?: () => void) => (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: p.sub }}>{title}</Text>
      {onMore ? (
        <Text onPress={onMore} style={{ fontSize: 13, fontWeight: '600', color: p.link }}>
          See all
        </Text>
      ) : null}
    </View>
  );
  return (
    <ScrollView testID="web.rail" style={{ width: RAIL, flexGrow: 0 }} contentContainerStyle={{ padding: 18, paddingTop: 24, gap: 10 }} showsVerticalScrollIndicator={false}>
      {head('Net worth', () => router.replace('/wealth'))}
      <Card style={{ padding: 16, gap: 10 }}>
        {currencies.length === 0 ? <Text style={{ fontSize: 14, color: p.sub }}>Add an account to see it here.</Text> : null}
        {currencies.map((c) => (
          <View key={c} style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{c}</Text>
            <Text numberOfLines={1} style={{ fontSize: 22, fontWeight: '800', letterSpacing: -0.4, color: p.text }}>
              {formatMoney(money(byCurrency[c]?.total ?? 0, c))}
            </Text>
          </View>
        ))}
      </Card>
      {currencies.length > 0 ? (
        <>
          {head(monthName(now))}
          <Card style={{ padding: 16, gap: 12 }}>
            {currencies.map((c) => (
              <View key={c} style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: p.sub }}>Spent · {c}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '700', color: p.text }}>
                    {formatMoney(money(spent[c] ?? 0, c))}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 12, color: p.sub }}>Money in</Text>
                  <Text numberOfLines={1} style={{ fontSize: 17, fontWeight: '700', color: p.pos }}>
                    {formatMoney(money(earned[c] ?? 0, c))}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        </>
      ) : null}
      {soon.length > 0 ? (
        <>
          {head('Due soon', () => router.push('/upcoming?all=1'))}
          <Card>
            {soon.slice(0, 4).map((r, i, arr) => (
              <Row
                key={r.id}
                title={r.name}
                meta={`${r.tag} · ${r.overdue ? 'Overdue' : shortDate(r.on)}`}
                {...(r.amountMinor ? { value: formatMoney(money(r.amountMinor, r.currency)) } : {})}
                valueColor={r.direction === 'in' ? p.pos : r.overdue ? p.neg : p.text}
                {...(r.href ? { onPress: () => router.push(r.href as never) } : {})}
                last={i === arr.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}
      {recent.length > 0 ? (
        <>
          {head('Latest', () => router.replace('/activity'))}
          <Card>
            {recent.map((e, i) => {
              const look = categoryLook(e.categoryId, e.kind);
              return (
                <Row
                  key={e.id}
                  icon={look.icon}
                  iconTone={look.tone}
                  title={entryTitle(e, categories)}
                  meta={`${entryMeta(e, categories).split(' · ')[0]} · ${shortDate(e.occurredAt.slice(0, 10) as never)}`}
                  value={formatSigned(e.money)}
                  valueColor={e.money.minor > 0 ? p.pos : p.text}
                  onPress={() => router.push(`/entry?id=${e.id}` as never)}
                  last={i === recent.length - 1}
                />
              );
            })}
          </Card>
        </>
      ) : null}
    </ScrollView>
  );
}
