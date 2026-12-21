import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { CurrencyCode } from '@tijori/core';
import { Text, TextInput } from '../../components/text';
import { DateField } from '../../components/date-field';
import { FormInput, FormRow, FormSwitch } from '../../components/form';
import { Avatar, GroupBadge } from '../../components/split/parts';
import { Card, Chip, GroupLabel, Icon, NavLink, PrimaryButton, Row, Segmented, SheetScreen, noOutline } from '../../components/ui';
import { useAppState } from '../../lib/app-state';
import { GROUP_TYPES, groupLook } from '../../lib/split/present';
import type { GroupType } from '../../lib/split/model';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

const CURRENCIES: CurrencyCode[] = ['AED', 'USD', 'INR'];

/** Start a group, or with ?id= change one: name, type, currency, trip dates and its people. */
export default function AddGroup() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { accounts } = useAppState();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = id ? s.group(id) : null;
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<GroupType>(existing?.type ?? 'friends');
  const [emoji, setEmoji] = useState(existing?.emoji ?? '');
  const [currency, setCurrency] = useState<CurrencyCode>(existing?.currency ?? accounts[0]?.currency ?? 'AED');
  const [simplify, setSimplify] = useState(existing?.simplify ?? true);
  const [startsOn, setStartsOn] = useState(existing?.startsOn ?? '');
  const [endsOn, setEndsOn] = useState(existing?.endsOn ?? '');
  const [friendIds, setFriendIds] = useState<string[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));
  const taken = new Set(existing?.members.filter((m) => !m.removed).map((m) => m.friendId));
  const free = s.friends.filter((f) => !taken.has(f.id));

  const addName = () => {
    const n = draft.trim();
    if (!n) return;
    setNames([...names, n]);
    setDraft('');
  };

  const save = () => {
    const pending = draft.trim() ? [...names, draft.trim()] : names;
    if (existing) {
      const r = s.updateGroup(existing.id, { name, type, emoji: emoji || undefined, currency, simplify, startsOn: startsOn || undefined, endsOn: endsOn || undefined });
      if (!r.ok) return setError(r.error);
      if (friendIds.length || pending.length) {
        const a = s.addMembers(existing.id, { friendIds, names: pending });
        if (!a.ok) return setError(a.error);
      }
      return close();
    }
    const r = s.addGroup({ name, type, ...(emoji ? { emoji } : {}), currency, simplify, ...(startsOn ? { startsOn } : {}), ...(endsOn ? { endsOn } : {}), friendIds, names: pending });
    if (!r.ok) return setError(r.error);
    router.replace({ pathname: '/split/group', params: { id: r.groupId } });
  };

  const toggle = (fid: string) => setFriendIds(friendIds.includes(fid) ? friendIds.filter((x) => x !== fid) : [...friendIds, fid]);
  const look = groupLook(type);

  return (
    <SheetScreen
      testID="add-group.screen"
      title={existing ? 'Edit group' : 'New group'}
      left={<NavLink testID="add-group.cancel" label="Cancel" onPress={close} />}
      right={<NavLink testID="add-group.save" label="Save" bold onPress={save} />}
      footer={<PrimaryButton testID="add-group.create" label={existing ? 'Save group' : 'Create group'} disabled={!name.trim()} onPress={save} />}
    >
      <View style={{ alignItems: 'center', paddingVertical: 8, gap: 8 }}>
        <GroupBadge group={{ type, ...(emoji ? { emoji } : {}) }} size={72} />
      </View>

      <Segmented<GroupType> testID="add-group.type" options={GROUP_TYPES.map((t) => ({ key: t.key, label: t.label }))} value={type} onChange={(t) => (setType(t), setEmoji(''))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' }}>
        {[look.emoji, '🏖️', '🍽️', '🎬', '🚗', '🛒', '⚽', '🎂'].map((e) => (
          <Pressable
            key={e}
            testID={`add-group.emoji.${e}`}
            accessibilityRole="button"
            accessibilityLabel={`Picture ${e}`}
            onPress={() => setEmoji(emoji === e ? '' : e)}
            style={{ width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: p.card, borderWidth: 2, borderColor: emoji === e ? p.accent : p.card }}
          >
            <Text style={{ fontSize: 20 }}>{e}</Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <FormRow label="Name">
          <FormInput testID="add-group.name" value={name} onChange={(t) => (setName(t), setError(''))} placeholder="Goa trip" />
        </FormRow>
        <FormRow label="Currency" last={type !== 'trip'}>
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {CURRENCIES.map((c) => (
                <Chip key={c} testID={`add-group.currency.${c}`} label={c} on={currency === c} onPress={() => setCurrency(c)} />
              ))}
            </View>
          </View>
        </FormRow>
        {type === 'trip' ? (
          <>
            <FormRow label="Starts">
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <DateField testID="add-group.starts" value={startsOn} onChange={setStartsOn} title="Trip starts" optional />
              </View>
            </FormRow>
            <FormRow label="Ends" last>
              <View style={{ flex: 1, alignItems: 'flex-end' }}>
                <DateField testID="add-group.ends" value={endsOn} onChange={setEndsOn} title="Trip ends" optional min={startsOn || undefined} />
              </View>
            </FormRow>
          </>
        ) : null}
      </Card>
      {type === 'trip' ? <Text style={{ fontSize: 12, color: p.sub, marginHorizontal: 4, marginTop: -6 }}>With dates, card spends during the trip are offered for this group.</Text> : null}

      <Card>
        <FormSwitch label="Simplify debts" hint="Fewest payments to settle up" value={simplify} onChange={setSimplify} last />
      </Card>

      {existing ? (
        <>
          <GroupLabel>People</GroupLabel>
          <Card>
            {existing.members
              .filter((m) => !m.removed)
              .map((m, i, arr) => (
                <Row
                  key={m.id}
                  testID={`add-group.member.${m.name}`}
                  leading={<Avatar name={m.name} size={32} />}
                  title={m.name}
                  meta={m.isMe ? 'You' : m.joined ? 'On Tijori' : 'Added by name'}
                  last={i === arr.length - 1}
                  trailing={
                    m.isMe ? null : (
                      <Pressable
                        testID={`add-group.remove.${m.name}`}
                        accessibilityRole="button"
                        accessibilityLabel={`Remove ${m.name}`}
                        hitSlop={10}
                        onPress={() => {
                          const r = s.removeMember(existing.id, m.id);
                          if (!r.ok) setError(r.error);
                        }}
                      >
                        <Icon name="close" size={18} color={p.sub} />
                      </Pressable>
                    )
                  }
                />
              ))}
          </Card>
        </>
      ) : null}

      <GroupLabel>{existing ? 'Add people' : 'Who is in?'}</GroupLabel>
      {free.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {free.map((f) => (
            <Chip key={f.id} testID={`add-group.friend.${f.name}`} label={f.name} on={friendIds.includes(f.id)} onPress={() => toggle(f.id)} />
          ))}
        </View>
      ) : null}
      <Card>
        {names.map((n, i) => (
          <View key={`${n}${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, minHeight: 44, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
            <Avatar name={n} size={28} />
            <Text style={{ flex: 1, fontSize: 16, color: p.text }}>{n}</Text>
            <Pressable testID={`add-group.name.remove.${n}`} accessibilityRole="button" accessibilityLabel={`Remove ${n}`} hitSlop={10} onPress={() => setNames(names.filter((_, k) => k !== i))}>
              <Icon name="close" size={16} color={p.sub} />
            </Pressable>
          </View>
        ))}
        <View style={{ minHeight: 48, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <TextInput
            testID="add-group.new-name"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={addName}
            returnKeyType="done"
            placeholder="Type a name to add"
            placeholderTextColor={p.chev}
            style={{ ...noOutline, flex: 1, fontSize: 16, color: p.text, paddingVertical: 10 }}
          />
          <Pressable testID="add-group.new-name.add" accessibilityRole="button" accessibilityLabel="Add this name" disabled={!draft.trim()} onPress={addName} hitSlop={8} style={{ opacity: draft.trim() ? 1 : 0.35 }}>
            <Icon name="plus" size={20} color={p.accent} width={2.4} />
          </Pressable>
        </View>
      </Card>
      <Text style={{ fontSize: 12, color: p.sub, marginHorizontal: 4 }}>People you add by name can claim their name when they join with a link.</Text>

      {error ? (
        <Text testID="add-group.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}
    </SheetScreen>
  );
}
