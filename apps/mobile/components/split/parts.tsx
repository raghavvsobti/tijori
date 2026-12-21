import { Pressable, View } from 'react-native';
import { formatMoney } from '@tijori/core';
import { Text } from '../text';
import { Icon, IconTile } from '../ui';
import { categoryLook, tone, useTheme } from '../../lib/theme';
import { avatarTone, groupLook, initials, expenseSub, type BalanceKind } from '../../lib/split/present';
import type { SyncState } from '../../lib/split/use-split';
import type { ActivityItem, GroupView } from '../../lib/split/views';

/** Small pieces shared by the SplitMoney screens. */

/** A person: their emoji, or their initials, in a coloured circle. */
export function Avatar({ name, emoji, size = 40, ring }: { name: string; emoji?: string | undefined; size?: number; ring?: string }) {
  const { p } = useTheme();
  const t = tone(p, avatarTone(name));
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center', borderWidth: ring ? 2 : 0, borderColor: ring }}>
      {emoji ? <Text style={{ fontSize: size * 0.5 }}>{emoji}</Text> : <Text style={{ fontSize: Math.max(11, size * 0.36), fontWeight: '700', color: t.fg }}>{initials(name)}</Text>}
    </View>
  );
}

/** Overlapping avatars, with "+2" when there are more than `max`. */
export function AvatarStack({ people, max = 4, size = 26 }: { people: { name: string; emoji?: string | undefined }[]; max?: number; size?: number }) {
  const { p } = useTheme();
  const shown = people.slice(0, max);
  const more = people.length - shown.length;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {shown.map((x, i) => (
        <View key={`${x.name}${i}`} style={{ marginLeft: i === 0 ? 0 : -size * 0.3 }}>
          <Avatar name={x.name} emoji={x.emoji} size={size} ring={p.card} />
        </View>
      ))}
      {more > 0 ? (
        <View style={{ marginLeft: -size * 0.3, minWidth: size, height: size, paddingHorizontal: 5, borderRadius: size / 2, backgroundColor: p.fill, borderWidth: 2, borderColor: p.card, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 11, fontWeight: '700', color: p.sub }}>+{more}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** A group's picture: its emoji, or an icon for its type. */
export function GroupBadge({ group, size = 40 }: { group: Pick<GroupView, 'type' | 'emoji'>; size?: number }) {
  const { p } = useTheme();
  const look = groupLook(group.type);
  const t = tone(p, look.tone);
  if (group.emoji) {
    return (
      <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: t.tint, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: size * 0.5 }}>{group.emoji}</Text>
      </View>
    );
  }
  return <IconTile name={look.icon} tint={look.tone} size={size} />;
}

/** The colour of a balance: green when you are owed, red when you owe, quiet when settled. */
export function useBalanceColor(kind: BalanceKind): string {
  const { p } = useTheme();
  return kind === 'owed' ? p.pos : kind === 'owe' ? p.neg : kind === 'mixed' ? p.text : p.sub;
}

/** Where the data lives, and whether it is in sync. Tap for a retry or to sign in. */
export function SyncChip({ state, pending, onPress, light }: { state: SyncState; pending: number; onPress?: () => void; light?: { text: string; sub: string } }) {
  const { p } = useTheme();
  const label = state === 'local' ? 'On this phone' : state === 'syncing' ? 'Syncing' : state === 'error' ? 'Sync problem. Retry' : pending > 0 ? `${pending} waiting` : 'Synced';
  const color = light ? light.text : state === 'error' ? p.neg : state === 'ok' && pending === 0 ? p.pos : p.sub;
  const dot = state === 'error' ? p.neg : state === 'ok' ? p.pos : state === 'syncing' ? p.accent : p.sub;
  return (
    <Pressable
      testID="split.sync"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: light ? 'rgba(255,255,255,0.14)' : p.fill }}
    >
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: dot }} />
      <Text style={{ fontSize: 12, fontWeight: '700', color }}>{label}</Text>
    </Pressable>
  );
}

/** A small tag for a row that is only on this phone so far. */
export function PhoneBadge() {
  const { p } = useTheme();
  return (
    <View style={{ paddingHorizontal: 7, height: 18, borderRadius: 9, backgroundColor: p.fill, justifyContent: 'center' }}>
      <Text style={{ fontSize: 10, fontWeight: '700', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.3 }}>On this phone</Text>
    </View>
  );
}

/** One bill or payment in a list. */
export function ActivityRow({ item, onPress, last, showGroup, testID }: { item: ActivityItem; onPress?: () => void; last?: boolean; showGroup?: boolean; testID?: string }) {
  const { p } = useTheme();
  const look = item.kind === 'payment' ? { icon: 'check' as const, tone: 'green' as const } : categoryLook(item.categoryId);
  const amount = formatMoney({ minor: item.totalMinor, currency: item.currency });
  const effect = item.yourEffect === 0 ? p.sub : (item.kind === 'payment' ? item.yourEffect > 0 : item.yourEffect > 0) ? p.pos : p.neg;
  const group = showGroup && item.groupKind === 'group' ? item.groupName : null;
  const meta = item.pending ? (group ?? '') : [group, item.kind === 'payment' ? 'Payment' : `${item.byName === 'You' ? 'You' : item.byName} added`].filter(Boolean).join(' · ');
  return (
    <View>
      <Pressable
        testID={testID}
        accessibilityRole="button"
        onPress={onPress}
        disabled={!onPress}
        style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 16, minHeight: 56, backgroundColor: pressed ? p.fill : 'transparent' })}
      >
        <IconTile name={look.icon} tint={look.tone} />
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: '500', color: p.text }}>
            {item.title}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {meta ? (
              <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 12, color: p.sub }}>
                {meta}
              </Text>
            ) : null}
            {item.pending ? <PhoneBadge /> : null}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: p.text, fontVariant: ['tabular-nums'] }}>{amount}</Text>
          <Text style={{ fontSize: 12, fontWeight: '600', color: effect }}>{expenseSub(item)}</Text>
        </View>
      </Pressable>
      {last ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: 60 }} />}
    </View>
  );
}

/** A big, quiet "label over number" used for the totals. */
export function Stat({ label, value, color, align = 'left', testID }: { label: string; value: string; color: string; align?: 'left' | 'right'; testID?: string }) {
  const { p } = useTheme();
  return (
    <View style={{ flex: 1, gap: 2, alignItems: align === 'left' ? 'flex-start' : 'flex-end' }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.3 }}>{label}</Text>
      <Text testID={testID} numberOfLines={2} style={{ fontSize: 18, fontWeight: '700', color }}>
        {value}
      </Text>
    </View>
  );
}

/** A round action under a hero card: icon over a short label. */
export function ActionTile({ icon, label, onPress, testID }: { icon: Parameters<typeof Icon>[0]['name']; label: string; onPress: () => void; testID: string }) {
  const { p } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flex: 1, alignItems: 'center', gap: 6, paddingVertical: 12, borderRadius: p.modern ? p.radius : 16, backgroundColor: pressed ? p.fill : p.card, borderWidth: p.modern ? 1 : 0, borderColor: p.line })}
    >
      <Icon name={icon} size={22} color={p.modern ? p.text : p.accent} width={1.9} />
      <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '700', color: p.text }}>
        {label}
      </Text>
    </Pressable>
  );
}
