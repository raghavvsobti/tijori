import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatMoney, type SplitTransfer } from '@tijori/core';
import { Text } from '../../components/text';
import { Donut } from '../../components/charts';
import { Celebrate } from '../../components/split/celebrate';
import { ActionTile, ActivityRow, Avatar, GroupBadge, PhoneBadge } from '../../components/split/parts';
import { Bar, Card, Empty, GroupLabel, Icon, NavLink, PrimaryButton, Row, SettingRow, SheetScreen } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { nowLocal } from '../../lib/clock';
import { todayIso } from '../../lib/plans';
import { byDay, groupBalance, groupStats, moneyList, transferText } from '../../lib/split/present';
import { confirmAction } from '../../lib/split/share';
import { useSplit } from '../../lib/split/use-split';
import { categoryLook, tone, useTheme } from '../../lib/theme';

type Mode = 'simplified' | 'detailed';

/** One group: who owes whom, a smart way to settle, the bills by day, where the money went and who is in. */
export default function GroupScreen() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { categories } = useAppState();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const g = id ? s.group(id) : null;
  const [mode, setMode] = useState<Mode | null>(null);
  const [burst, setBurst] = useState(0);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  if (!g) {
    return (
      <SheetScreen testID="group.screen" title="Group" left={<NavLink testID="group.close" label="Close" onPress={close} />}>
        <Card>
          <Empty testID="group.missing" title="Group not found" body="It may have been removed from this phone." />
        </Card>
      </SheetScreen>
    );
  }

  const direct = g.kind === 'direct';
  const members = g.members.filter((m) => !m.removed);
  const nameOf = (mid: string) => g.members.find((m) => m.id === mid)?.name ?? 'Someone';
  const b = groupBalance(g.myNet);
  const color = b.kind === 'owed' ? p.pos : b.kind === 'owe' ? p.neg : p.sub;
  const view: Mode = mode ?? (g.simplify ? 'simplified' : 'detailed');
  const listOf = (plan: (typeof g.plans)[number]): SplitTransfer[] => (view === 'simplified' ? plan.simplified : plan.detailed);
  const remaining = g.plans.reduce((a, plan) => a + listOf(plan).length, 0);
  const saved = g.plans.reduce((a, plan) => a + plan.saved, 0);
  const canSave = saved > 0;
  const items = s.groupActivity(g.id);
  const days = byDay(items, todayIso());
  const stats = groupStats(
    items
      .filter((a) => a.kind === 'expense')
      .map((a) => s.expense(g.id, a.id))
      .filter((e): e is NonNullable<typeof e> => !!e),
    g.currency,
    nameOf,
  );
  const catName = (cid: string) => categories.find((c) => c.id === cid)?.name ?? 'Other';
  const onServer = s.isOnServer(g.id);

  const record = (t: SplitTransfer) => {
    const r = s.settleUp({ groupId: g.id, from: t.from, to: t.to, currency: t.currency, amountMinor: t.amountMinor, at: nowLocal() });
    if (!r.ok) return setError(r.error);
    setError('');
    if (remaining === 1) setBurst((n) => n + 1);
  };

  const forget = async () => {
    const ok = await confirmAction(`Remove ${g.name}?`, 'It goes from this phone only. Friends keep their copy.', 'Remove');
    if (!ok) return;
    const r = s.forgetGroup(g.id);
    if (!r.ok) return setError(r.error);
    router.replace('/split');
  };

  return (
    <>
      <SheetScreen
        testID="group.screen"
        title={direct ? g.name : 'Group'}
        left={<NavLink testID="group.close" label="Close" onPress={close} />}
        right={direct ? undefined : <NavLink testID="group.edit" label="Edit" onPress={() => router.push({ pathname: '/split/add-group', params: { id: g.id } })} />}
      >
        <View style={{ alignItems: 'center', gap: 6, paddingVertical: 6 }}>
          <GroupBadge group={g} size={64} />
          <Text testID="group.name" style={{ fontSize: 24, fontWeight: '700', color: p.text, textAlign: 'center' }}>
            {g.name}
          </Text>
          <Text testID="group.balance" style={{ fontSize: 16, fontWeight: '600', color, textAlign: 'center' }}>
            {b.text.charAt(0).toUpperCase() + b.text.slice(1)}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 13, color: p.sub }}>
              {members.length} {members.length === 1 ? 'person' : 'people'} · {g.billCount} {g.billCount === 1 ? 'bill' : 'bills'}
            </Text>
            {s.signedIn && !onServer ? <PhoneBadge /> : null}
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <ActionTile testID="group.add-bill" icon="plus" label="Add bill" onPress={() => router.push({ pathname: '/split/expense', params: { groupId: g.id } })} />
          <ActionTile testID="group.settle" icon="check" label="Settle up" onPress={() => router.push({ pathname: '/split/settle', params: { groupId: g.id } })} />
          {direct ? null : <ActionTile testID="group.invite" icon="link" label="Invite" onPress={() => router.push({ pathname: '/split/invite', params: { groupId: g.id } })} />}
        </View>

        {g.needsClaim ? (
          <Card testID="group.claim" onPress={() => router.push({ pathname: '/split/join', params: { claim: g.id } })} style={{ padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.text }}>Which one is you?</Text>
              <Text style={{ fontSize: 13, color: p.sub }}>Pick your name to see your balance.</Text>
            </View>
            <Icon name="chevron" size={14} color={p.chev} width={2.4} />
          </Card>
        ) : null}

        {error ? (
          <Text testID="group.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
            {error}
          </Text>
        ) : null}

        {g.plans.length ? (
          <Card testID="group.smart" style={{ padding: 16, gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="bolt" size={18} color={p.accent} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub, textTransform: 'uppercase', letterSpacing: 0.3 }}>Smart settle</Text>
            </View>
            <Text testID="group.smart.title" style={{ fontSize: 17, fontWeight: '700', color: p.text }}>
              {remaining === 1 ? '1 payment clears this group' : `${remaining} payments clear this group`}
              {view === 'simplified' && canSave ? `. Saves ${saved} ${saved === 1 ? 'payment' : 'payments'}.` : '.'}
            </Text>
            {canSave ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['simplified', 'detailed'] as const).map((m) => (
                  <Pressable
                    key={m}
                    testID={`group.smart.${m}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: view === m }}
                    onPress={() => setMode(m)}
                    style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: view === m ? p.accent : p.fill }}
                  >
                    <Text style={{ fontSize: 13, fontWeight: '700', color: view === m ? p.onAccent : p.text }}>{m === 'simplified' ? 'Simplified' : 'Detailed'}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <View style={{ gap: 8 }}>
              {g.plans.flatMap((plan) =>
                listOf(plan).map((t, i) => {
                  const mine = t.from === g.me || t.to === g.me;
                  return (
                    <View key={`${plan.currency}${i}${t.from}${t.to}`} testID={`group.smart.row.${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 14, backgroundColor: p.fill }}>
                      <View style={{ flexDirection: 'row' }}>
                        <Avatar name={nameOf(t.from)} size={30} ring={p.fill} />
                        <View style={{ marginLeft: -8 }}>
                          <Avatar name={nameOf(t.to)} size={30} ring={p.fill} />
                        </View>
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: mine ? '700' : '500', color: p.sub }}>
                          {t.from === g.me ? 'You pay' : `${nameOf(t.from)} pays`} {t.to === g.me ? 'you' : nameOf(t.to)}
                        </Text>
                        <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>{formatMoney({ minor: t.amountMinor, currency: t.currency })}</Text>
                      </View>
                      {g.me ? (
                        <Pressable
                          testID={`group.smart.record.${i}`}
                          accessibilityRole="button"
                          accessibilityLabel={`Record: ${transferText(nameOf(t.from), nameOf(t.to), { minor: t.amountMinor, currency: t.currency })}`}
                          onPress={() => record(t)}
                          style={{ height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center', backgroundColor: p.accent }}
                        >
                          <Text style={{ fontSize: 13, fontWeight: '700', color: p.onAccent }}>Record</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  );
                }),
              )}
            </View>
            <Text style={{ fontSize: 12, color: p.sub }}>Tap Record after the money has moved.</Text>
          </Card>
        ) : g.billCount > 0 ? (
          <Card testID="group.settled" style={{ padding: 16, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name="check" size={22} color={p.pos} width={2.6} />
            <Text style={{ fontSize: 16, fontWeight: '700', color: p.text }}>All settled up</Text>
          </Card>
        ) : null}

        {g.plans.length ? (
          <>
            <GroupLabel>Balances</GroupLabel>
            <Card>
              {members.map((m, i) => {
                const nets = g.plans.map((plan) => ({ minor: plan.net[m.id] ?? 0, currency: plan.currency })).filter((x) => x.minor !== 0);
                const owed = nets.filter((x) => x.minor > 0);
                const owe = nets.filter((x) => x.minor < 0);
                return (
                  <Row
                    key={m.id}
                    testID={`group.balance.${m.name}`}
                    leading={<Avatar name={m.name} size={32} />}
                    title={m.name}
                    meta={owed.length ? `gets back ${moneyList(owed)}` : owe.length ? `owes ${moneyList(owe.map((x) => ({ ...x, minor: -x.minor })))}` : 'settled up'}
                    metaColor={owed.length ? p.pos : owe.length ? p.neg : p.sub}
                    last={i === members.length - 1}
                  />
                );
              })}
            </Card>
          </>
        ) : null}

        <GroupLabel>Bills</GroupLabel>
        {days.length === 0 ? (
          <Card>
            <Empty testID="group.empty" icon="split" title="No bills yet" body="Add the first one. You pick who paid and how to split it." />
            <View style={{ padding: 16, paddingTop: 0 }}>
              <PrimaryButton testID="group.empty.add" label="Add a bill" onPress={() => router.push({ pathname: '/split/expense', params: { groupId: g.id } })} />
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
                    testID={`group.activity.${a.id}`}
                    item={a}
                    last={i === d.items.length - 1}
                    onPress={() => (a.kind === 'expense' ? router.push({ pathname: '/split/expense', params: { groupId: g.id, id: a.id } }) : router.push({ pathname: '/split/settle', params: { groupId: g.id, id: a.id } }))}
                  />
                ))}
              </Card>
            </View>
          ))
        )}

        {stats.count >= 2 ? (
          <>
            <GroupLabel>Where it went</GroupLabel>
            <Card testID="group.stats" style={{ padding: 16, gap: 14 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
                <Text style={{ fontSize: 13, color: p.sub }}>Total spent</Text>
                <Text testID="group.total" style={{ fontSize: 20, fontWeight: '700', color: p.text }}>
                  {formatMoney({ minor: stats.totalMinor, currency: stats.currency })}
                </Text>
              </View>
              {stats.byCategory.length > 1 ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Donut
                    size={120}
                    stroke={16}
                    parts={stats.byCategory.slice(0, 6).map((c) => ({ minor: c.minor, tone: categoryLook(c.categoryId).tone, label: catName(c.categoryId) }))}
                    format={(m) => formatMoney({ minor: m, currency: stats.currency })}
                  />
                  <View style={{ flex: 1, gap: 6 }}>
                    {stats.byCategory.slice(0, 5).map((c) => (
                      <View key={c.categoryId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: tone(p, categoryLook(c.categoryId).tone).fg }} />
                        <Text numberOfLines={1} style={{ flex: 1, fontSize: 13, color: p.text }}>
                          {catName(c.categoryId)}
                        </Text>
                        <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>{formatMoney({ minor: c.minor, currency: stats.currency })}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}
              <View style={{ gap: 8 }}>
                <Text style={{ fontSize: 13, fontWeight: '600', color: p.sub }}>Who paid</Text>
                {stats.paidBy.map((x) => (
                  <View key={x.key} style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ fontSize: 14, color: p.text }}>{x.name}</Text>
                      <Text style={{ fontSize: 14, fontWeight: '600', color: p.text }}>{formatMoney({ minor: x.minor, currency: stats.currency })}</Text>
                    </View>
                    <Bar pct={Math.round((x.minor / Math.max(1, stats.paidBy[0]!.minor)) * 100)} color={p.accent} />
                  </View>
                ))}
              </View>
            </Card>
          </>
        ) : null}

        <GroupLabel>People</GroupLabel>
        <Card>
          {members.map((m, i) => (
            <Row
              key={m.id}
              testID={`group.member.${m.name}`}
              leading={<Avatar name={m.name} size={32} />}
              title={m.name}
              meta={m.isMe ? 'This is you' : m.joined ? 'On Tijori' : 'Added by name. Waiting to join'}
              last={i === members.length - 1}
              trailing={
                !m.isMe && !m.joined && !direct && m.friendId ? (
                  <Pressable
                    testID={`group.member.invite.${m.name}`}
                    accessibilityRole="button"
                    accessibilityLabel={`Invite ${m.name}`}
                    onPress={() => router.push({ pathname: '/split/invite', params: { groupId: g.id, friendId: m.friendId } })}
                    hitSlop={8}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: p.link }}>Invite</Text>
                  </Pressable>
                ) : null
              }
            />
          ))}
        </Card>

        {direct ? null : (
          <>
            <GroupLabel>Settings</GroupLabel>
            <Card>
              <SettingRow testID="group.simplify" label="Simplify debts" hint="Fewest payments to settle up" switchValue={g.simplify} onSwitch={(v) => s.updateGroup(g.id, { simplify: v })} />
              <SettingRow testID="group.rename" label="Edit name, people and dates" onPress={() => router.push({ pathname: '/split/add-group', params: { id: g.id } })} />
              <SettingRow testID="group.archive" label={g.archived ? 'Bring back this group' : 'Archive this group'} onPress={() => s.updateGroup(g.id, { archived: !g.archived })} />
              <SettingRow testID="group.forget" label="Remove from this phone" danger onPress={() => void forget()} last />
            </Card>
          </>
        )}
      </SheetScreen>
      <Celebrate burst={burst} label="All settled up" />
    </>
  );
}
