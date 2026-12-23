import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { FlatList, Modal, Platform, Pressable, ScrollView, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Entry } from '@tijori/core';
import { AnswerBubble, Glyph, LiveBubble, UserBubble, type CardActions } from '../components/khazanchi/chat-parts';
import { KhazanchiLogo, type LogoState } from '../components/khazanchi/logo';
import { ModelList } from '../components/khazanchi/model-list';
import { Text, TextInput } from '../components/text';
import { AvoidKeyboard, Icon, Segmented, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { anchorAfter } from '../lib/backdate';
import { nowLocal } from '../lib/clock';
import { tapHaptic } from '../lib/haptic';
import { newId } from '../lib/ids';
import { KHAZANCHI_CHAT_KEY, KHAZANCHI_MODELS_KEY, historyFor, trimChat, type ChatItem, type ModelCache } from '../lib/khazanchi/config';
import { ask } from '../lib/khazanchi/engine';
import { getKey } from '../lib/khazanchi/keys';
import { aiFetch } from '../lib/khazanchi/net';
import { listModels, pickDefault } from '../lib/khazanchi/providers';
import { sayAloud, stopSpeaking } from '../lib/khazanchi/speak';
import type { Card as ChatCard } from '../lib/khazanchi/tools';
import { AiError, PROVIDERS, providerName, type ProviderId } from '../lib/khazanchi/types';
import { useBook } from '../lib/khazanchi/use-book';
import { useConfig } from '../lib/khazanchi/use-config';
import { canListen, listen, stopListening } from '../lib/khazanchi/voice';
import { BUDGETS_KEY, readJson, usePersisted, writeJson, type Budget } from '../lib/persisted';
import { USER_NAME_KEY } from '../lib/simple-mode';
import { useTheme } from '../lib/theme';

const IDEAS = ['How much did I spend this month?', 'Add 45 for car wash', 'Where does most of my money go?', 'How are my investments doing?', 'Help me plan to save 20,000 in 6 months'];

interface Live {
  text: string;
  cards: ChatCard[];
  status: string | null;
  /** Set when the model has finished. The bubble keeps typing until it has caught up, then this is saved. */
  done?: ChatItem;
}

type Keys = Record<ProviderId, string>;

/** The chat with Khazanchi: ask about your money, add entries, make reports and plans, by typing or by voice. */
export default function Khazanchi() {
  const router = useRouter();
  const { p } = useTheme();
  const insets = useSafeAreaInsets();
  const { settings, accounts, categories, store, addEntry, addPastEntry } = useAppState();
  const [config, change] = useConfig();
  const book = useBook();
  const [items, saveItems] = usePersisted<ChatItem[]>(settings, KHAZANCHI_CHAT_KEY, []);
  const [keys, setKeys] = useState<Keys | null>(null);
  const [input, setInput] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [note, setNote] = useState('');
  const [picker, setPicker] = useState(false);
  const [away, setAway] = useState(false);
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [voiceMode, setVoiceMode] = useState(false);

  const list = useRef<FlatList<ChatItem>>(null);
  const stick = useRef(true);
  const lastY = useRef(0);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const buf = useRef('');
  const abort = useRef<AbortController | null>(null);
  const handsFree = useRef(false);
  const configRef = useRef(config);
  configRef.current = config;
  const liveRef = useRef(live);
  liveRef.current = live;

  const key = keys?.[config.provider] ?? '';
  const model = config.models[config.provider];
  const busy = live !== null;
  const name = settings.get(USER_NAME_KEY) ?? '';

  // Keys can change in Settings, so they are read again each time this screen comes back.
  useFocusEffect(
    useCallback(() => {
      let on = true;
      void Promise.all(PROVIDERS.map((x) => getKey(x.id))).then((v) => on && setKeys({ claude: v[0] ?? '', gemini: v[1] ?? '', grok: v[2] ?? '' }));
      return () => {
        on = false;
      };
    }, []),
  );

  const flushRef = useRef<() => void>(() => undefined);
  useEffect(
    () => () => {
      // Closing the chat while an answer is still typing must not lose the answer.
      flushRef.current();
      abort.current?.abort();
      stopListening(true);
      stopSpeaking();
    },
    [],
  );

  const toEnd = useCallback((animated = false) => {
    requestAnimationFrame(() => list.current?.scrollToEnd({ animated }));
  }, []);
  // Follow the newest words only while the person is already at the bottom. Scrolling up to read stops the follow.
  const follow = useCallback(() => {
    if (stick.current) toEnd();
  }, [toEnd]);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    const atBottom = contentSize.height - (contentOffset.y + layoutMeasurement.height) < 70;
    // Only an upward move is the person reading back. A card that lands while the list is still gliding down also leaves a gap below, and must not stop the follow.
    const wentUp = contentOffset.y < lastY.current - 2;
    lastY.current = contentOffset.y;
    if (atBottom) stick.current = true;
    else if (wentUp) stick.current = false;
    setAway(!stick.current);
  }, []);

  const commit = useCallback(
    (item: ChatItem, base: readonly ChatItem[] = itemsRef.current) => {
      const next = trimChat([...base, item]);
      itemsRef.current = next;
      saveItems(next);
    },
    [saveItems],
  );

  /** Saves an answer that has fully arrived but is still typing itself out on screen. */
  const flush = useCallback(() => {
    const done = liveRef.current?.done;
    if (!done) return;
    liveRef.current = null;
    commit(done);
  }, [commit]);
  flushRef.current = flush;

  const speak = useCallback((item: ChatItem, thenListen: () => void) => {
    setSpeakingId(item.id);
    void sayAloud(
      item.text,
      configRef.current,
      () => {
        setSpeakingId((cur) => (cur === item.id ? null : cur));
        thenListen();
      },
      setNote,
    );
  }, []);

  const hearRef = useRef<() => void>(() => undefined);

  const send = useCallback(
    async (raw: string, o: { voice?: boolean; again?: boolean } = {}) => {
      const q = raw.trim();
      if (!q || abort.current) return;
      const c = configRef.current;
      const apiKey = await getKey(c.provider);
      if (!apiKey) {
        router.push('/khazanchi-settings' as never);
        return;
      }
      stopSpeaking();
      setSpeakingId(null);
      setNote('');
      flush();
      // Asking again after a failure reuses the question that is already on screen.
      const kept = o.again ? itemsRef.current.filter((i, n, all) => !(n === all.length - 1 && i.failed)) : itemsRef.current;
      const asked: ChatItem[] = o.again ? [...kept] : trimChat([...kept, { id: newId('kq'), role: 'user', text: q, at: nowLocal(), ...(o.voice ? { voice: true } : {}) }]);
      itemsRef.current = asked;
      saveItems(asked);
      setInput('');
      stick.current = true;
      setAway(false);
      toEnd(true);
      const ctrl = new AbortController();
      abort.current = ctrl;
      buf.current = '';
      setLive({ text: '', cards: [], status: 'Thinking' });
      let usedModel = c.models[c.provider];
      try {
        if (!usedModel) {
          const found = await listModels(c.provider, apiKey, aiFetch);
          writeJson(settings, KHAZANCHI_MODELS_KEY, { ...readJson<ModelCache>(settings, KHAZANCHI_MODELS_KEY, {}), [c.provider]: { at: nowLocal(), models: found } });
          usedModel = pickDefault(c.provider, found);
          if (!usedModel) throw new AiError(`This ${providerName(c.provider)} key has no chat models.`);
          change({ models: { ...c.models, [c.provider]: usedModel } });
        }
        const answer = await ask({
          provider: c.provider,
          key: apiKey,
          model: usedModel,
          book,
          history: historyFor(asked),
          fetch: aiFetch,
          signal: ctrl.signal,
          ...(name ? { userName: name } : {}),
          ...(o.voice || handsFree.current ? { voice: true } : {}),
          onText: (chunk) => {
            buf.current += chunk;
            const text = buf.current;
            setLive((l) => (l ? { ...l, text, status: null } : l));
          },
          onStatus: (status) => setLive((l) => (l ? { ...l, status } : l)),
          onCards: (cards) => setLive((l) => (l ? { ...l, cards: [...l.cards, ...cards] } : l)),
        });
        const item: ChatItem = { id: newId('ka'), role: 'assistant', text: answer.text, at: nowLocal(), cards: answer.cards, usage: answer.usage, model: usedModel, ...(o.voice ? { voice: true } : {}) };
        setLive((l) => (l ? { ...l, text: answer.text, status: null, done: item } : l));
        if (answer.text && (o.voice || c.speak || handsFree.current)) speak(item, () => handsFree.current && hearRef.current());
        // Only a card and no words: nothing to read aloud, so voice mode goes straight back to listening.
        else if (handsFree.current) setTimeout(() => handsFree.current && hearRef.current(), 600);
      } catch (e) {
        const stopped = ctrl.signal.aborted;
        const partial = buf.current.trim();
        setLive(null);
        if (stopped) {
          if (partial) commit({ id: newId('ka'), role: 'assistant', text: partial, at: nowLocal(), ...(usedModel ? { model: usedModel } : {}) });
        } else {
          handsFree.current = false;
          setVoiceMode(false);
          commit({ id: newId('ka'), role: 'assistant', text: e instanceof AiError || e instanceof Error ? e.message : 'Something went wrong. Try again.', at: nowLocal(), failed: true });
        }
      } finally {
        abort.current = null;
      }
    },
    [book, change, commit, flush, name, router, saveItems, settings, speak, toEnd],
  );

  const hear = useCallback(() => {
    if (abort.current) return;
    stopSpeaking();
    setSpeakingId(null);
    setHeard('');
    setNote('');
    setListening(true);
    void listen(configRef.current.speechLang, {
      onPartial: setHeard,
      onFinal: (t) => {
        setListening(false);
        setHeard('');
        if (t.trim()) void send(t, { voice: true });
        else {
          handsFree.current = false;
          setVoiceMode(false);
        }
      },
      onError: (m) => {
        setListening(false);
        setHeard('');
        handsFree.current = false;
        setVoiceMode(false);
        setNote(m);
      },
    });
  }, [send]);
  hearRef.current = hear;

  const stopAll = useCallback(() => {
    handsFree.current = false;
    setVoiceMode(false);
    stopListening(true);
    setListening(false);
    setHeard('');
    stopSpeaking();
    setSpeakingId(null);
    abort.current?.abort();
  }, []);

  const toggleVoiceMode = () => {
    tapHaptic();
    if (voiceMode) {
      stopAll();
      return;
    }
    if (!canListen()) {
      setNote('This phone cannot listen yet. Install the newest app, or type your question.');
      return;
    }
    handsFree.current = true;
    setVoiceMode(true);
    hear();
  };

  const patchCard = useCallback(
    (id: string, patch: Partial<ChatCard>) => {
      const next = itemsRef.current.map((i) => (i.cards?.some((c) => c.id === id) ? { ...i, cards: i.cards.map((c) => (c.id === id ? ({ ...c, ...patch } as ChatCard) : c)) } : i));
      itemsRef.current = next;
      saveItems(next);
    },
    [saveItems],
  );

  const actions: CardActions = useMemo(
    () => ({
      accounts,
      categories,
      onSave: (card) => {
        if (card.type === 'budget') {
          const all = readJson<Budget[]>(settings, BUDGETS_KEY, []);
          const mine: Budget = { categoryId: card.categoryId, currency: card.currency, limitMinor: card.limitMinor };
          writeJson(settings, BUDGETS_KEY, [...all.filter((b) => !(b.categoryId === mine.categoryId && b.currency === mine.currency)), mine]);
          patchCard(card.id, { status: 'saved' });
          tapHaptic();
          return;
        }
        if (card.type !== 'entry') return;
        const d = card.draft;
        const account = accounts.find((x) => x.id === d.accountId);
        if (!account) {
          setNote('That account is no longer in Tijori. Ask Khazanchi again.');
          return;
        }
        const today = nowLocal().slice(0, 10);
        const entry: Entry = {
          id: newId('ent'),
          accountId: account.id,
          kind: d.kind,
          money: { minor: d.kind === 'expense' ? -d.minor : d.minor, currency: account.currency },
          occurredAt: d.date === today ? nowLocal() : `${d.date}T12:00`,
          source: 'manual',
          categoryId: d.categoryId,
          ...(d.merchant ? { merchant: d.merchant } : {}),
          ...(d.note ? { note: d.note } : {}),
        };
        // Same rule as the New log form: a past entry behind a balance update is already inside that balance, except on cards.
        if (d.date === today) addEntry(entry);
        else addPastEntry(entry, !!anchorAfter(store.entries(), account.id, entry.occurredAt) && account.kind !== 'card');
        patchCard(card.id, { status: 'saved', entryId: entry.id });
        tapHaptic();
      },
      onCancel: (card) => patchCard(card.id, { status: 'cancelled' }),
      onEdit: (card) => {
        if (card.type !== 'entry') return;
        const d = card.draft;
        patchCard(card.id, { status: 'edited' });
        router.push({ pathname: '/add-log', params: { kind: d.kind, account: d.accountId, category: d.categoryId, amount: (d.minor / 100).toFixed(2), date: d.date, ...(d.merchant ? { merchant: d.merchant } : {}) } });
      },
      onOpenEntry: (entryId) => router.push({ pathname: '/entry', params: { id: entryId } }),
    }),
    [accounts, addEntry, addPastEntry, categories, patchCard, router, settings, store],
  );

  const onSpeak = useCallback(
    (item: ChatItem) => {
      if (speakingId === item.id) {
        stopSpeaking();
        setSpeakingId(null);
        return;
      }
      speak(item, () => undefined);
    },
    [speak, speakingId],
  );

  const retry = useCallback(() => {
    const last = [...itemsRef.current].reverse().find((i) => i.role === 'user');
    if (last) void send(last.text, { again: true });
  }, [send]);

  const caughtUp = useCallback(() => {
    if (!liveRef.current?.done) return;
    flush();
    setLive(null);
  }, [flush]);

  const newChat = () => {
    stopAll();
    liveRef.current = null;
    setLive(null);
    itemsRef.current = [];
    saveItems([]);
    setNote('');
  };

  const logoState: LogoState = listening ? 'listening' : live && !live.done ? (live.text && !live.status ? 'speaking' : 'thinking') : speakingId || live ? 'speaking' : 'idle';
  const modelName = readJson<ModelCache>(settings, KHAZANCHI_MODELS_KEY, {})[config.provider]?.models.find((m) => m.id === model)?.name ?? model;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const mic = canListen();
  const typed = input.trim().length > 0;

  const round = (onPress: () => void, child: ReactNode, o: { label: string; fill?: string | undefined; testID?: string } = { label: '' }) => (
    <Pressable
      testID={o.testID}
      accessibilityRole="button"
      accessibilityLabel={o.label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: o.fill ?? 'transparent', opacity: pressed ? 0.6 : 1 })}
    >
      {child}
    </Pressable>
  );

  return (
    <View testID="khazanchi.screen" style={{ flex: 1, backgroundColor: p.bg }}>
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 8, paddingBottom: 8, flexDirection: 'row', alignItems: 'center', gap: 2, borderBottomWidth: 0.5, borderBottomColor: p.sep }}>
        {round(close, <Icon name="close" size={20} color={p.text} />, { label: 'Close', testID: 'khazanchi.close' })}
        <Pressable testID="khazanchi.model" accessibilityRole="button" accessibilityLabel="Change model" onPress={() => setPicker(true)} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 }}>
          <KhazanchiLogo id={config.logo} size={36} state={logoState} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>Khazanchi</Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: p.sub }}>
              {key ? `${providerName(config.provider)}${modelName ? ` · ${modelName}` : ''}  ▾` : 'Add an API key to start'}
            </Text>
          </View>
        </Pressable>
        {round(toggleVoiceMode, <Glyph name="speaker" color={voiceMode ? p.onAccent : p.text} />, { label: voiceMode ? 'Turn voice mode off' : 'Turn voice mode on', fill: voiceMode ? p.accent : undefined, testID: 'khazanchi.voice' })}
        {round(newChat, <Glyph name="newChat" color={p.text} />, { label: 'New chat', testID: 'khazanchi.new' })}
        {round(() => router.push('/khazanchi-settings' as never), <Glyph name="gear" color={p.text} width={1.7} />, { label: 'Khazanchi settings', testID: 'khazanchi.settings' })}
      </View>

      <AvoidKeyboard>
        <FlatList
          ref={list}
          testID="khazanchi.list"
          data={items}
          keyExtractor={(i) => i.id}
          renderItem={({ item }) => (item.role === 'user' ? <UserBubble text={item.text} /> : <AnswerBubble item={item} a={actions} onSpeak={onSpeak} onRetry={retry} speaking={speakingId === item.id} />)}
          contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onContentSizeChange={follow}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          ListEmptyComponent={
            live ? undefined : (
              <View testID="khazanchi.welcome" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 24 }}>
                <KhazanchiLogo id={config.logo} size={92} state={logoState} />
                <Text style={{ fontSize: 24, fontWeight: '800', color: p.text, textAlign: 'center' }}>{name ? `Namaste, ${name}` : 'Namaste'}</Text>
                <Text style={{ fontSize: 15, lineHeight: 21, color: p.sub, textAlign: 'center', maxWidth: 300 }}>
                  {key
                    ? 'I am Khazanchi. Ask me about your money, tell me to add an entry, or plan something with me.'
                    : 'I am Khazanchi. I need an API key from Claude, Gemini or Grok to think. It stays ' + (Platform.OS === 'web' ? 'in this browser.' : 'on this phone.')}
                </Text>
                {keys && !key ? (
                  <Pressable
                    testID="khazanchi.add-key"
                    onPress={() => router.push('/khazanchi-settings' as never)}
                    style={{ height: 48, paddingHorizontal: 22, borderRadius: 16, backgroundColor: p.accent, alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text style={{ fontSize: 16, fontWeight: '700', color: p.onAccent }}>Add an API key</Text>
                  </Pressable>
                ) : (
                  <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 6 }}>
                    {IDEAS.map((idea) => (
                      <Pressable
                        key={idea}
                        onPress={() => void send(idea)}
                        style={({ pressed }) => ({ paddingHorizontal: 14, paddingVertical: 12, borderRadius: 14, backgroundColor: p.card, borderWidth: 1, borderColor: p.line, opacity: pressed ? 0.6 : 1 })}
                      >
                        <Text style={{ fontSize: 15, color: p.text }}>{idea}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            )
          }
          ListFooterComponent={live ? <LiveBubble text={live.text} cards={live.cards} status={live.status} typing={config.typing} finished={!!live.done} a={actions} onCaughtUp={caughtUp} onGrow={follow} /> : undefined}
          ListFooterComponentStyle={live && items.length ? { marginTop: 16 } : undefined}
        />

        {away ? (
          <Pressable
            testID="khazanchi.latest"
            accessibilityLabel="Go to the latest message"
            onPress={() => {
              stick.current = true;
              setAway(false);
              toEnd(true);
            }}
            style={{
              position: 'absolute',
              alignSelf: 'center',
              bottom: 86 + (note ? 30 : 0),
              height: 36,
              paddingHorizontal: 14,
              borderRadius: 18,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              backgroundColor: p.card,
              borderWidth: 1,
              borderColor: p.line,
            }}
          >
            <Glyph name="down" size={15} color={p.text} />
            <Text style={{ fontSize: 13, fontWeight: '700', color: p.text }}>{busy ? 'New words below' : 'Latest'}</Text>
          </Pressable>
        ) : null}

        {note ? (
          <Pressable onPress={() => setNote('')} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <Text testID="khazanchi.note" style={{ fontSize: 13, color: p.sub }}>
              {note}
            </Text>
          </Pressable>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 10, borderTopWidth: 0.5, borderTopColor: p.sep, backgroundColor: p.bg }}>
          <View style={{ flex: 1, minHeight: 46, maxHeight: 130, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 4, justifyContent: 'center', backgroundColor: p.card, borderWidth: 1, borderColor: listening ? p.accent : p.line }}>
            {listening ? (
              <Text testID="khazanchi.heard" style={{ fontSize: 16, lineHeight: 22, paddingVertical: 8, color: heard ? p.text : p.sub }}>
                {heard || 'Listening. Speak now.'}
              </Text>
            ) : (
              <TextInput
                testID="khazanchi.input"
                value={input}
                onChangeText={setInput}
                placeholder="Ask, or say what to add"
                placeholderTextColor={p.sub2}
                multiline
                rows={1}
                style={[{ fontSize: 16, lineHeight: 22, color: p.text, paddingVertical: 8 }, noOutline]}
                onSubmitEditing={() => void send(input)}
                submitBehavior="submit"
                returnKeyType="send"
              />
            )}
          </View>
          {busy || listening
            ? round(
                () => {
                  if (listening) stopListening();
                  else stopAll();
                },
                <Glyph name={listening ? 'send' : 'stop'} color={p.onAccent} width={2.4} />,
                { label: listening ? 'Send what you said' : 'Stop', fill: listening ? p.accent : p.neg, testID: 'khazanchi.stop' },
              )
            : typed || !mic
              ? round(() => void send(input), <Glyph name="send" color={p.onAccent} width={2.4} />, { label: 'Send', fill: typed ? p.accent : p.off, testID: 'khazanchi.send' })
              : round(hear, <Glyph name="mic" color={p.onAccent} />, { label: 'Speak', fill: p.accent, testID: 'khazanchi.mic' })}
        </View>
      </AvoidKeyboard>

      <Modal visible={picker} transparent animationType="fade" onRequestClose={() => setPicker(false)}>
        <Pressable onPress={() => setPicker(false)} style={{ flex: 1, backgroundColor: p.scrim, justifyContent: 'flex-end' }}>
          <Pressable
            testID="khazanchi.picker"
            onPress={() => undefined}
            style={{ maxHeight: '78%', margin: 12, marginBottom: insets.bottom + 12, borderRadius: 26, backgroundColor: p.bg, borderWidth: 0.5, borderColor: p.line, overflow: 'hidden' }}
          >
            <View style={{ padding: 14, gap: 12 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: p.text }}>Model</Text>
              <Segmented options={PROVIDERS.map((x) => ({ key: x.id, label: x.name }))} value={config.provider} onChange={(id) => change({ provider: id })} testID="khazanchi.provider" />
            </View>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ paddingBottom: 8 }}>
              <ModelList key={config.provider} provider={config.provider} apiKey={key} selected={model} onPick={(id) => change({ models: { ...configRef.current.models, [configRef.current.provider]: id } })} />
              {keys && !key ? (
                <Pressable
                  onPress={() => {
                    setPicker(false);
                    router.push('/khazanchi-settings' as never);
                  }}
                  style={{ paddingHorizontal: 14, paddingBottom: 14 }}
                >
                  <Text style={{ fontSize: 15, fontWeight: '700', color: p.link }}>Add the key in settings</Text>
                </Pressable>
              ) : null}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}
