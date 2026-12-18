import { useTwoCol, useWide } from '../lib/web-frame';
import { PersonSwitch } from './person-switch';
import { Children, isValidElement, useEffect, useRef, useState, type ReactNode } from 'react';
import { emptyIcon } from '../lib/empty-icon';
import { useCurrentAppIcon, type AppIconId } from '../lib/app-icon';
import { MARKS } from '../lib/app-icon-art';
import { router, usePathname } from 'expo-router';
import { Animated, Dimensions, Image, Keyboard, KeyboardAvoidingView, TextInput as RNTextInput, Platform, Pressable, ScrollView, Switch, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { Text, TextInput } from './text';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { ICONS, tone, useTheme, type IconName, type Tone } from '../lib/theme';
import { EmptyArt, GlowBar, GrainTitle, HAS_FX, PageBackdrop } from './fx';
import { HAS_WEATHER, WeatherBackdrop, WeatherFront } from './weather';
import { useWeather } from '../lib/weather';
import { Enter, Fill, PressScale, SegmentThumb } from './motion';
import { requestMarkets } from '../lib/market-open';

/** Building blocks that reproduce the approved design: grouped 16pt-radius cards on a gray
 *  background, 34pt large titles, 32pt tinted icon tiles, 15/13 row text. */

export function Icon({ name, size = 18, color, width = 2 }: { name: IconName; size?: number; color: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
      <Path d={ICONS[name]} />
    </Svg>
  );
}

export function IconTile({ name, tint, size = 32 }: { name: IconName; tint: Tone; size?: number }) {
  const { p } = useTheme();
  const t = tone(p, tint);
  return (
    <View style={{ width: size, height: size, borderRadius: p.modern ? Math.round(size * 0.3) : size / 4, backgroundColor: p.modern ? p.fill : t.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={Math.round(size * 0.56)} color={p.modern ? p.text : t.fg} width={p.modern ? 1.9 : 2} />
    </View>
  );
}

/** Tijori's mark: the same safe as the launcher icon, in the icon theme the user picked. `icon` shows one theme instead. */
export function BrandMark({ size = 34, icon }: { size?: number; icon?: AppIconId }) {
  const current = useCurrentAppIcon();
  return <Image source={MARKS[icon ?? current]} accessibilityLabel="Tijori" style={{ width: size, height: size }} />;
}

/** A tab screen: a fixed header (Tijori mark, title, round action buttons) over scrolling content.
 *  Content runs under the floating tab bar, so the bottom padding clears it. */
export function Screen({ title, eyebrow, actions, children, testID, bottomInset = 100, footer }: { title?: string; eyebrow?: string; actions?: ReactNode; children: ReactNode; testID?: string; bottomInset?: number; footer?: ReactNode }) {
  const { p, design, hidden, setHidden } = useTheme();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardRoom();
  // The wide web app has the mark in its side menu.
  const wide = useWide();
  const two = useTwoCol();
  const { width, height } = useWindowDimensions();
  // The Christmas theme has weather behind every page: a ridge with a sleigh in a band under the header.
  const wintry = HAS_WEATHER && design === 'christmas';
  const weather = useWeather(wintry);
  const headerEnd = insets.top + 8 + (eyebrow ? 52 : 36) + 10;
  // The header answers the scroll: the mark tucks in a little and a hairline shows that content has gone under it.
  const scrollY = useRef(new Animated.Value(0)).current;
  const markScale = scrollY.interpolate({ inputRange: [0, 60], outputRange: [1, 0.86], extrapolate: 'clamp' });
  const lineOpacity = scrollY.interpolate({ inputRange: [0, 24], outputRange: [0, 1], extrapolate: 'clamp' });
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {p.modern && HAS_FX ? <PageBackdrop width={width} accent={p.accent} ink={p.text} /> : null}
      {wintry ? <WeatherBackdrop width={width} height={height} top={title ? headerEnd : insets.top} mode={weather} band={!!title} /> : null}
      {title ? (
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 10, minHeight: insets.top + 8 + 44 + 10, flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: p.modern ? 'transparent' : p.bg }}>
          {wide ? null : (
            <Pressable onPress={() => (pathname === '/' ? requestMarkets() : router.navigate('/'))} accessibilityRole="button" accessibilityLabel={pathname === '/' ? 'Markets' : 'Home'} hitSlop={8}>
              <Animated.View style={{ transform: [{ scale: markScale }] }}>
                <BrandMark size={36} />
              </Animated.View>
            </Pressable>
          )}
          <View style={{ flex: 1, minWidth: 0 }}>
            {eyebrow ? (
              <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: '600', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.3 }}>
                {eyebrow}
              </Text>
            ) : null}
            {p.modern && HAS_FX ? (
              <GrainTitle text={title} size={30} height={36} color={p.text} accent={p.accent} />
            ) : (
              <Text numberOfLines={1} adjustsFontSizeToFit style={{ fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.5, color: p.text }}>
                {title}
              </Text>
            )}
          </View>
          {/* The eye is on every page: one press hides every amount, wherever you are. Home has its own, among its buttons. */}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {pathname === '/' ? null : <CircleButton testID="screen.hide" icon={hidden ? 'eyeOff' : 'eye'} label={hidden ? 'Show amounts' : 'Hide amounts'} onPress={() => setHidden(!hidden)} />}
            {actions}
          </View>
        </View>
      ) : null}
      {wintry && title ? <View style={{ height: 72 }} /> : null}
      {title && !wintry ? <Animated.View pointerEvents="none" style={{ height: 1, marginTop: -1, backgroundColor: p.modern ? p.line : p.sep, opacity: lineOpacity }} /> : null}
      <AvoidKeyboard>
        <Animated.ScrollView
          testID={testID}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingTop: title ? 4 : insets.top + 14, paddingHorizontal: 16, paddingBottom: (wide ? 40 : bottomInset) + insets.bottom, gap: 12 }}
          {...kb.scrollProps}
          onScroll={Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], { useNativeDriver: Platform.OS !== 'web', listener: kb.scrollProps.onScroll as never })}
        >
          {title ? <PersonSwitch /> : null}
          {two ? <TwoColumns>{children}</TwoColumns> : children}
        </Animated.ScrollView>
        {footer}
      </AvoidKeyboard>
      {wintry ? <WeatherFront width={width} height={height} mode={weather} /> : null}
    </View>
  );
}

/**
 * A wide web page in two columns. Blocks flow down the first column, then the second, like a newspaper,
 * and no block is cut in two. A heading stays with the block under it.
 */
function TwoColumns({ children }: { children: ReactNode }) {
  const blocks: ReactNode[][] = [];
  let lead: ReactNode[] = [];
  for (const child of Children.toArray(children)) {
    const heading = isValidElement(child) && (child.type === SectionHeader || child.type === GroupLabel);
    if (heading) {
      lead.push(child);
      continue;
    }
    blocks.push([...lead, child]);
    lead = [];
  }
  if (lead.length) blocks.push(lead);
  return (
    <View style={{ display: 'block', columnCount: 2, columnGap: 16 } as never}>
      {blocks.map((b, i) => (
        // an empty block (a card that has nothing to say today) takes no room: see the rule in web-frame
        <View key={i} testID="col.block" style={{ breakInside: 'avoid', marginBottom: 12, gap: 12 } as never}>
          {b}
        </View>
      ))}
    </View>
  );
}

/**
 * Lifts what it holds above the keyboard, so the field you type in and the button under it stay in view.
 * On Android the app draws under the keyboard (edge to edge), so it pads there too. The web browser does this itself.
 */
export function AvoidKeyboard({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  if (Platform.OS === 'web') return <View style={[{ flex: 1 }, style]}>{children}</View>;
  return (
    <KeyboardAvoidingView behavior="padding" style={[{ flex: 1 }, style]}>
      {children}
    </KeyboardAvoidingView>
  );
}

/** A modal-style screen: nav row with Cancel/title/action, then content. */
/** Keeps the field you type in above the keyboard: scrolls it into view once AvoidKeyboard has made room
 *  and scrolls the focused input into the space left. Android (edge to edge) does not do it alone. */
export function useKeyboardRoom() {
  const scroll = useRef<{ scrollTo: (o: { y: number; animated?: boolean }) => void } | null>(null);
  const offset = useRef(0);
  const [room, setRoom] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', (e) => {
      const kb = e.endCoordinates.height;
      setRoom(kb);
      const input = RNTextInput.State.currentlyFocusedInput() as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
      // wait a frame so the padding is in place before scrolling
      setTimeout(() => {
        input?.measureInWindow?.((_x, y, _w, h) => {
          const visibleBottom = Dimensions.get('window').height - kb - 16;
          const over = y + h - visibleBottom;
          if (over > 0) scroll.current?.scrollTo({ y: offset.current + over + 24, animated: true });
        });
      }, 60);
    });
    const hide = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setRoom(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return {
    room,
    scrollProps: {
      ref: scroll as never,
      scrollEventThrottle: 16,
      onScroll: (e: { nativeEvent: { contentOffset: { y: number } } }) => {
        offset.current = e.nativeEvent.contentOffset.y;
      },
      keyboardShouldPersistTaps: 'handled' as const,
    },
  };
}

export function SheetScreen({
  title,
  left,
  right,
  children,
  testID,
  footer,
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  testID?: string;
  /** Stays at the bottom while the page scrolls: the one main action. */ footer?: ReactNode;
}) {
  const { p, design } = useTheme();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardRoom();
  const { width, height } = useWindowDimensions();
  const wintry = HAS_WEATHER && design === 'christmas';
  const weather = useWeather(wintry);
  const wide = useWide();
  // On a desktop a form is a dialog: Escape closes it, as it does everywhere else on a computer.
  useEffect(() => {
    if (!wide || Platform.OS !== 'web') return;
    const onKey = (e: { key: string }) => {
      if (e.key === 'Escape') router.canGoBack() ? router.back() : router.replace('/');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [wide]);
  if (wide) {
    return (
      <View style={{ flex: 1, backgroundColor: p.bg }}>
        <View style={{ flex: 1, backgroundColor: p.scrim, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
          <View
            testID="sheet.dialog"
            style={{ width: '100%', maxWidth: 580, maxHeight: '100%', flexShrink: 1, borderRadius: 24, overflow: 'hidden', backgroundColor: p.bg, borderWidth: 1, borderColor: p.line, boxShadow: '0 30px 70px -20px rgba(0,0,0,0.55)' }}
          >
            <View style={{ paddingHorizontal: 20, height: 58, flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: p.line }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 19, fontWeight: '700', letterSpacing: -0.2, color: p.text }}>
                {title}
              </Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {left}
                {right}
              </View>
            </View>
            <ScrollView testID={testID} style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 20, paddingBottom: 24, gap: 12 }} {...kb.scrollProps}>
              {children}
            </ScrollView>
            {footer ? <View style={{ paddingHorizontal: 20, paddingVertical: 14, gap: 8, borderTopWidth: 1, borderTopColor: p.line }}>{footer}</View> : null}
          </View>
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      {p.modern && HAS_FX ? <PageBackdrop width={width} accent={p.accent} ink={p.text} height={300} /> : null}
      {wintry ? <WeatherBackdrop width={width} height={height} top={insets.top + 50} mode={weather} band={false} /> : null}
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, height: insets.top + 50, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>{left}</View>
        {p.modern && HAS_FX ? <GrainTitle text={title} size={17} weight="700" color={p.text} accent={p.accent} hug /> : <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{title}</Text>}
        <View style={{ flex: 1, alignItems: 'flex-end' }}>{right}</View>
      </View>
      <AvoidKeyboard>
        <ScrollView testID={testID} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: footer ? 16 : insets.bottom + 32, gap: 12 }} {...kb.scrollProps}>
          {children}
        </ScrollView>
        {/* With the keyboard up the footer sits on it, so it needs no room for the home bar. */}
        {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: kb.room ? 10 : insets.bottom + 12, gap: 8, backgroundColor: p.bg, borderTopWidth: 0.5, borderTopColor: p.sep }}>{footer}</View> : null}
      </AvoidKeyboard>
    </View>
  );
}

export function NavLink({ label, onPress, testID, color, bold }: { label: string; onPress: () => void; testID?: string; color?: string; bold?: boolean }) {
  const { p } = useTheme();
  const wide = useWide();
  // A phone's nav bar has text links. A desktop dialog has buttons: the main action filled, the other one quiet.
  if (wide) {
    const danger = !!color && color === p.neg;
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        accessibilityRole="button"
        style={{ height: 36, paddingHorizontal: 16, borderRadius: 10, justifyContent: 'center', backgroundColor: bold && !danger ? p.accent : 'transparent', borderWidth: bold && !danger ? 0 : 1, borderColor: danger ? p.neg : p.line }}
      >
        <Text style={{ fontSize: 14, fontWeight: '700', color: danger ? p.neg : bold ? p.onAccent : p.text }}>{label}</Text>
      </Pressable>
    );
  }
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ fontSize: 17, color: color ?? p.link, fontWeight: bold ? '600' : '400' }}>{label}</Text>
    </Pressable>
  );
}

export function CircleButton({ icon, onPress, label, testID }: { icon: IconName; onPress: () => void; label: string; testID?: string }) {
  const { p } = useTheme();
  if (p.modern) {
    const solid = icon === 'plus';
    return (
      <PressScale
        testID={testID}
        accessibilityLabel={label}
        onPress={onPress}
        scaleTo={0.92}
        style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: solid ? p.text : p.card, borderWidth: solid ? 0 : 1, borderColor: p.line, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name={icon} size={20} color={solid ? p.bg : p.text} width={solid ? 2.4 : 2} />
      </PressScale>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] })}
    >
      <Icon name={icon} size={20} color={p.link} width={2.3} />
    </Pressable>
  );
}

/** A card of content. Give `onPress` to make the whole card tappable (it dims a touch while held, like a row). */
export function Card({ children, style, testID, onPress }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string; onPress?: () => void }) {
  const { p } = useTheme();
  const cardStyle = p.modern ? { backgroundColor: p.card, borderWidth: 1, borderColor: p.line, borderRadius: p.radius } : { backgroundColor: p.card, borderRadius: 16 };
  const shell = { borderRadius: p.modern ? p.radius : 16, overflow: 'hidden' as const };
  if (onPress) {
    return (
      <Pressable testID={testID} accessibilityRole="button" onPress={onPress} style={({ pressed }) => [shell, cardStyle, { opacity: pressed ? 0.7 : 1 }, style]}>
        {children}
      </Pressable>
    );
  }
  if (p.modern) {
    return (
      <Enter testID={testID} style={[shell, cardStyle, style]}>
        {children}
      </Enter>
    );
  }
  return (
    <View testID={testID} style={[shell, cardStyle, style]}>
      {children}
    </View>
  );
}

/** Uppercase 13pt group label above a card. */
export function GroupLabel({ children, color }: { children: string; color?: string }) {
  const { p } = useTheme();
  if (p.modern) return <Text style={{ marginTop: 6, marginHorizontal: 4, fontSize: 16, fontWeight: '800', letterSpacing: -0.3, color: color ?? p.text }}>{children}</Text>;
  return <Text style={{ marginTop: 4, marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: color ?? p.sub, textTransform: 'uppercase' }}>{children}</Text>;
}

/** 20pt section heading with an optional "See all" link. */
export function SectionHeader({ title, onSeeAll, testID }: { title: string; onSeeAll?: () => void; testID?: string }) {
  const { p } = useTheme();
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingHorizontal: 4, marginTop: 4 }}>
      <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{title}</Text>
      {onSeeAll ? (
        <Pressable testID={testID} onPress={onSeeAll} hitSlop={8}>
          <Text style={{ fontSize: 15, fontWeight: p.modern ? '600' : '400', color: p.link }}>See all</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** One list row: tinted icon tile, title over meta, trailing value. Hairline between rows. */
export function Row({
  icon,
  iconTone,
  leading,
  title,
  meta,
  metaColor,
  value,
  valueColor,
  subValue,
  chevron,
  onPress,
  onLongPress,
  last,
  testID,
  trailing,
}: {
  icon?: IconName;
  iconTone?: Tone;
  leading?: ReactNode;
  title: string;
  meta?: string;
  metaColor?: string;
  value?: string;
  valueColor?: string;
  /** A small second line under the value, such as the balance after this entry. */
  subValue?: string;
  chevron?: boolean;
  onPress?: () => void;
  /** Hold the row: for a second action such as Duplicate. */
  onLongPress?: () => void;
  last?: boolean;
  testID?: string;
  trailing?: ReactNode;
}) {
  const { p } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 44 }}>
      {leading ?? (icon ? <IconTile name={icon} tint={iconTone ?? 'gray'} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '500', color: p.text }}>
          {title}
        </Text>
        {meta ? (
          <Text numberOfLines={1} style={{ fontSize: 13, color: metaColor ?? p.sub }}>
            {meta}
          </Text>
        ) : null}
      </View>
      {value && subValue ? (
        <View style={{ alignItems: 'flex-end' }}>
          <Text style={{ fontSize: 15, fontWeight: '500', color: valueColor ?? p.text }}>{value}</Text>
          <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub2, fontVariant: ['tabular-nums'] }}>
            {subValue}
          </Text>
        </View>
      ) : value ? (
        <Text style={{ fontSize: 15, fontWeight: '500', color: valueColor ?? p.text }}>{value}</Text>
      ) : null}
      {trailing}
      {chevron ? <Icon name="chevron" size={14} color={p.chev} width={2.4} /> : null}
    </View>
  );
  const sep = last ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: leading || icon ? 60 : 16 }} />;
  return (
    <View>
      {onPress ? (
        <Pressable testID={testID} onPress={onPress} {...(onLongPress ? { onLongPress, delayLongPress: 400 } : {})} style={({ pressed }) => ({ backgroundColor: pressed ? p.fill : 'transparent' })}>
          {body}
        </Pressable>
      ) : (
        <View testID={testID}>{body}</View>
      )}
      {sep}
    </View>
  );
}

/** Settings-style row: label left, value or switch right. */
export function SettingRow({
  label,
  hint,
  value,
  switchValue,
  onSwitch,
  onPress,
  last,
  testID,
  icon,
  iconTone,
  danger,
}: {
  label: string;
  hint?: string;
  value?: string;
  switchValue?: boolean;
  onSwitch?: (v: boolean) => void;
  onPress?: () => void;
  last?: boolean;
  testID?: string;
  icon?: IconName;
  iconTone?: Tone;
  danger?: boolean;
}) {
  const { p } = useTheme();
  const body = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: hint ? 56 : 44, paddingVertical: 8 }}>
      {icon ? <IconTile name={icon} tint={iconTone ?? 'gray'} size={30} /> : null}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 15, color: danger ? p.neg : p.text }}>{label}</Text>
        {hint ? <Text style={{ fontSize: 12, color: p.sub, marginTop: 1 }}>{hint}</Text> : null}
      </View>
      {value ? <Text style={{ fontSize: 15, color: p.sub }}>{value}</Text> : null}
      {onSwitch ? <Switch testID={testID} value={!!switchValue} onValueChange={onSwitch} trackColor={{ false: p.off, true: p.on }} thumbColor="#FFFFFF" ios_backgroundColor={p.off} /> : null}
      {onPress ? <Icon name="chevron" size={14} color={p.chev} width={2.4} /> : null}
    </View>
  );
  return (
    <View>
      {onPress ? (
        <Pressable testID={testID} onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? p.fill : 'transparent' })}>
          {body}
        </Pressable>
      ) : (
        body
      )}
      {last ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: icon ? 58 : 16 }} />}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, testID }: { options: { key: T; label: string }[]; value: T; onChange: (v: T) => void; testID?: string }) {
  const { p } = useTheme();
  const [w, setW] = useState(0);
  if (p.modern) {
    const index = Math.max(
      0,
      options.findIndex((o) => o.key === value),
    );
    return (
      <View testID={testID} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: p.fill }}>
        <SegmentThumb index={index} count={options.length} width={w} inset={3} radius={9} color={p.text} />
        {options.map((o) => {
          const on = o.key === value;
          return (
            <Pressable key={o.key} testID={testID ? `${testID}.${o.key}` : undefined} onPress={() => onChange(o.key)} style={{ flex: 1, height: 34, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 13, fontWeight: '700', color: on ? p.bg : p.sub }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </View>
    );
  }
  return (
    <View testID={testID} style={{ flexDirection: 'row', padding: 2, borderRadius: 9, backgroundColor: p.fill }}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable
            key={o.key}
            testID={testID ? `${testID}.${o.key}` : undefined}
            onPress={() => onChange(o.key)}
            style={{
              flex: 1,
              height: 30,
              borderRadius: 7,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: on ? p.segOn : 'transparent',
              shadowColor: '#000',
              shadowOpacity: on ? 0.12 : 0,
              shadowRadius: 3,
              shadowOffset: { width: 0, height: 1 },
              elevation: on ? 1 : 0,
            }}
          >
            <Text style={{ fontSize: 13, fontWeight: '600', color: p.text }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pill({ label, dot, onPress, testID }: { label: string; dot?: string; onPress?: () => void; testID?: string }) {
  const { p } = useTheme();
  if (p.modern) {
    return (
      <PressScale
        testID={testID}
        onPress={onPress}
        scaleTo={0.94}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          paddingVertical: 7,
          paddingHorizontal: 13,
          borderRadius: 17,
          backgroundColor: p.card,
          borderWidth: 1,
          borderColor: p.line,
          alignSelf: 'flex-start',
        }}
      >
        {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
        <Text style={{ fontSize: 13, fontWeight: '600', color: p.text }}>{label}</Text>
      </PressScale>
    );
  }
  return (
    <Pressable testID={testID} onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 12, borderRadius: 14, backgroundColor: p.card, alignSelf: 'flex-start' }}>
      {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot }} /> : null}
      <Text style={{ fontSize: 13, fontWeight: '500', color: p.text }}>{label}</Text>
    </Pressable>
  );
}

export function PrimaryButton({ label, onPress, testID, disabled, tone: t = 'accent' }: { label: string; onPress: () => void; testID?: string; disabled?: boolean; tone?: 'accent' | 'plain' }) {
  const { p } = useTheme();
  const plain = t === 'plain';
  if (p.modern) {
    return (
      <PressScale
        testID={testID}
        disabled={disabled}
        onPress={onPress}
        scaleTo={0.97}
        style={{ height: 52, borderRadius: 16, backgroundColor: plain ? p.card : p.accent, borderWidth: plain ? 1 : 0, borderColor: p.line, opacity: disabled ? 0.4 : 1, alignItems: 'center', justifyContent: 'center' }}
      >
        <Text style={{ fontSize: 17, fontWeight: '700', color: plain ? p.text : p.onAccent }}>{label}</Text>
      </PressScale>
    );
  }
  return (
    <Pressable
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 50,
        borderRadius: 14,
        backgroundColor: plain ? p.card : '#0A66D6',
        opacity: disabled ? 0.4 : 1,
        alignItems: 'center',
        justifyContent: 'center',
        transform: [{ scale: pressed ? 0.98 : 1 }],
      })}
    >
      <Text style={{ fontSize: 17, fontWeight: '600', color: plain ? p.accent : '#FFFFFF' }}>{label}</Text>
    </Pressable>
  );
}

export function Toast({ label, action, onAction, actionTestID }: { label: string; action: string; onAction: () => void; actionTestID?: string }) {
  const { p } = useTheme();
  return (
    <View
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        bottom: 96,
        height: 48,
        borderRadius: 14,
        backgroundColor: p.toastBg,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        paddingLeft: 16,
        paddingRight: 8,
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 8 },
        elevation: 6,
      }}
    >
      <Text style={{ fontSize: 15, fontWeight: '500', color: p.toastFg }}>{label}</Text>
      <Pressable testID={actionTestID} onPress={onAction} style={{ height: 36, paddingHorizontal: 14, justifyContent: 'center' }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: p.toastLink }}>{action}</Text>
      </Pressable>
    </View>
  );
}

export function Empty({ title, body, testID, icon }: { title: string; body?: string; testID?: string; /** Defaults to one picked from the title. */ icon?: IconName }) {
  const { p } = useTheme();
  const art = p.modern && HAS_FX;
  return (
    <View testID={testID} style={{ alignItems: 'center', paddingVertical: 40, gap: 6 }}>
      <View style={{ width: 72, height: 72, marginBottom: 6, alignItems: 'center', justifyContent: 'center' }}>
        {art ? (
          <View style={{ position: 'absolute' }}>
            <EmptyArt color={p.sub} accent={p.accent} />
          </View>
        ) : (
          <View style={{ position: 'absolute', width: 72, height: 72, borderRadius: 36, borderWidth: 1.5, borderColor: p.line, borderStyle: 'dashed' }} />
        )}
        <View style={{ width: art ? 34 : 48, height: art ? 34 : 48, borderRadius: 24, backgroundColor: art ? p.card : p.fill, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon ?? emptyIcon(title)} size={art ? 18 : 24} color={p.accent} />
        </View>
      </View>
      <Text style={{ fontSize: 17, fontWeight: '600', color: p.text, textAlign: 'center' }}>{title}</Text>
      {body ? <Text style={{ fontSize: 15, lineHeight: 20, color: p.sub, textAlign: 'center', maxWidth: 280 }}>{body}</Text> : null}
    </View>
  );
}

/** A filter chip: filled with the accent when chosen. */
export function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const { p } = useTheme();
  return (
    <PressScale
      testID={testID}
      onPress={onPress}
      scaleTo={0.94}
      style={{ height: 34, paddingHorizontal: 14, borderRadius: 17, justifyContent: 'center', backgroundColor: on ? p.accent : p.card, borderWidth: p.modern ? 1 : 0, borderColor: on ? p.accent : p.line }}
    >
      <Text style={{ fontSize: 14, fontWeight: on ? '700' : '500', color: on ? p.onAccent : p.text }}>{label}</Text>
    </PressScale>
  );
}

/** Thin progress bar, capped at 100%. */
export function Bar({ pct, color, track }: { pct: number; color: string; track?: string | undefined }) {
  const { p } = useTheme();
  if (p.modern && HAS_FX) return <GlowBar pct={Math.max(2, pct)} color={color} track={track ?? p.track} />;
  if (p.modern) {
    return (
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(pct, 100) }} style={{ height: 8, borderRadius: 4, backgroundColor: track ?? p.track, overflow: 'hidden' }}>
        <Fill pct={Math.max(2, Math.min(pct, 100))} color={color} radius={4} />
      </View>
    );
  }
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(pct, 100) }} style={{ height: 6, borderRadius: 3, backgroundColor: track ?? p.track, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(pct, 100))}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

/** Hides the browser's focus box on text fields in the web build; native has none. */
export const noOutline: TextStyle = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : {};
