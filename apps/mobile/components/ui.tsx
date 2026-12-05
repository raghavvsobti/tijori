import type { ReactNode } from 'react';
import { Platform, Pressable, ScrollView, Switch, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { ICONS, tone, useTheme, type IconName, type Tone } from '../lib/theme';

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
    <View style={{ width: size, height: size, borderRadius: size / 4, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={Math.round(size * 0.56)} color={t.fg} />
    </View>
  );
}

/** A scrolling screen with the design's large title header and optional round header buttons. */
export function Screen({
  title,
  eyebrow,
  actions,
  children,
  testID,
  bottomInset = 100,
  footer,
}: {
  title?: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  testID?: string;
  bottomInset?: number;
  footer?: ReactNode;
}) {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <ScrollView
        testID={testID}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingHorizontal: 16, paddingBottom: bottomInset, gap: 12 }}
      >
        {title ? (
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
            <View style={{ gap: 2, flex: 1 }}>
              {eyebrow ? (
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.2 }}>{eyebrow}</Text>
              ) : null}
              <Text style={{ fontSize: 34, lineHeight: 41, fontWeight: '700', letterSpacing: -0.4, color: p.text }}>{title}</Text>
            </View>
            {actions ? <View style={{ flexDirection: 'row', gap: 8 }}>{actions}</View> : null}
          </View>
        ) : null}
        {children}
      </ScrollView>
      {footer}
    </View>
  );
}

/** A modal-style screen: nav row with Cancel/title/action, then content. */
export function SheetScreen({
  title,
  left,
  right,
  children,
  testID,
}: {
  title: string;
  left?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16, height: insets.top + 50, flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ flex: 1, alignItems: 'flex-start' }}>{left}</View>
        <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{title}</Text>
        <View style={{ flex: 1, alignItems: 'flex-end' }}>{right}</View>
      </View>
      <ScrollView testID={testID} style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 32, gap: 12 }} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </View>
  );
}

export function NavLink({ label, onPress, testID, color, bold }: { label: string; onPress: () => void; testID?: string; color?: string; bold?: boolean }) {
  const { p } = useTheme();
  return (
    <Pressable testID={testID} onPress={onPress} hitSlop={10} style={{ minHeight: 44, justifyContent: 'center' }}>
      <Text style={{ fontSize: 17, color: color ?? p.accent, fontWeight: bold ? '600' : '400' }}>{label}</Text>
    </Pressable>
  );
}

export function CircleButton({ icon, onPress, label, testID }: { icon: IconName; onPress: () => void; label: string; testID?: string }) {
  const { p } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: p.fill, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.95 : 1 }] })}
    >
      <Icon name={icon} size={20} color={p.accent} width={2.3} />
    </Pressable>
  );
}

export function Card({ children, style, testID }: { children: ReactNode; style?: StyleProp<ViewStyle>; testID?: string }) {
  const { p } = useTheme();
  return (
    <View testID={testID} style={[{ backgroundColor: p.card, borderRadius: 16, overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

/** Uppercase 13pt group label above a card. */
export function GroupLabel({ children, color }: { children: string; color?: string }) {
  const { p } = useTheme();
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
          <Text style={{ fontSize: 15, color: p.accent }}>See all</Text>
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
  chevron,
  onPress,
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
  chevron?: boolean;
  onPress?: () => void;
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
      {value ? <Text style={{ fontSize: 15, fontWeight: '500', color: valueColor ?? p.text }}>{value}</Text> : null}
      {trailing}
      {chevron ? <Icon name="chevron" size={14} color={p.chev} width={2.4} /> : null}
    </View>
  );
  const sep = last ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: leading || icon ? 60 : 16 }} />;
  return (
    <View>
      {onPress ? (
        <Pressable testID={testID} onPress={onPress} style={({ pressed }) => ({ backgroundColor: pressed ? p.fill : 'transparent' })}>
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
      {onSwitch ? (
        <Switch
          testID={testID}
          value={!!switchValue}
          onValueChange={onSwitch}
          trackColor={{ false: p.off, true: p.on }}
          thumbColor="#FFFFFF"
          ios_backgroundColor={p.off}
        />
      ) : null}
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

export function Empty({ title, body, testID }: { title: string; body?: string; testID?: string }) {
  const { p } = useTheme();
  return (
    <View testID={testID} style={{ alignItems: 'center', paddingVertical: 48, gap: 6 }}>
      <Text style={{ fontSize: 17, fontWeight: '600', color: p.text }}>{title}</Text>
      {body ? <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center', maxWidth: 280 }}>{body}</Text> : null}
    </View>
  );
}

/** Thin progress bar, capped at 100%. */
export function Bar({ pct, color }: { pct: number; color: string }) {
  const { p } = useTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.min(pct, 100) }} style={{ height: 6, borderRadius: 3, backgroundColor: p.track, overflow: 'hidden' }}>
      <View style={{ width: `${Math.max(2, Math.min(pct, 100))}%`, height: '100%', borderRadius: 3, backgroundColor: color }} />
    </View>
  );
}

/** Hides the browser's focus box on text fields in the web build; native has none. */
export const noOutline: TextStyle = Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as unknown as TextStyle) : {};
