import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Text } from '../../components/text';
import { HeroCard, heroInk } from '../../components/hero';
import { RollingText } from '../../components/fx';
import { ActionTile, ActivityRow, Avatar, AvatarStack, GroupBadge, PhoneBadge, Stat, SyncChip } from '../../components/split/parts';
import { Card, CircleButton, Empty, GroupLabel, Icon, NavLink, PrimaryButton, Segmented, SheetScreen } from '../../components/ui';
import { formatMoney } from '@tijori/core';
import { todayIso } from '../../lib/plans';
import { friendBalance, groupBalance, moneyList } from '../../lib/split/present';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

type Tab = 'friends' | 'groups' | 'activity';

/** SplitMoney home: what you are owed and owe, your friends, your groups and the latest bills. */
export default function SplitHome() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const [tab, setTab] = useState<Tab>('friends');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const ink = heroInk(p);
  const net = s.totals.net;
  const lead = net.find((m) => m.minor !== 0);
  const today = todayIso();
  const empty = s.friends.length === 0 && s.groups.length === 0;
  const onChip = () => {
    if (s.syncState === 'local') router.push('/cloud');
    else void s.syncNow();
  };

  return (
    <SheetScreen
      testID="split.screen"
      title="SplitMoney"
      left={<NavLink testID="split.close" label="Close" onPress={close} />}
      right={<CircleButton testID="split.add-bill" icon="plus" label="Add a bill" onPress={() => router.push('/split/expense')} />}
    >
      <HeroCard testID="split.hero" style={{ padding: 18, gap: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ fontSize: 13, fontWeight: '700', color: ink.sub, textTransform: 'uppercase', letterSpacing: 0.4 }}>Overall</Text>
          <SyncChip state={s.syncState} pending={s.pending} onPress={onChip} {...(p.modern ? { light: { text: ink.text, sub: ink.sub } } : {})} />
        </View>
        {lead ? (
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 15, color: ink.sub }}>{lead.minor > 0 ? 'Friends owe you' : 'You owe friends'}</Text>
            <RollingText testID="split.net" text={formatMoney({ minor: Math.abs(lead.minor), currency: lead.currency })} style={{ fontSize: 40, fontWeight: '700', letterSpacing: -0.8, color: ink.text }} />
            {net.length > 1 ? (
              <Text style={{ fontSize: 13, color: ink.sub }}>
                {net
                  .slice(1)
                  .map((m) => `${m.minor > 0 ? '+' : '−'}${formatMoney({ minor: Math.abs(m.minor), currency: m.currency })}`)
                  .join('  ')}
              </Text>
            ) : null}
          </View>
        ) : (
          <View style={{ gap: 2 }}>
            <Text style={{ fontSize: 15, color: ink.sub }}>{empty ? 'Nothing yet' : 'Everything is'}</Text>
            <Text testID="split.net" style={{ fontSize: 34, fontWeight: '700', letterSpacing: -0.6, color: ink.text }}>
              {empty ? 'Start splitting' : 'Settled up'}
            </Text>
          </View>
        )}
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: ink.sub, textTransform: 'uppercase' }}>Owed to you</Text>
            <Text testID="split.owed" style={{ fontSize: 17, fontWeight: '700', color: ink.text }}>
              {moneyList(s.totals.owedToYou, 'Nothing')}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2, alignItems: 'flex-end' }}>
            <Text style={{ fontSize: 12, fontWeight: '600', color: ink.sub, textTransform: 'uppercase' }}>You owe</Text>
            <Text testID="split.owe" style={{ fontSize: 17, fontWeight: '700', color: s.totals.youOwe.length ? ink.neg : ink.text }}>
              {moneyList(s.totals.youOwe, 'Nothing')}
            </Text>
          </View>
        </View>
      </HeroCard>

      {s.lastError ? (
        <Card testID="split.error" style={{ padding: 12, gap: 6, borderWidth: 1, borderColor: p.neg }}>
          <Text style={{ fontSize: 14, color: p.neg }}>{s.lastError}</Text>
          <Pressable testID="split.error.dismiss" onPress={s.clearError} hitSlop={8}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: p.link }}>Dismiss</Text>
          </Pressable>
        </Card>
      ) : null}

      {Platform.OS === 'web' && s.groups.length === 0 ? (
        <Card testID="split.web-hint" onPress={() => router.push('/split/join')} style={{ padding: 14, gap: 4 }}>
          <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Already split bills on your phone?</Text>
          <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
            Sign in here and open your family Tijori. Your groups follow by themselves once your phone has synced. Or open the group on the phone, tap Invite, and open the link here.
          </Text>
        </Card>
      ) : null}

      {s.needsClaim.length ? (
        <Card testID="split.claim" onPress={() => router.push({ pathname: '/split/join', params: { claim: s.needsClaim[0]!.id } })} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <GroupBadge group={s.needsClaim[0]!} size={36} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Which one is you?</Text>
            <Text style={{ fontSize: 13, color: p.sub }}>Pick your name in {s.needsClaim[0]!.name}.</Text>
          </View>
          <Icon name="chevron" size={14} color={p.chev} width={2.4} />
        </Card>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10 }}>
        <ActionTile testID="split.action.bill" icon="plus" label="Add bill" onPress={() => router.push('/split/expense')} />
        <ActionTile testID="split.action.friend" icon="family" label="Add friend" onPress={() => router.push('/split/add-friend')} />
        <ActionTile testID="split.action.group" icon="split" label="New group" onPress={() => router.push('/split/add-group')} />
      </View>

      <Segmented<Tab>
        testID="split.tabs"
        options={[
          { key: 'friends', label: `Friends${s.friends.length ? ` ${s.friends.length}` : ''}` },
          { key: 'groups', label: `Groups${s.groups.length ? ` ${s.groups.length}` : ''}` },
          { key: 'activity', label: 'Activity' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'friends' ? (
        s.friends.length === 0 ? (
          <Card>
            <Empty testID="split.friends.empty" icon="family" title="Add a friend or start a group" body="Split a bill in 3 taps. Friends can join with a link and see the same bills." />
            <View style={{ padding: 16, paddingTop: 0, gap: 8 }}>
              <PrimaryButton testID="split.empty.friend" label="Add a friend" onPress={() => router.push('/split/add-friend')} />
              <PrimaryButton testID="split.empty.group" tone="plain" label="Start a group" onPress={() => router.push('/split/add-group')} />
            </View>
          </Card>
        ) : (
          <Card>
            {s.friends.map((f, i) => {
              const b = friendBalance(f.balances);
              const color = b.kind === 'owed' ? p.pos : b.kind === 'owe' ? p.neg : p.sub;
              const first = f.balances[0];
              return (
                <View key={f.id}>
                  <Pressable
                    testID={`split.friend.${f.name}`}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/split/friend', params: { id: f.id } })}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 16, backgroundColor: pressed ? p.fill : 'transparent' })}
                  >
                    <Avatar name={f.name} emoji={f.emoji} />
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <Text numberOfLines={1} style={{ fontSize: 16, fontWeight: '600', color: p.text }}>
                        {f.name}
                      </Text>
                      <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub }}>
                        {f.joined ? 'On Tijori' : 'Not on Tijori yet'}
                        {f.groupIds.length ? ` · ${f.groupIds.length} group${f.groupIds.length === 1 ? '' : 's'}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end', maxWidth: 150 }}>
                      {first && b.kind !== 'mixed' ? (
                        <>
                          <Text style={{ fontSize: 12, color }}>{b.kind === 'owed' ? 'owes you' : 'you owe'}</Text>
                          <Text style={{ fontSize: 16, fontWeight: '700', color }}>{moneyList(f.balances.map((m) => ({ ...m, minor: Math.abs(m.minor) })))}</Text>
                        </>
                      ) : (
                        <Text numberOfLines={2} style={{ fontSize: 13, textAlign: 'right', color }}>
                          {b.text}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                  {i === s.friends.length - 1 ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: 68 }} />}
                </View>
              );
            })}
          </Card>
        )
      ) : null}

      {tab === 'groups' ? (
        s.groups.length === 0 ? (
          <Card>
            <Empty testID="split.groups.empty" icon="split" title="No groups yet" body="A group is a trip, a flat or a night out. Add people once, then split bills in it." />
            <View style={{ padding: 16, paddingTop: 0 }}>
              <PrimaryButton testID="split.groups.new" label="Start a group" onPress={() => router.push('/split/add-group')} />
            </View>
          </Card>
        ) : (
          <Card>
            {s.groups.map((g, i) => {
              const b = groupBalance(g.myNet);
              const color = b.kind === 'owed' ? p.pos : b.kind === 'owe' ? p.neg : p.sub;
              return (
                <View key={g.id}>
                  <Pressable
                    testID={`split.group.${g.name}`}
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: '/split/group', params: { id: g.id } })}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 16, backgroundColor: pressed ? p.fill : 'transparent', opacity: g.archived ? 0.6 : 1 })}
                  >
                    <GroupBadge group={g} />
                    <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 16, fontWeight: '600', color: p.text }}>
                          {g.name}
                        </Text>
                        {s.signedIn && !s.isOnServer(g.id) ? <PhoneBadge /> : null}
                      </View>
                      <AvatarStack people={g.members.filter((m) => !m.removed).map((m) => ({ name: m.name }))} size={22} />
                    </View>
                    <View style={{ alignItems: 'flex-end', maxWidth: 150 }}>
                      {b.kind === 'owed' || b.kind === 'owe' ? (
                        <>
                          <Text style={{ fontSize: 12, color }}>{b.kind === 'owed' ? 'you are owed' : 'you owe'}</Text>
                          <Text style={{ fontSize: 16, fontWeight: '700', color }}>{moneyList(g.myNet.map((m) => ({ ...m, minor: Math.abs(m.minor) })))}</Text>
                        </>
                      ) : (
                        <Text numberOfLines={2} style={{ fontSize: 13, textAlign: 'right', color }}>
                          {b.text}
                        </Text>
                      )}
                    </View>
                  </Pressable>
                  {i === s.groups.length - 1 ? null : <View style={{ height: 0.5, backgroundColor: p.sep, marginLeft: 68 }} />}
                </View>
              );
            })}
          </Card>
        )
      ) : null}

      {tab === 'activity' ? (
        s.activity.length === 0 ? (
          <Card>
            <Empty testID="split.activity.empty" icon="activity" title="No bills yet" body="Add a bill and it shows here, newest first." />
          </Card>
        ) : (
          <>
            <GroupLabel>{s.activity[0]!.at.slice(0, 10) === today ? 'Latest' : 'Latest bills'}</GroupLabel>
            <Card>
              {s.activity.slice(0, 40).map((a, i, arr) => (
                <ActivityRow
                  key={`${a.kind}${a.id}`}
                  testID={`split.activity.${a.id}`}
                  item={a}
                  showGroup
                  last={i === arr.length - 1}
                  onPress={() => (a.kind === 'expense' ? router.push({ pathname: '/split/expense', params: { groupId: a.groupId, id: a.id } }) : router.push({ pathname: '/split/group', params: { id: a.groupId } }))}
                />
              ))}
            </Card>
          </>
        )
      ) : null}

      <Pressable testID="split.join" accessibilityRole="button" onPress={() => router.push('/split/join')} hitSlop={8} style={{ alignSelf: 'center', paddingVertical: 8 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: p.link }}>Got an invite link? Join a group</Text>
      </Pressable>
    </SheetScreen>
  );
}
