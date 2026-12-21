import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import * as Linking from 'expo-linking';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Text, TextInput } from '../../components/text';
import { Avatar, GroupBadge } from '../../components/split/parts';
import { Card, Empty, GroupLabel, Icon, NavLink, PrimaryButton, SheetScreen, noOutline } from '../../components/ui';
import { WEB_HOST, parseInviteLink } from '../../lib/split/invite';
import type { JoinResult } from '../../lib/split/sync';
import { useSplit } from '../../lib/split/use-split';
import { useTheme } from '../../lib/theme';

/** The newest Android app, from the project's releases. */
const GET_APP = `https://${WEB_HOST}/download`;

const hasLink = (u: string | null | undefined): u is string => !!u && /split\/join/i.test(u) && u.includes('#');

/** The link you opened, in full. The part after # is the key, so router params would lose it. */
function useOpenedLink(): string {
  const url = Linking.useURL();
  const [first, setFirst] = useState('');
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      if (hasLink(window.location.href)) setFirst(window.location.href);
      return;
    }
    void Linking.getInitialURL().then((u) => hasLink(u) && setFirst(u));
  }, []);
  return hasLink(url) ? url : first;
}

type Stage = { at: 'ready' } | { at: 'claim'; groupId: string; claimable: { id: string; name: string }[]; suggested?: string } | { at: 'done'; groupId: string };

/** Join a group from a link: shows the group, joins, and asks "Which one is you?" when it was made with names. */
export default function Join() {
  const router = useRouter();
  const { p } = useTheme();
  const s = useSplit();
  const { claim: claimParam } = useLocalSearchParams<{ claim?: string }>();
  const opened = useOpenedLink();
  const [typed, setTyped] = useState('');
  const text = typed.trim() || opened;
  const invite = text ? parseInviteLink(text) : null;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [stage, setStage] = useState<Stage>(() => {
    const g = claimParam ? s.group(claimParam) : null;
    return g ? { at: 'claim', groupId: g.id, claimable: g.members.filter((m) => !m.isMe && !m.joined && !m.removed).map((m) => ({ id: m.id, name: m.name })) } : { at: 'ready' };
  });
  const close = () => (router.canGoBack() ? router.back() : router.replace('/split'));
  const openGroup = (groupId: string) => router.replace({ pathname: '/split/group', params: { id: groupId } });

  const land = (j: JoinResult) => {
    if (j.status === 'joined') {
      if (!j.me && j.claimable.length) setStage({ at: 'claim', groupId: j.groupId, claimable: j.claimable, ...(j.suggested ? { suggested: j.suggested } : {}) });
      else if (!j.me) setStage({ at: 'claim', groupId: j.groupId, claimable: [] });
      else {
        setStage({ at: 'done', groupId: j.groupId });
        setTimeout(() => openGroup(j.groupId), 900);
      }
    } else if (j.status === 'needs-sign-in') {
      router.push('/cloud');
    } else if (j.status === 'other-cloud') {
      setError('This group lives in a different Tijori cloud than the one you use. Sign out of cloud sync in Settings, then open the link again.');
    } else {
      setError('This does not look like a Tijori invite link. Ask your friend to send it again.');
    }
  };

  const join = async () => {
    if (!text) return;
    setBusy(true);
    setError('');
    const r = await s.joinByLink(text);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    land(r.join);
  };

  // Back from sign-in: finish the join that was waiting.
  const resumed = useRef(false);
  useEffect(() => {
    if (resumed.current || !s.signedIn || !s.joinWaiting) return;
    resumed.current = true;
    setBusy(true);
    void s.continueJoin().then((r) => {
      setBusy(false);
      if (!r.ok) setError(r.error);
      else if (r.join) land(r.join);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.signedIn, s.joinWaiting]);

  const pick = (memberId: string | null) => {
    if (stage.at !== 'claim') return;
    const r = s.claim(stage.groupId, memberId);
    if (!r.ok) return setError(r.error);
    setStage({ at: 'done', groupId: stage.groupId });
    openGroup(stage.groupId);
  };

  if (stage.at === 'claim') {
    const g = s.group(stage.groupId);
    return (
      <SheetScreen testID="join.screen" title="Which one is you?" left={<NavLink testID="join.close" label="Later" onPress={close} />}>
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 8 }}>
          {g ? <GroupBadge group={g} size={64} /> : null}
          <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center', maxWidth: 300 }}>
            {stage.claimable.length ? `Friends added some names to ${g?.name ?? 'this group'}. Tap yours to take over its bills.` : `Join ${g?.name ?? 'this group'} as a new person.`}
          </Text>
        </View>
        {stage.claimable.length ? (
          <Card>
            {stage.claimable.map((m, i) => (
              <Pressable
                key={m.id}
                testID={`join.claim.${m.name}`}
                accessibilityRole="button"
                onPress={() => pick(m.id)}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  paddingHorizontal: 16,
                  minHeight: 56,
                  backgroundColor: pressed ? p.fill : 'transparent',
                  borderBottomWidth: i === stage.claimable.length - 1 ? 0 : 0.5,
                  borderBottomColor: p.sep,
                })}
              >
                <Avatar name={m.name} size={36} />
                <Text style={{ flex: 1, fontSize: 17, fontWeight: stage.suggested === m.name ? '700' : '500', color: p.text }}>{m.name}</Text>
                {stage.suggested === m.name ? <Text style={{ fontSize: 12, fontWeight: '700', color: p.accent }}>Looks like you</Text> : null}
                <Icon name="chevron" size={14} color={p.chev} width={2.4} />
              </Pressable>
            ))}
          </Card>
        ) : null}
        <PrimaryButton testID="join.claim.new" tone={stage.claimable.length ? 'plain' : 'accent'} label={stage.claimable.length ? 'None, I am new' : 'Join as me'} onPress={() => pick(null)} />
        {error ? (
          <Text testID="join.error" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
            {error}
          </Text>
        ) : null}
      </SheetScreen>
    );
  }

  if (stage.at === 'done') {
    return (
      <SheetScreen testID="join.screen" title="Joined" left={<NavLink testID="join.close" label="Close" onPress={close} />}>
        <Card>
          <Empty testID="join.done" icon="check" title="You are in" body="Opening the group." />
        </Card>
      </SheetScreen>
    );
  }

  return (
    <SheetScreen
      testID="join.screen"
      title="Join a group"
      left={<NavLink testID="join.close" label="Close" onPress={close} />}
      footer={invite ? <PrimaryButton testID="join.join" label={busy ? 'Joining…' : s.signedIn ? 'Join' : 'Sign in and join'} disabled={busy} onPress={() => void join()} /> : undefined}
    >
      {invite ? (
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 14 }}>
          <GroupBadge group={{ type: 'friends', emoji: '👋' }} size={76} />
          <Text style={{ fontSize: 13, fontWeight: '700', color: p.sub, textTransform: 'uppercase' }}>You are invited to</Text>
          <Text testID="join.name" style={{ fontSize: 26, fontWeight: '700', color: p.text, textAlign: 'center' }}>
            {invite.groupName}
          </Text>
          <Text style={{ fontSize: 15, color: p.sub, textAlign: 'center', maxWidth: 300 }}>Tap Join to see the bills and add your own. Only people in the group can read them.</Text>
          {busy ? <ActivityIndicator /> : null}
          {Platform.OS === 'web' ? (
            <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 10 }}>
              <PrimaryButton testID="join.open-app" tone="plain" label="Open in the Tijori app" onPress={() => void Linking.openURL(text.replace(/^https?:\/\/[^/]+\/split\/join/i, 'tijori://split/join'))} />
              <PrimaryButton testID="join.get-app" tone="plain" label="Install the Tijori app (Android)" onPress={() => void Linking.openURL(GET_APP)} />
              <Text style={{ fontSize: 13, color: p.sub, textAlign: 'center' }}>Tijori works best in the app. Install it, then tap the link again. Or join right here on the web.</Text>
            </View>
          ) : null}
        </View>
      ) : (
        <>
          <Card>
            <Empty testID="join.empty" icon="link" title="Paste an invite link" body="Open the link your friend sent. Or paste it here." />
          </Card>
          <GroupLabel>Invite link</GroupLabel>
          <Card style={{ paddingHorizontal: 16, minHeight: 50, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <TextInput
              testID="join.input"
              value={typed}
              onChangeText={(t) => (setTyped(t), setError(''))}
              placeholder="tijori://split/join…"
              placeholderTextColor={p.chev}
              autoCapitalize="none"
              autoCorrect={false}
              style={{ ...noOutline, flex: 1, fontSize: 15, color: p.text, paddingVertical: 12 }}
            />
            <Pressable
              testID="join.paste"
              accessibilityRole="button"
              onPress={() =>
                void Clipboard.getStringAsync().then((t) => {
                  setTyped(t);
                  setError('');
                })
              }
              hitSlop={8}
            >
              <Text style={{ fontSize: 15, fontWeight: '700', color: p.link }}>Paste</Text>
            </Pressable>
          </Card>
          {typed.trim() && !invite ? (
            <Text testID="join.bad" style={{ fontSize: 13, color: p.neg, marginHorizontal: 4 }}>
              This does not look like a Tijori invite link.
            </Text>
          ) : null}
        </>
      )}
      {error ? (
        <Card style={{ padding: 14, borderWidth: 1, borderColor: p.neg }}>
          <Text testID="join.error" style={{ fontSize: 14, color: p.neg }}>
            {error}
          </Text>
        </Card>
      ) : null}
    </SheetScreen>
  );
}
