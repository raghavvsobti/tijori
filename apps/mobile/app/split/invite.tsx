import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text } from '../../components/text';
import { Avatar, GroupBadge } from '../../components/split/parts';
import { Card, Empty, Icon, NavLink, PrimaryButton, SheetScreen } from '../../components/ui';
import { copyText, shareText } from '../../lib/split/share';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

/** A join link for a group, or for one friend. Share it in any chat. */
export default function Invite() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { groupId, friendId } = useLocalSearchParams<{ groupId?: string; friendId?: string }>();
  const group = groupId ? s.group(groupId) : null;
  const friend = friendId ? s.friends.find((f) => f.id === friendId) : undefined;
  const [link, setLink] = useState<{ web: string; message: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const started = useRef(false);
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));

  const make = async () => {
    setBusy(true);
    setError('');
    const r = friendId && !groupId ? await s.inviteFriend(friendId) : groupId ? await s.createInvite(groupId, friendId) : null;
    setBusy(false);
    if (!r) return setError('Pick a group or a friend to invite.');
    if (!r.ok) return setError(r.error);
    setLink({ web: r.web, message: r.message });
  };

  useEffect(() => {
    if (started.current || !s.signedIn) return;
    started.current = true;
    void make();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.signedIn]);

  const who = friend ? friend.name : group ? group.name : 'your friends';

  return (
    <SheetScreen testID="invite.screen" title="Invite" left={<NavLink testID="invite.close" label="Done" onPress={close} />}>
      <View style={{ alignItems: 'center', gap: 8, paddingVertical: 10 }}>
        {friend ? <Avatar name={friend.name} emoji={friend.emoji} size={72} /> : group ? <GroupBadge group={group} size={72} /> : null}
        <Text style={{ fontSize: 20, fontWeight: '700', color: p.text }}>{friend ? `Invite ${friend.name}` : group ? `Invite to ${group.name}` : 'Invite'}</Text>
        <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center', maxWidth: 300 }}>
          Send {who === 'your friends' ? 'this link' : `${friend ? 'them' : 'people'} a link`}. They tap it, join, and see the same bills live. Only people with the link can join.
        </Text>
      </View>

      {!s.signedIn ? (
        <Card>
          <Empty testID="invite.signin.note" icon="cloud" title="Sign in to invite" body="Links need the cloud, so bills can sync between phones. Your bills stay private and sealed." />
          <View style={{ padding: 16, paddingTop: 0 }}>
            <PrimaryButton testID="invite.signin" label="Sign in" onPress={() => router.push('/cloud')} />
          </View>
        </Card>
      ) : busy ? (
        <View style={{ padding: 30 }}>
          <ActivityIndicator />
        </View>
      ) : link ? (
        <>
          <Card testID="invite.card" style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="link" size={16} color={p.accent} />
              <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub, textTransform: 'uppercase' }}>Your message</Text>
            </View>
            <Text testID="invite.message" numberOfLines={5} style={{ fontSize: 15, lineHeight: 21, color: p.text }}>
              {link.message}
            </Text>
          </Card>
          <PrimaryButton
            testID="invite.share"
            label="Share link"
            onPress={() =>
              void shareText(link.message).then((copied) => {
                if (copied) setNote('Copied. Paste it in a chat.');
              })
            }
          />
          <PrimaryButton testID="invite.copy" tone="plain" label="Copy link" onPress={() => void copyText(link.web).then(() => setNote('Link copied.'))} />
          {note ? (
            <Text testID="invite.note" style={{ textAlign: 'center', fontSize: 13, color: p.pos }}>
              {note}
            </Text>
          ) : null}
          <Text style={{ fontSize: 12, textAlign: 'center', color: p.sub }}>The link works for 30 days. Anyone you send it to can join, so share it only with people you trust.</Text>
        </>
      ) : null}

      {error ? (
        <Card style={{ padding: 14, gap: 8, borderWidth: 1, borderColor: p.neg }}>
          <Text testID="invite.error" style={{ fontSize: 14, color: p.neg }}>
            {error}
          </Text>
          <PrimaryButton testID="invite.retry" tone="plain" label="Try again" onPress={() => void make()} />
        </Card>
      ) : null}
    </SheetScreen>
  );
}
