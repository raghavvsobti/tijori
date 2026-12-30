import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Modal, Platform, Pressable, ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Entry } from '@tijori/core';
import { AnswerBubble, FileChip, Glyph, LiveBubble, UserBubble, type CardActions } from '../components/khazanchi/chat-parts';
import { KhazanchiLogo, type LogoState } from '../components/khazanchi/logo';
import { ModelList } from '../components/khazanchi/model-list';
import { GrowInput } from '../components/khazanchi/grow-input';
import { Text, TextInput } from '../components/text';
import { AvoidKeyboard, Icon, Segmented, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { anchorAfter } from '../lib/backdate';
import { nowLocal } from '../lib/clock';
import { tapHaptic } from '../lib/haptic';
import { newId } from '../lib/ids';
import { KHAZANCHI_CHAT_KEY, KHAZANCHI_MODELS_KEY, requestContext, retryQuestion, trimChat, type ChatItem, type ModelCache } from '../lib/khazanchi/config';
import { LockedFile, openPicked, pick, type PickFrom, type Picked } from '../lib/khazanchi/attach';
import { ask } from '../lib/khazanchi/engine';
import { closeFiles, keepOpen, type OpenFile } from '../lib/khazanchi/files';
import { getKey } from '../lib/khazanchi/keys';
import { aiFetch } from '../lib/khazanchi/net';
import { listModels, pickDefault } from '../lib/khazanchi/providers';
import { sayAloud, stopSpeaking } from '../lib/khazanchi/speak';
import type { Card as ChatCard, EntryDraft } from '../lib/khazanchi/tools';
import { AiError, PROVIDERS, providerName, type ProviderId } from '../lib/khazanchi/types';
import { useBook } from '../lib/khazanchi/use-book';
import { useConfig } from '../lib/khazanchi/use-config';
import { canListen, listen, stopListening } from '../lib/khazanchi/voice';
import { DEPOSITS_KEY, type Deposit } from '../lib/investments';
import { BUDGETS_KEY, readJson, usePersisted, writeJson, type Budget } from '../lib/persisted';
import { USER_NAME_KEY } from '../lib/simple-mode';
import { useTheme } from '../lib/theme';

/** Opens the file sheet instead of asking something. */
const READ_IDEA = 'Read my statement or a screenshot';
const IDEAS = ['How much did I spend this month?', 'Add 45 for car wash', READ_IDEA, 'How are my investments doing?', 'Help me plan to save 20,000 in 6 months'];

/** This close to the end counts as being at the end. */
const NEAR_END = 24;
const MAX_FILES = 4;
/** What a file sent with no words asks for. */
const FILE_QUESTION = 'Read this and tell me what it is and what you can do with it.';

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
  /** Files picked for the next question. */
  const [files, setFiles] = useState<OpenFile[]>([]);
  const [attach, setAttach] = useState(false);
  const [opening, setOpening] = useState(false);
  const [locked, setLocked] = useState<Picked | null>(null);
  const [password, setPassword] = useState('');
  const filesRef = useRef(files);
  filesRef.current = files;

  const list = useRef<FlatList<ChatItem>>(null);
  const stick = useRef(true);
  const lastY = useRef(0);
  const dragging = useRef(false);
  const [viewHeight, setViewHeight] = useState(0);
  /** How tall the last answer is, to offer a way back to its first line. */
  const [lastHeight, setLastHeight] = useState(0);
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

  /** Opens picked files one by one. A PDF with a password waits for it in a box above the text field. */
  const take = useCallback(async (picked: readonly Picked[], pass = '') => {
    setOpening(true);
    setNote('');
    for (const f of picked) {
      try {
        const opened = await openPicked(f, pass);
        setFiles((all) => (all.length < MAX_FILES ? [...all, opened] : all));
        setLocked(null);
        setPassword('');
      } catch (e) {
        if (e instanceof LockedFile) {
          setLocked(f);
          if (pass) setNote(e.message);
        } else setNote(e instanceof Error ? e.message : 'Could not read this file.');
      }
    }
    setOpening(false);
  }, []);

  const add = async (from: PickFrom) => {
    setAttach(false);
    if (filesRef.current.length >= MAX_FILES) {
      setNote(`You can attach ${MAX_FILES} files to one question.`);
      return;
    }
    try {
      const got = await pick(from, MAX_FILES - filesRef.current.length);
      if (got.length) await take(got);
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not open this file.');
    }
  };

  // A file sent here from "What is this?" after a share.
  const shared = useLocalSearchParams<{ file?: string; name?: string; mime?: string }>();
  const taken = useRef('');
  useEffect(() => {
    if (!shared.file || taken.current === shared.file) return;
    taken.current = shared.file;
    void take([{ uri: shared.file, name: shared.name ?? 'file', mime: shared.mime ?? '' }]);
  }, [shared.file, shared.mime, shared.name, take]);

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
  // Follow the newest words only while the person is at the bottom. Scrolling up to read stops the follow, and coming back down starts it again.
  const follow = useCallback(() => {
    if (stick.current) toEnd();
  }, [toEnd]);
  /** New words arrived. When the person is reading further up, the button that leads back down shows. */
  const grow = useCallback(() => {
    if (stick.current) toEnd();
    else setAway(true);
  }, [toEnd]);
  const gapOf = ({ contentOffset, contentSize, layoutMeasurement }: NativeScrollEvent) => contentSize.height - (contentOffset.y + layoutMeasurement.height);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const gap = gapOf(e.nativeEvent);
    const y = e.nativeEvent.contentOffset.y;
    // A card that lands while the list is gliding down also leaves a gap below. Only an upward move is the person reading back.
    const wentUp = y < lastY.current - 1;
    lastY.current = y;
    if (dragging.current || (wentUp && gap > 4)) stick.current = false;
    else if (!wentUp && gap < NEAR_END) stick.current = true;
    setAway(!stick.current && gap > 70);
  }, []);
  // The finger always wins: nothing scrolls by itself while it is on the list.
  const onDragStart = useCallback(() => {
    dragging.current = true;
    stick.current = false;
  }, []);
  const onDragEnd = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    if (gapOf(e.nativeEvent) < NEAR_END) stick.current = true;
  }, []);
  /** The keyboard, a taller text box or an attached file took some room. The last message stays in view. */
  const onListLayout = useCallback(
    (e: LayoutChangeEvent) => {
      setViewHeight(e.nativeEvent.layout.height);
      follow();
    },
    [follow],
  );
  // Older messages are measured after the first draw, so the list may still be a little short of the end.
  useEffect(() => {
    const again = [120, 450].map((ms) => setTimeout(follow, ms));
    return () => again.forEach(clearTimeout);
  }, [follow]);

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
    async (raw: string, o: { voice?: boolean; retryId?: string } = {}) => {
      const c = configRef.current;
      const retrying = o.retryId !== undefined;
      const retry = retrying ? retryQuestion(itemsRef.current, o.retryId!, c.provider) : undefined;
      if (retrying && !retry) {
        setNote('To retry, select the original provider, or type a new question. Older conversations remain on this phone.');
        return;
      }
      const sent = retrying ? [] : filesRef.current;
      const q = (retrying ? retry!.text : raw).trim() || (sent.length ? FILE_QUESTION : '');
      if (!q || abort.current) return;
      const apiKey = await getKey(c.provider);
      if (!apiKey) {
        router.push('/khazanchi-settings' as never);
        return;
      }
      if (configRef.current.provider !== c.provider || abort.current || (retrying && retryQuestion(itemsRef.current, o.retryId!, c.provider)?.id !== retry?.id)) return;
      stopSpeaking();
      setSpeakingId(null);
      setNote('');
      flush();
      if (retrying && retryQuestion(itemsRef.current, o.retryId!, c.provider)?.id !== retry?.id) return;
      // Only remove the precise, still-current failure identified by the button.
      const kept = retrying ? itemsRef.current.slice(0, -1) : itemsRef.current;
      const asked: ChatItem[] = retrying
        ? [...kept]
        : trimChat([...kept, { id: newId('kq'), role: 'user', provider: c.provider, text: q, at: nowLocal(), ...(sent.length ? { files: sent.map(({ id, name: file, kind }) => ({ id, name: file, kind })) } : {}), ...(o.voice ? { voice: true } : {}) }]);
      sent.forEach(keepOpen);
      if (sent.length) setFiles([]);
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
          ...requestContext(asked, c.provider, book),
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
        const item: ChatItem = { id: newId('ka'), role: 'assistant', provider: c.provider, text: answer.text, at: nowLocal(), cards: answer.cards, usage: answer.usage, model: usedModel, ...(o.voice ? { voice: true } : {}) };
        // The cards on screen may have been saved while the answer was still arriving, so those are the ones to keep.
        setLive((l) => (l ? { ...l, text: answer.text, status: null, done: { ...item, cards: l.cards } } : l));
        if (answer.text && (o.voice || c.speak || handsFree.current)) speak(item, () => handsFree.current && hearRef.current());
        // Only a card and no words: nothing to read aloud, so voice mode goes straight back to listening.
        else if (handsFree.current) setTimeout(() => handsFree.current && hearRef.current(), 600);
      } catch (e) {
        const stopped = ctrl.signal.aborted;
        const partial = buf.current.trim();
        setLive(null);
        if (stopped) {
          if (partial) commit({ id: newId('ka'), role: 'assistant', provider: c.provider, text: partial, at: nowLocal(), ...(usedModel ? { model: usedModel } : {}) });
        } else {
          handsFree.current = false;
          setVoiceMode(false);
          commit({ id: newId('ka'), role: 'assistant', provider: c.provider, text: e instanceof AiError || e instanceof Error ? e.message : 'Something went wrong. Try again.', at: nowLocal(), failed: true });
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
      // A card in the answer that is still arriving. Without this a second tap on Save would add the entry twice.
      const fix = (cards: ChatCard[]) => cards.map((c) => (c.id === id ? ({ ...c, ...patch } as ChatCard) : c));
      setLive((l) => (l?.cards.some((c) => c.id === id) ? { ...l, cards: fix(l.cards), ...(l.done ? { done: { ...l.done, cards: fix(l.done.cards ?? []) } } : {}) } : l));
    },
    [saveItems],
  );

  /** Saves one entry the person approved. Returns its id, or null when the account is gone. */
  const saveDraft = useCallback(
    (d: EntryDraft): string | null => {
      const account = accounts.find((x) => x.id === d.accountId);
      if (!account) return null;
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
      return entry.id;
    },
    [accounts, addEntry, addPastEntry, store],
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
        if (card.type === 'deposit') {
          writeJson(settings, DEPOSITS_KEY, [...readJson<Deposit[]>(settings, DEPOSITS_KEY, []), { ...card.deposit, id: newId('dep') }]);
          patchCard(card.id, { status: 'saved' });
          tapHaptic();
          return;
        }
        if (card.type === 'entries') {
          const on = card.rows.filter((r) => r.on);
          if (on.some((r) => !accounts.some((x) => x.id === r.draft.accountId))) {
            setNote('That account is no longer in Tijori. Ask Khazanchi again.');
            return;
          }
          patchCard(card.id, { status: 'saved' });
          for (const r of on) saveDraft(r.draft);
          tapHaptic();
          return;
        }
        if (card.type !== 'entry') return;
        const id = saveDraft(card.draft);
        if (!id) {
          setNote('That account is no longer in Tijori. Ask Khazanchi again.');
          return;
        }
        patchCard(card.id, { status: 'saved', entryId: id });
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
      onToggle: (card, row) => {
        if (card.type === 'entries') patchCard(card.id, { rows: card.rows.map((r, i) => (i === row ? { ...r, on: !r.on } : r)) });
      },
      onOpenImport: (card) => {
        if (card.type !== 'import') return;
        if (card.what === 'cas') router.push({ pathname: '/cas-import', params: { uri: card.uri } });
        else router.push({ pathname: '/bank-import', params: { id: card.accountId, file: card.uri } });
      },
    }),
    [accounts, categories, patchCard, router, saveDraft, settings],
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

  const retry = useCallback((failedId: string) => {
    void send('', { retryId: failedId });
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
    closeFiles();
    setFiles([]);
    setLocked(null);
    setNote('');
  };

  const logoState: LogoState = listening ? 'listening' : live && !live.done ? (live.text && !live.status ? 'speaking' : 'thinking') : speakingId || live ? 'speaking' : 'idle';
  const modelName = readJson<ModelCache>(settings, KHAZANCHI_MODELS_KEY, {})[config.provider]?.models.find((m) => m.id === model)?.name ?? model;
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));
  const mic = canListen();
  const typed = input.trim().length > 0 || files.length > 0;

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
        <View style={{ flex: 1 }}>
          <FlatList
            ref={list}
            testID="khazanchi.list"
            data={items}
            keyExtractor={(i) => i.id}
            renderItem={({ item, index }) =>
              item.role === 'user' ? (
                <UserBubble text={item.text} files={item.files} />
              ) : (
                <View onLayout={index === items.length - 1 ? (e) => setLastHeight(e.nativeEvent.layout.height) : undefined}>
                  <AnswerBubble item={item} a={actions} onSpeak={onSpeak} {...(!busy && retryQuestion(items, item.id, config.provider) ? { onRetry: () => retry(item.id) } : {})} speaking={speakingId === item.id} />
                </View>
              )
            }
            contentContainerStyle={{ padding: 16, gap: 16, flexGrow: 1 }}
            onScroll={onScroll}
            onScrollBeginDrag={onDragStart}
            onScrollEndDrag={onDragEnd}
            onLayout={onListLayout}
            onScrollToIndexFailed={() => undefined}
            scrollEventThrottle={16}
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
                          onPress={() => (idea === READ_IDEA ? setAttach(true) : void send(idea))}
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
            ListFooterComponent={live ? <LiveBubble text={live.text} cards={live.cards} status={live.status} typing={config.typing} finished={!!live.done} a={actions} onCaughtUp={caughtUp} onGrow={grow} /> : undefined}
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
                bottom: 12,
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

          {!away && !live && items.length > 1 && items[items.length - 1]?.role === 'assistant' && viewHeight > 0 && lastHeight > viewHeight ? (
            <Pressable
              testID="khazanchi.start"
              accessibilityRole="button"
              accessibilityLabel="Go to the start of this answer"
              onPress={() => {
                stick.current = false;
                setAway(true);
                list.current?.scrollToIndex({ index: items.length - 1, viewPosition: 0, viewOffset: 12, animated: true });
              }}
              style={{ position: 'absolute', right: 14, bottom: 12, width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: p.card, borderWidth: 1, borderColor: p.line }}
            >
              <Glyph name="up" size={18} color={p.text} />
            </Pressable>
          ) : null}
        </View>

        {note ? (
          <Pressable onPress={() => setNote('')} style={{ paddingHorizontal: 16, paddingVertical: 6 }}>
            <Text testID="khazanchi.note" style={{ fontSize: 13, color: p.sub }}>
              {note}
            </Text>
          </Pressable>
        ) : null}

        {locked ? (
          <View testID="khazanchi.locked" style={{ paddingHorizontal: 16, paddingVertical: 8, gap: 8 }}>
            <Text style={{ fontSize: 14, color: p.text }}>{`"${locked.name}" has a password. It opens on this ${Platform.OS === 'web' ? 'computer' : 'phone'} only. The password is not sent.`}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <TextInput
                testID="khazanchi.password"
                value={password}
                onChangeText={setPassword}
                placeholder="PDF password"
                placeholderTextColor={p.sub2}
                secureTextEntry
                autoCapitalize="none"
                onSubmitEditing={() => password.trim() && void take([locked], password.trim())}
                style={[{ flex: 1, height: 42, borderRadius: 13, paddingHorizontal: 14, fontSize: 16, color: p.text, backgroundColor: p.card, borderWidth: 1, borderColor: p.line }, noOutline]}
              />
              <Pressable
                testID="khazanchi.unlock"
                disabled={!password.trim() || opening}
                onPress={() => void take([locked], password.trim())}
                style={{ height: 42, paddingHorizontal: 18, borderRadius: 13, justifyContent: 'center', backgroundColor: password.trim() ? p.accent : p.off }}
              >
                <Text style={{ fontSize: 15, fontWeight: '700', color: p.onAccent }}>Open</Text>
              </Pressable>
              {round(
                () => {
                  setLocked(null);
                  setPassword('');
                  setNote('');
                },
                <Glyph name="close" size={16} color={p.sub} />,
                { label: 'Do not open this file' },
              )}
            </View>
          </View>
        ) : null}

        {files.length || opening ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 8, alignItems: 'center' }}>
            {files.map((f) => (
              <FileChip key={f.id} file={f} uri={f.uri} onRemove={() => setFiles((all) => all.filter((x) => x.id !== f.id))} />
            ))}
            {opening ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 48, paddingHorizontal: 8 }}>
                <ActivityIndicator color={p.sub} />
                <Text style={{ fontSize: 14, color: p.sub }}>Opening the file</Text>
              </View>
            ) : null}
          </ScrollView>
        ) : null}

        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 10, borderTopWidth: 0.5, borderTopColor: p.sep, backgroundColor: p.bg }}>
          <View style={{ height: 46, justifyContent: 'center' }}>{round(() => setAttach(true), <Glyph name="plus" size={22} color={p.text} />, { label: 'Attach a file or photo', fill: p.fill, testID: 'khazanchi.attach' })}</View>
          <View style={{ flex: 1, minHeight: 46, borderRadius: 23, paddingHorizontal: 16, paddingVertical: 4, justifyContent: 'center', backgroundColor: p.card, borderWidth: 1, borderColor: listening ? p.accent : p.line }}>
            {listening ? (
              <Text testID="khazanchi.heard" numberOfLines={6} ellipsizeMode="head" style={{ fontSize: 16, lineHeight: 22, paddingVertical: 8, color: heard ? p.text : p.sub }}>
                {heard || 'Listening. Speak now.'}
              </Text>
            ) : (
              <GrowInput
                testID="khazanchi.input"
                value={input}
                onChangeText={setInput}
                placeholder={files.length ? 'What should I do with it?' : 'Ask, or say what to add'}
                placeholderTextColor={p.sub2}
                style={[{ fontSize: 16, color: p.text }, noOutline]}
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

      <Modal visible={attach} transparent animationType="fade" onRequestClose={() => setAttach(false)}>
        <Pressable onPress={() => setAttach(false)} style={{ flex: 1, backgroundColor: p.scrim, justifyContent: 'flex-end' }}>
          <Pressable testID="khazanchi.attach.sheet" onPress={() => undefined} style={{ margin: 12, marginBottom: insets.bottom + 12, borderRadius: 26, padding: 14, gap: 4, backgroundColor: p.bg, borderWidth: 0.5, borderColor: p.line }}>
            <Text style={{ fontSize: 17, fontWeight: '700', color: p.text, padding: 4 }}>Show Khazanchi a file</Text>
            {(
              [
                { from: 'photos', icon: 'photo', title: 'Photo or screenshot', hint: 'A receipt, a payment, a bank screen' },
                ...(Platform.OS === 'web' ? [] : [{ from: 'camera', icon: 'camera', title: 'Take a photo', hint: 'A paper bill or a printed page' }]),
                { from: 'files', icon: 'file', title: 'PDF, Excel or CSV', hint: 'A bank or card statement, a report' },
              ] as { from: PickFrom; icon: 'photo' | 'camera' | 'file'; title: string; hint: string }[]
            ).map((x) => (
              <Pressable
                key={x.from}
                testID={`khazanchi.attach.${x.from}`}
                accessibilityRole="button"
                onPress={() => void add(x.from)}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 11, paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}
              >
                <View style={{ width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: p.fill }}>
                  <Glyph name={x.icon} color={p.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 16, fontWeight: '600', color: p.text }}>{x.title}</Text>
                  <Text style={{ fontSize: 13, color: p.sub }}>{x.hint}</Text>
                </View>
              </Pressable>
            ))}
            <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, padding: 4 }}>
              What is in the file goes to {providerName(config.provider)} with your key, so it can be read. The chat keeps only the file name. Nothing is added to Tijori until you tap Save.
            </Text>
          </Pressable>
        </Pressable>
      </Modal>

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
              <Text style={{ fontSize: 13, color: p.sub }}>Each provider gets only its own previous messages. Earlier attachments are not sent again unless you attach them or retry that question.</Text>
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
