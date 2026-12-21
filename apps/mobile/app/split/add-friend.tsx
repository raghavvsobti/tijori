import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../../components/text';
import { FormInput, FormRow } from '../../components/form';
import { Avatar } from '../../components/split/parts';
import { Card, GroupLabel, NavLink, PrimaryButton, SheetScreen } from '../../components/ui';
import { AVATAR_EMOJIS } from '../../lib/split/present';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

/** Add a friend by name, with a picture if you like. With ?id= it renames one. */
export default function AddFriend() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const existing = s.friends.find((f) => f.id === id);
  const [name, setName] = useState(existing?.name ?? '');
  const [emoji, setEmoji] = useState<string | undefined>(existing?.emoji);
  const [error, setError] = useState('');
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  const save = () => {
    if (existing) {
      const r = s.renameFriend(existing.id, name);
      return r.ok ? close() : setError(r.error);
    }
    const r = s.addFriend(name, emoji);
    if (!r.ok) return setError(r.error);
    router.replace({ pathname: '/split/friend', params: { id: r.friendId } });
  };

  return (
    <SheetScreen
      testID="add-friend.screen"
      title={existing ? 'Edit friend' : 'Add a friend'}
      left={<NavLink testID="add-friend.cancel" label="Cancel" onPress={close} />}
      right={<NavLink testID="add-friend.save" label="Save" bold onPress={save} />}
      footer={<PrimaryButton testID="add-friend.add" label={existing ? 'Save' : 'Add friend'} disabled={!name.trim()} onPress={save} />}
    >
      <View style={{ alignItems: 'center', paddingVertical: 12 }}>
        <Avatar name={name.trim() || 'Friend'} emoji={emoji} size={84} />
      </View>
      <Card>
        <FormRow label="Name" last>
          <FormInput testID="add-friend.name" value={name} onChange={(t) => (setName(t), setError(''))} placeholder="Ali" />
        </FormRow>
      </Card>
      {existing ? null : (
        <>
          <GroupLabel>Picture</GroupLabel>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pressable
              testID="add-friend.emoji.none"
              accessibilityRole="button"
              accessibilityLabel="Use initials"
              onPress={() => setEmoji(undefined)}
              style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: p.card, borderWidth: 2, borderColor: !emoji ? p.accent : p.card }}
            >
              <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub }}>Aa</Text>
            </Pressable>
            {AVATAR_EMOJIS.map((e) => (
              <Pressable
                key={e}
                testID={`add-friend.emoji.${e}`}
                accessibilityRole="button"
                accessibilityLabel={`Picture ${e}`}
                onPress={() => setEmoji(e)}
                style={{ width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: p.card, borderWidth: 2, borderColor: emoji === e ? p.accent : p.card }}
              >
                <Text style={{ fontSize: 22 }}>{e}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {error ? (
        <Text testID="add-friend.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}
      <Text style={{ fontSize: 13, color: p.sub, marginHorizontal: 4 }}>You can send them a link later. They see the bills you share with them.</Text>
    </SheetScreen>
  );
}
