import { useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../../components/text';
import { ActionTile, ActivityRow, Avatar, GroupBadge } from '../../components/split/parts';
import { Card, Empty, GroupLabel, NavLink, PrimaryButton, Row, SheetScreen } from '../../components/ui';
import { todayIso } from '../../lib/plans';
import { byDay, friendBalance, moneyList, reminderText } from '../../lib/split/present';
import { shareText } from '../../lib/split/share';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

/** One friend: what is between you, every bill with them, and the three things you do next: add a bill, remind, settle up. */
export default function FriendScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const friend = s.friends.find((f) => f.id === id);
  const [note, setNote] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  if (!friend) {
    return (
      <SheetScreen testID="friend.screen" title="Friend" left={<NavLink testID="friend.close" label="Close" onPress={close} />}>
        <Card>
          <Empty testID="friend.missing" title="Friend not found" body="They may have been removed." />
        </Card>
      </SheetScreen>
    );
  }

  const b = friendBalance(friend.balances);
  const color = b.kind === 'owed' ? p.pos : b.kind === 'owe' ? p.neg : p.sub;
  const items = s.friendActivity(friend.id);
  const days = byDay(items, todayIso());
  const lastLent = items.find((a) => a.kind === 'expense' && a.yourEffect > 0);
  const owed = friend.balances.filter((m) => m.minor > 0);
  const owe = friend.balances.filter((m) => m.minor < 0);
  const groups = friend.groupIds.map((gid) => s.group(gid)).filter((g): g is NonNullable<typeof g> => !!g);
  const settle = (currency: string) => router.push({ pathname: '/split/settle', params: { friendId: friend.id, currency } });

  const remind = async () => {
    const copied = await shareText(reminderText(friend.name, friend.balances, lastLent?.title));
    if (copied) setNote('Copied. Paste it in a chat.');
  };

  return (
    <SheetScreen
      testID="friend.screen"
      title={friend.name}
      left={<NavLink testID="friend.close" label="Close" onPress={close} />}
      right={<NavLink testID="friend.edit" label="Edit" onPress={() => router.push({ pathname: '/split/add-friend', params: { id: friend.id } })} />}
    >
      <View style={{ alignItems: 'center', gap: 6, paddingVertical: 8 }}>
        <Avatar name={friend.name} emoji={friend.emoji} size={76} />
        <Text testID="friend.balance" style={{ fontSize: 20, fontWeight: '700', color, textAlign: 'center' }}>
          {b.kind === 'settled'
            ? `You and ${friend.name} are settled up`
            : b.kind === 'owed'
              ? `${friend.name} owes you ${moneyList(owed)}`
              : b.kind === 'owe'
                ? `You owe ${friend.name} ${moneyList(owe.map((m) => ({ ...m, minor: -m.minor })))}`
                : b.text}
        </Text>
        <Text style={{ fontSize: 13, color: p.sub }}>{friend.joined ? 'On Tijori' : 'Not on Tijori yet'}</Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <ActionTile testID="friend.add-bill" icon="plus" label="Add bill" onPress={() => router.push({ pathname: '/split/expense', params: { friendId: friend.id } })} />
        <ActionTile testID="friend.remind" icon="message" label="Remind" onPress={() => void remind()} />
        <ActionTile testID="friend.settle" icon="check" label="Settle up" onPress={() => settle(friend.balances[0]?.currency ?? 'AED')} />
      </View>
      {note ? (
        <Text testID="friend.note" style={{ textAlign: 'center', fontSize: 13, color: p.pos }}>
          {note}
        </Text>
      ) : null}

      {friend.balances.length > 1 ? (
        <Card>
          {friend.balances.map((m, i) => (
            <Row
              key={m.currency}
              testID={`friend.settle.${m.currency}`}
              icon="cash"
              iconTone={m.minor > 0 ? 'green' : 'orange'}
              title={m.minor > 0 ? `${friend.name} owes you` : `You owe ${friend.name}`}
              value={moneyList([{ ...m, minor: Math.abs(m.minor) }])}
              valueColor={m.minor > 0 ? p.pos : p.neg}
              chevron
              onPress={() => settle(m.currency)}
              last={i === friend.balances.length - 1}
            />
          ))}
        </Card>
      ) : null}

      {friend.joined ? null : (
        <Card testID="friend.invite" onPress={() => router.push({ pathname: '/split/invite', params: { friendId: friend.id } })} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={friend.name} emoji={friend.emoji} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Invite {friend.name} to Tijori</Text>
            <Text style={{ fontSize: 13, color: p.sub }}>They get a link and see the same bills, live.</Text>
          </View>
          <Text style={{ fontSize: 15, fontWeight: '700', color: p.link }}>Invite</Text>
        </Card>
      )}

      {groups.length ? (
        <>
          <GroupLabel>Shared groups</GroupLabel>
          <Card>
            {groups.map((g, i) => (
              <Row
                key={g.id}
                testID={`friend.group.${g.name}`}
                leading={<GroupBadge group={g} size={32} />}
                title={g.name}
                meta={`${g.members.filter((m) => !m.removed).length} people`}
                chevron
                onPress={() => router.push({ pathname: '/split/group', params: { id: g.id } })}
                last={i === groups.length - 1}
              />
            ))}
          </Card>
        </>
      ) : null}

      <GroupLabel>{`Bills with ${friend.name}`}</GroupLabel>
      {days.length === 0 ? (
        <Card>
          <Empty testID="friend.empty" icon="split" title="No bills yet" body={`Add one and it shows here. You can split a coffee in 3 taps.`} />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="friend.empty.add" label="Add a bill" onPress={() => router.push({ pathname: '/split/expense', params: { friendId: friend.id } })} />
          </View>
        </Card>
      ) : (
        days.map((d) => (
          <View key={d.label} style={{ gap: 6 }}>
            <Text style={{ marginHorizontal: 4, fontSize: 13, fontWeight: '600', color: p.sub }}>{d.label}</Text>
            <Card>
              {d.items.map((a, i) => (
                <ActivityRow
                  key={`${a.kind}${a.id}`}
                  testID={`friend.activity.${a.id}`}
                  item={a}
                  showGroup
                  last={i === d.items.length - 1}
                  onPress={() => (a.kind === 'expense' ? router.push({ pathname: '/split/expense', params: { groupId: a.groupId, id: a.id } }) : router.push({ pathname: '/split/group', params: { id: a.groupId } }))}
                />
              ))}
            </Card>
          </View>
        ))
      )}
    </SheetScreen>
  );
}
