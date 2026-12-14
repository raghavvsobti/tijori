import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Dimensions, Pressable, ScrollView, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { formatMoney, isEarning, money } from '@tijori/core';
import { Text } from '../components/text';
import { BrandMark, Card, Icon, Row } from '../components/ui';
import { LockView, playOpen } from './app-lock';
import { LOCK_DOOR_KEY, lockDoor } from './lock-look';
import { doorShutting } from './lock-hold';
import { useAppState } from './app-state';
import { signOutHere } from './cloud/leave';
import { useCloudEnv } from './cloud/use-cloud';
import { SESSION_KEY, STATUS_KEY, VAULT_KEY, type CloudStatus, type LinkedVault } from './cloud/cloud';
import type { CloudSession } from './cloud/auth';
import { OPEN } from '../components/lock-door';
import { isLiveWeb } from './cloud/where';
import { formatSigned } from './format';
import { LINKS, TABS } from './nav';
import { usePersisted } from './persisted';
import { entryMeta, entryTitle, localDate, monthName, spentThisMonth } from './present';
import { shortDate } from './bills';
import { categoryLook, useTheme, type IconName } from './theme';
import { useNetWorth } from './use-networth';
import { SandFx, SnowFx } from './web-fx.web';
import { useUpcoming } from './use-upcoming';

/** On a narrow window the web app is a phone-wide column, so every page looks as it does on the phone. */
export const FRAME_WIDTH = 480;
/** From this window width up (a tablet held upright) the web app has a side menu. Below it, it is the phone app. */
export const WIDE_FROM = 600;
/** A tablet gets a slim rail of icons. From here up (a tablet on its side, a small laptop) the menu has names too. */
const FULL_FROM = 1160;
/** A big screen also gets the summary beside the page. */
/** The sign-in page splits in two from here. */
const SPLIT_FROM = 900;
const SIDE = 252;
const SLIM = 80;
const RAIL = 348;
/** How wide the page itself is: roomy on a small desk, a touch narrower when the summary sits beside it. */
/** Pages that spread into two columns when there is room: dashboards, not lists. */
const TWO = ['/', '/insights', '/wealth', '/invest', '/settings', '/budgets', '/byaaz', '/docs'];
const TWO_FROM = 900;
const ONE = 720;
/** Everything right of the menu: the page, and beside it the summary or the page's second column. Same width on every page, so nothing jumps. */
const contentWidth = (real: number): number => Math.min(1120, real - (real >= FULL_FROM ? SIDE : SLIM) - 2);
let path = '/';
const isTwo = (real: number, at: string): boolean => TWO.includes(at) && contentWidth(real) >= TWO_FROM;
// A one-column page keeps a readable width. Where the room beside it is too thin for the summary, the page takes a little more instead.
const mainWidth = (real: number, at = path): number => {
  const c = contentWidth(real);
  if (isTwo(real, at)) return c;
  return c - ONE >= 300 ? ONE : Math.min(c, 860);
};
/** What a page is told its width is. On a two-column page that is one column, so its cards and charts size to fit. */
const pageWidth = (real: number): number => (isTwo(real, path) ? Math.floor((contentWidth(real) - 32 - 16) / 2) + 32 : mainWidth(real));

/** Pages that stand alone, before the app proper: no side menu around them. */
export const FX_KEY = 'webFx';
/** On: the vault door stands in front of the web app each time it is opened. */
export const DOOR_KEY = 'webDoor';
// The door is shut when the page loads and after Lock. Moving between pages does not shut it.
let doorShut = true;
const DOOR_EVENT = 'tijori-web-lock';
const TITLES: Record<string, string> = { '/search': 'Search', '/add-log': 'New entry', '/cloud': 'Family sync', '/calendar': 'Calendar', '/report': 'Report', '/entry': 'Entry', '/afford': 'Can I afford it?' };
const BARE = ['/sign-in', '/setup', '/tour', '/sms-in', '/notif-open', '/lock'];

// Every page sizes its art from the window: tell them the width of the column they sit in, not the monitor's.
type Dim = { width: number; height: number; scale: number; fontScale: number };
let shellOn = false;
const columnWidth = (real: number): number => (shellOn && real >= WIDE_FROM ? pageWidth(real) : Math.min(real, FRAME_WIDTH));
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
  style.textContent = `@media (min-width:${WIDE_FROM}px){[role="button"],[role="link"],[role="tab"]{cursor:pointer}*{scrollbar-width:thin;scrollbar-color:rgba(128,128,128,.35) transparent}[data-testid="web.side"] [role="link"]{transition:background-color .16s ease,transform .16s ease}[data-testid="web.side"] [role="link"]:hover{transform:translateX(3px)}[data-testid="web.side"] [role="button"]{transition:transform .16s ease,box-shadow .16s ease}[data-testid="web.side"] [role="button"]:hover{transform:translateY(-1px);box-shadow:0 8px 18px -8px rgba(0,0,0,.45)}[data-testid="web.main"] [tabindex="0"],[data-testid="web.rail"] [tabindex="0"]{transition:box-shadow .14s ease,transform .1s ease}[data-testid="web.main"] [tabindex="0"]:hover,[data-testid="web.rail"] [tabindex="0"]:hover{box-shadow:inset 0 0 0 999px rgba(128,128,128,.09)}[tabindex="0"]:active{transform:scale(.985)}}[data-testid="col.block"]:empty{display:none}@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;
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

/** True on a tablet or wider window, where the web app shows its side menu. */
export const useWide = (): boolean => useRealWidth() >= WIDE_FROM;
/** True when this page is laid out in two columns. */
export function useTwoCol(): boolean {
  const real = useRealWidth();
  const at = usePathname();
  return shellOn && real >= WIDE_FROM && isTwo(real, at);
}
/** True where the sign-in page has room for two halves. */
export const useSplit = (): boolean => useRealWidth() >= SPLIT_FROM;

/** The web app's frame. Narrow window: a phone-wide column. Wide window: side menu, page, summary. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { p, design } = useTheme();
  const real = useRealWidth();
  const pathname = usePathname();
  const router = useRouter();
  const { signedIn, onboarded, settings } = useAppState();
  const wide = real >= WIDE_FROM;
  const bare = !signedIn || !onboarded || BARE.some((b) => pathname === b || pathname.startsWith(`${b}/`)) || pathname.startsWith('/__test');
  const shell = wide && !bare;
  const [fx, setFx] = usePersisted<boolean>(settings, FX_KEY, true);
  // Each page arrives with a short rise, so a click in the menu is seen to land.
  const main = useRef(null);
  useEffect(() => {
    const el = main.current as unknown as HTMLElement | null;
    if (!el?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    el.animate(
      [
        { opacity: 0.35, transform: 'translateY(10px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 240, easing: 'cubic-bezier(.2,.8,.2,1)' },
    );
  }, [pathname]);
  // The browser tab says where you are.
  useEffect(() => {
    const here = [...TABS, ...LINKS].find((t) => t.href === pathname)?.label ?? TITLES[pathname];
    document.title = here && !bare ? `${here} · Tijori` : 'Tijori';
  }, [pathname, bare]);
  // Desktop shortcuts: / to search, N for a new entry. Not while typing in a field.
  useEffect(() => {
    if (!shell) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey || (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable))) return;
      if (e.key === '/') {
        e.preventDefault();
        router.push('/search');
      } else if (e.key === 'n' || e.key === 'N') {
        e.preventDefault();
        router.push('/add-log');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shell, router]);
  // Set while rendering, so the pages drawn below already read the right column width.
  shellOn = !bare;
  path = pathname;

  // The sign-in page lays itself out across a wide window.
  if (real >= SPLIT_FROM && pathname === '/sign-in' && isLiveWeb()) return <View style={{ flex: 1, backgroundColor: p.bg }}>{children}</View>;

  const door = !bare ? <WebDoor /> : null;
  // Christmas snows over the whole window, on every page. Every other theme has sand.
  const effects = !fx ? null : design === 'christmas' ? <SnowFx p={p} /> : <SandFx p={p} />;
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
            ...(wide ? { flexGrow: 0, flexBasis: 'auto', height: '94%', maxHeight: 900, borderRadius: 28 } : {}),
          }}
        >
          {children}
        </View>
        {door}
        {!bare && fx && design === 'christmas' ? <SnowFx p={p} /> : null}
      </View>
    );
  }
  const content = contentWidth(real);
  const mainW = mainWidth(real, pathname);
  // The summary sits beside one-column pages when there is room. A two-column page uses that room itself.
  const railW = Math.min(RAIL, content - mainW);
  const rail = railW >= 300;
  return (
    <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'center', backgroundColor: p.bg }}>
      {door}
      {effects}
      <Sidebar slim={real < FULL_FROM} fx={fx} setFx={setFx} />
      <View ref={main as never} testID="web.main" style={{ width: mainW, overflow: 'hidden', backgroundColor: p.bg, borderLeftWidth: 1, borderRightWidth: 1, borderColor: p.line }}>
        {children}
      </View>
      {rail ? (
        <View style={{ width: content - mainW }}>
          <Rail width={railW} />
        </View>
      ) : null}
    </View>
  );
}

/**
 * The vault door, in front of the web app. The same door as the phone's lock screen, across the whole window.
 * A browser has no fingerprint to ask for, so the wheel opens it: it is a front door, and Sign out is the real lock.
 */
function WebDoor() {
  const { p } = useTheme();
  const { settings } = useAppState();
  const [on] = usePersisted<boolean>(settings, DOOR_KEY, true);
  const [savedDoor] = usePersisted<string>(settings, LOCK_DOOR_KEY, 'wheel');
  const slides = lockDoor(savedDoor) === 'slide';
  const live = isLiveWeb();
  const [shut, setShut] = useState(() => live && doorShut);
  const [opening, setOpening] = useState(false);
  const open = useRef(new Animated.Value(0)).current;
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const fit = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    // Lock in the menu shuts the door again. Tests use the same signal to look at it.
    const lock = () => {
      // the Lock button keeps the keyboard otherwise, and Enter would press it again
      (document.activeElement as HTMLElement | null)?.blur?.();
      // a sheet left open would stand in front of the door
      doorShutting();
      doorShut = true;
      open.setValue(0);
      setOpening(false);
      setShut(true);
    };
    window.addEventListener('resize', fit);
    window.addEventListener(DOOR_EVENT, lock);
    return () => {
      window.removeEventListener('resize', fit);
      window.removeEventListener(DOOR_EVENT, lock);
    };
  }, [open]);
  const unlock = () => {
    if (opening) return;
    doorShut = false;
    setOpening(true);
    setShut(false);
    window.dispatchEvent(new Event('tijori-sand-burst'));
    playOpen(open, () => setOpening(false));
  };
  const showing = on && (shut || opening);
  useEffect(() => {
    if (!on || !shut) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        e.stopPropagation();
        unlock();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, shut]);
  if (!showing) return null;
  // The wall the door hangs in: it stays while the door swings, then clears.
  const wall = open.interpolate({ inputRange: [0, OPEN.swing + 0.1, 0.96, 1], outputRange: [1, 1, 0, 0] });
  return (
    <View testID="web.door" style={{ position: 'fixed' as never, top: 0, left: 0, right: 0, bottom: 0, zIndex: 10050 }} pointerEvents={opening ? 'none' : 'auto'}>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: p.dark ? '#050807' : '#14110D', opacity: opening ? (slides ? 0 : wall) : 1 }} />
      <LockView failed={false} canUnlock onUnlock={unlock} open={opening ? open : undefined} size={size} click />
    </View>
  );
}

/** Shuts the vault door in front of the web app. */
export const lockWeb = (): void => void window.dispatchEvent(new Event(DOOR_EVENT));

/** The side menu: every main page, search and a way to add an entry. */
function Sidebar({ slim, fx, setFx }: { slim: boolean; fx: boolean; setFx: (v: boolean) => void }) {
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
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, height: 38, paddingHorizontal: 12, borderRadius: 12, backgroundColor: on ? p.fill : hover === key ? p.card : 'transparent' }}
    >
      <Icon name={icon} size={20} color={on ? p.accent : p.sub} width={on ? 2.1 : 1.8} />
      <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: on ? '700' : '500', color: on ? p.text : p.sub }}>
        {label}
      </Text>
    </Pressable>
  );
  // A tablet's rail: the same pages as icons with a small name under each.
  const slimItem = (key: string, label: string, icon: IconName, on: boolean, onPress: () => void) => (
    <Pressable
      key={key}
      testID={`side.${key}`}
      accessibilityRole="link"
      accessibilityLabel={label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      onHoverIn={() => setHover(key)}
      onHoverOut={() => setHover((h) => (h === key ? '' : h))}
      style={{ alignItems: 'center', justifyContent: 'center', gap: 3, height: 56, borderRadius: 14, backgroundColor: on ? p.fill : hover === key ? p.card : 'transparent' }}
    >
      <Icon name={icon} size={22} color={on ? p.accent : p.sub} width={on ? 2.1 : 1.8} />
      <Text numberOfLines={1} style={{ fontSize: 10, fontWeight: on ? '700' : '500', color: on ? p.text : p.sub }}>
        {label}
      </Text>
    </Pressable>
  );
  const syncLine = !vault ? 'Not linked yet' : status?.needsLogin ? 'Sign in again' : status && !status.ok ? 'Sync needs a look' : status ? `Synced ${status.at.slice(11, 16)}` : 'Linked';
  const syncBad = !!vault && !!status && (!status.ok || !!status.needsLogin);
  const [session] = usePersisted<CloudSession | null>(settings, SESSION_KEY, null);
  const [doorOn] = usePersisted<boolean>(settings, DOOR_KEY, true);
  const env = useCloudEnv();
  const who = session?.name || session?.email || 'This browser';
  const leave = () => {
    if (!window.confirm('Sign out of Tijori?\n\nThis browser forgets your data. It stays safe in your family Tijori and on your phones.')) return;
    void signOutHere(env).catch(() => undefined);
  };
  const kbd = (k: string) => (
    <View style={{ minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: 6, borderWidth: 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: p.sub }}>{k}</Text>
    </View>
  );
  const small = (key: string, label: string, icon: IconName, onPress: () => void, danger = false) => (
    <Pressable
      key={key}
      testID={`side.${key}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={{
        flex: slim ? undefined : 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        height: slim ? 40 : 34,
        width: slim ? 48 : undefined,
        alignSelf: slim ? 'center' : undefined,
        borderRadius: 10,
        borderWidth: 1,
        borderColor: p.line,
      }}
    >
      <Icon name={icon} size={slim ? 18 : 15} color={danger ? p.neg : p.sub} />
      {slim ? null : <Text style={{ fontSize: 13, fontWeight: '600', color: danger ? p.neg : p.text }}>{label}</Text>}
    </Pressable>
  );
  if (slim) {
    return (
      <View testID="web.side" style={{ width: SLIM, paddingHorizontal: 8, paddingTop: 18, paddingBottom: 14, gap: 10, alignItems: 'stretch' }}>
        <Pressable onPress={() => go('/')} accessibilityRole="link" accessibilityLabel="Tijori, home" style={{ alignItems: 'center' }}>
          <BrandMark size={40} />
        </Pressable>
        <Pressable
          testID="side.add"
          accessibilityRole="button"
          accessibilityLabel="Add entry"
          onPress={() => router.push('/add-log')}
          style={{ alignSelf: 'center', width: 48, height: 48, borderRadius: 24, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center', marginTop: 4 }}
        >
          <Icon name="plus" size={22} color={p.onAccent} width={2.4} />
        </Pressable>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2 }} showsVerticalScrollIndicator={false}>
          {slimItem('search', 'Search', 'search', pathname === '/search', () => router.push('/search'))}
          {TABS.map((t) => slimItem(t.key, t.label, t.icon, pathname === t.href, () => go(t.href)))}
          <View style={{ height: 1, marginVertical: 6, marginHorizontal: 12, backgroundColor: p.line }} />
          {LINKS.map((l) => slimItem(l.key, l.label.replace(' wallet', ''), l.icon, pathname === l.href, () => router.push(l.href as never)))}
        </ScrollView>
        <Pressable
          testID="side.sync"
          accessibilityRole="link"
          accessibilityLabel={`Family sync, ${syncLine}`}
          onPress={() => router.push('/cloud')}
          style={{ alignSelf: 'center', width: 48, height: 48, borderRadius: 14, borderWidth: 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="cloud" size={20} color={syncBad ? p.neg : p.accent} />
        </Pressable>
        {doorOn ? small('lock', 'Lock', 'lock', lockWeb) : null}
        {small('signout', 'Sign out', 'logout', leave, true)}
      </View>
    );
  }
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
        <Text style={{ flex: 1, fontSize: 14, color: p.sub }}>Search or ask</Text>
        {kbd('/')}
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
        <View style={{ position: 'absolute', right: 10, minWidth: 20, height: 20, borderRadius: 6, backgroundColor: 'rgba(0,0,0,0.16)', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: p.onAccent }}>N</Text>
        </View>
      </Pressable>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 2 }} showsVerticalScrollIndicator={false}>
        {TABS.map((t) => item(t.key, t.label, t.icon, pathname === t.href, () => go(t.href)))}
        <Text style={{ marginTop: 14, marginBottom: 4, paddingHorizontal: 12, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase', color: p.sub }}>Quick</Text>
        {LINKS.map((l) => item(l.key, l.label, l.icon, pathname === l.href, () => router.push(l.href as never)))}
      </ScrollView>
      <Pressable
        testID="side.fx"
        accessibilityRole="switch"
        accessibilityState={{ checked: fx }}
        accessibilityLabel="Effects"
        onPress={() => setFx(!fx)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, height: 36 }}
      >
        <View style={{ width: 34, height: 20, borderRadius: 10, padding: 2, backgroundColor: fx ? p.accent : p.fill, alignItems: fx ? 'flex-end' : 'flex-start' }}>
          <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: fx ? p.onAccent : p.sub }} />
        </View>
        <Text style={{ fontSize: 13, color: p.sub }}>Effects</Text>
      </Pressable>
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
      {/* who is signed in here, and the two ways out: shut the door, or sign out */}
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 14, fontWeight: '800', color: p.onAccent }}>{who.slice(0, 1).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text testID="side.who" numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: p.text }}>
              {who}
            </Text>
            {session?.email && session.email !== who ? (
              <Text numberOfLines={1} style={{ fontSize: 11, color: p.sub }}>
                {session.email}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {doorOn ? small('lock', 'Lock', 'lock', lockWeb) : null}
          {small('signout', 'Sign out', 'logout', leave, true)}
        </View>
      </View>
    </View>
  );
}

/** The summary beside the page: what you have, this month, what is due and the latest entries. */
function Rail({ width }: { width: number }) {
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
    <ScrollView testID="web.rail" style={{ width, flexGrow: 0 }} contentContainerStyle={{ padding: 18, paddingTop: 24, gap: 10 }} showsVerticalScrollIndicator={false}>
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
