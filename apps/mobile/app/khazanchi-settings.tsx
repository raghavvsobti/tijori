import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { FormSwitch } from '../components/form';
import { Glyph } from '../components/khazanchi/chat-parts';
import { KhazanchiLogo, type LogoState } from '../components/khazanchi/logo';
import { ModelList } from '../components/khazanchi/model-list';
import { Text, TextInput } from '../components/text';
import { Card, Chip, GroupLabel, Icon, NavLink, Segmented, SheetScreen, noOutline } from '../components/ui';
import { useAppState } from '../lib/app-state';
import { KHAZANCHI_CHAT_KEY, LOGOS, SPEECH_LANGS, type VoiceSource } from '../lib/khazanchi/config';
import { KEYS_LOCKED, getKey, setKey } from '../lib/khazanchi/keys';
import { aiFetch } from '../lib/khazanchi/net';
import { sayAloud, stopSpeaking } from '../lib/khazanchi/speak';
import { DEFAULT_GEMINI_VOICE, DEFAULT_GROK_VOICE, geminiVoices, grokVoices, type VoiceOption } from '../lib/khazanchi/speech-api';
import { PROVIDERS, providerName, type ProviderId } from '../lib/khazanchi/types';
import { useConfig } from '../lib/khazanchi/use-config';
import { phoneVoices } from '../lib/khazanchi/voice';
import { writeJson } from '../lib/persisted';
import { useTheme } from '../lib/theme';

type Keys = Record<ProviderId, string>;
const STATES: { key: LogoState; label: string }[] = [
  { key: 'idle', label: 'Waiting' },
  { key: 'thinking', label: 'Thinking' },
  { key: 'speaking', label: 'Speaking' },
  { key: 'listening', label: 'Listening' },
];
const SOURCES: { key: VoiceSource; label: string }[] = [
  { key: 'phone', label: 'Phone' },
  { key: 'gemini', label: 'Gemini' },
  { key: 'grok', label: 'Grok' },
];
const SAMPLE = 'Namaste. I am Khazanchi. This is how I sound.';

/** Everything about Khazanchi that can be changed: the AI, its key and model, the logo, the button, and the voice. */
export default function KhazanchiSettings() {
  const router = useRouter();
  const { p } = useTheme();
  const { settings } = useAppState();
  const [config, change] = useConfig();
  const [keys, setKeys] = useState<Keys>({ claude: '', gemini: '', grok: '' });
  const [typed, setTyped] = useState('');
  const [keyNote, setKeyNote] = useState('');
  const [preview, setPreview] = useState<LogoState>('thinking');
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [testing, setTesting] = useState<string | null>(null);
  const [voiceNote, setVoiceNote] = useState('');
  const [cleared, setCleared] = useState(false);

  useEffect(() => {
    void Promise.all(PROVIDERS.map((x) => getKey(x.id))).then((v) => setKeys({ claude: v[0] ?? '', gemini: v[1] ?? '', grok: v[2] ?? '' }));
    return () => stopSpeaking();
  }, []);

  const provider = PROVIDERS.find((x) => x.id === config.provider)!;
  const key = keys[config.provider];
  const source = config.voiceSource;
  const sourceKey = source === 'phone' ? 'none' : keys[source];

  useEffect(() => {
    let live = true;
    setVoices(null);
    const load = source === 'phone' ? phoneVoices(config.speechLang) : source === 'gemini' ? geminiVoices(keys.gemini, aiFetch) : grokVoices(keys.grok, aiFetch);
    void load.then((v) => live && setVoices(v)).catch(() => live && setVoices([]));
    return () => {
      live = false;
    };
    // The list depends on where the voice comes from, its key, and for phone voices the language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, sourceKey, config.speechLang]);

  const saveKey = async () => {
    const v = typed.trim();
    if (v.length < 12 || /\s/.test(v)) {
      setKeyNote('That does not look like an API key. Paste the whole key, with no spaces.');
      return;
    }
    try {
      await setKey(config.provider, v);
      setKeys({ ...keys, [config.provider]: v });
      setTyped('');
      setKeyNote('');
    } catch (e) {
      setKeyNote(e instanceof Error && /newest app/.test(e.message) ? e.message : 'Could not save the key on this phone. Try again.');
    }
  };

  const removeKey = async () => {
    await setKey(config.provider, '').catch(() => undefined);
    setKeys({ ...keys, [config.provider]: '' });
  };

  const open = (url: string) => (Platform.OS === 'web' ? void window.open(url, '_blank', 'noopener') : void Linking.openURL(url));
  const chosenVoice = config.voices[source] ?? (source === 'gemini' ? DEFAULT_GEMINI_VOICE : source === 'grok' ? DEFAULT_GROK_VOICE : '');

  const test = useCallback(
    (id: string) => {
      setVoiceNote('');
      if (testing === id) {
        stopSpeaking();
        setTesting(null);
        return;
      }
      setTesting(id);
      void sayAloud(SAMPLE, { ...config, voices: { ...config.voices, [source]: id } }, () => setTesting((cur) => (cur === id ? null : cur)), setVoiceNote);
    },
    [config, source, testing],
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/khazanchi' as never));
  const field = { minHeight: 48, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: p.text, backgroundColor: p.fill };

  return (
    <SheetScreen title="Khazanchi" testID="khazanchi-settings.screen" left={<NavLink label="Done" onPress={close} bold testID="khazanchi-settings.done" />}>
      <GroupLabel>AI</GroupLabel>
      <Segmented options={PROVIDERS.map((x) => ({ key: x.id, label: x.name }))} value={config.provider} onChange={(id) => (setTyped(''), setKeyNote(''), change({ provider: id }))} testID="khazanchi-settings.provider" />
      <Card style={{ padding: 14, gap: 10 }}>
        {key ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Icon name="key" size={20} color={p.pos} />
            <View style={{ flex: 1 }}>
              <Text testID="khazanchi-settings.key-saved" style={{ fontSize: 16, fontWeight: '700', color: p.text }}>{`${provider.name} key saved`}</Text>
              <Text style={{ fontSize: 13, color: p.sub }}>{`Ends with ${key.slice(-4)}`}</Text>
            </View>
            <Pressable hitSlop={10} onPress={() => void removeKey()} testID="khazanchi-settings.key-remove">
              <Text style={{ fontSize: 15, fontWeight: '600', color: p.neg }}>Remove</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <Text style={{ fontSize: 15, lineHeight: 21, color: p.text }}>{`Paste your ${provider.name} API key. You get it from ${provider.maker}.`}</Text>
            <TextInput
              testID="khazanchi-settings.key"
              value={typed}
              onChangeText={(v) => (setTyped(v), setKeyNote(''))}
              placeholder={provider.keyHint}
              placeholderTextColor={p.sub2}
              secureTextEntry
              autoCapitalize="none"
              autoCorrect={false}
              style={[field, noOutline]}
            />
            {keyNote ? <Text style={{ fontSize: 13, color: p.neg }}>{keyNote}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Pressable
                testID="khazanchi-settings.key-save"
                onPress={() => void saveKey()}
                style={{ height: 44, paddingHorizontal: 20, borderRadius: 14, backgroundColor: typed.trim() ? p.accent : p.off, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ fontSize: 15, fontWeight: '700', color: p.onAccent }}>Save key</Text>
              </Pressable>
              <Pressable hitSlop={10} onPress={() => open(provider.keySite)}>
                <Text style={{ fontSize: 15, fontWeight: '600', color: p.link }}>Get a key</Text>
              </Pressable>
            </View>
          </>
        )}
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>
          {KEYS_LOCKED ? "The key stays in this phone's locked storage. It is never in a backup, in the cloud, or shared with family." : 'The key stays in this browser only. Use a key with a low spending limit here.'}
        </Text>
        <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub }}>{`${provider.maker} bills you for each message. Smaller models cost less. Tijori shows the tokens used under each answer.`}</Text>
      </Card>

      <GroupLabel>{`${providerName(config.provider)} model`}</GroupLabel>
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        <ModelList key={config.provider} provider={config.provider} apiKey={key} selected={config.models[config.provider]} onPick={(id) => change({ models: { ...config.models, [config.provider]: id } })} />
      </Card>

      <GroupLabel>Logo</GroupLabel>
      <Card style={{ padding: 14, gap: 14 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 }}>
          {LOGOS.map((l) => {
            const on = l.id === config.logo;
            return (
              <Pressable key={l.id} testID={`khazanchi-settings.logo.${l.id}`} accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={() => change({ logo: l.id })} style={{ width: '33.33%', alignItems: 'center', gap: 6 }}>
                <View style={{ padding: 3, borderRadius: 40, borderWidth: 2.5, borderColor: on ? p.accent : 'transparent' }}>
                  <KhazanchiLogo id={l.id} size={60} state={on ? preview : 'idle'} still={!on} />
                </View>
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: on ? '700' : '400', color: on ? p.text : p.sub }}>
                  {l.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={{ fontSize: 13, color: p.sub }}>See how the chosen logo moves:</Text>
        <Segmented options={STATES} value={preview} onChange={setPreview} />
      </Card>
      <Card style={{ padding: 0 }}>
        <FormSwitch label="Floating button" hint="On the main pages. Drag it up or down to move it." value={config.button} onChange={(v) => change({ button: v })} />
        <FormSwitch label="Typing effect" hint="Answers appear letter by letter" value={config.typing} onChange={(v) => change({ typing: v })} last />
      </Card>

      <GroupLabel>Voice</GroupLabel>
      <Card style={{ padding: 0 }}>
        <FormSwitch label="Read every answer aloud" hint="Off: only answers to questions you ask by voice are read" value={config.speak} onChange={(v) => change({ speak: v })} last />
      </Card>
      <Segmented options={SOURCES} value={source} onChange={(v) => (stopSpeaking(), setTesting(null), setVoiceNote(''), change({ voiceSource: v }))} testID="khazanchi-settings.voice-source" />
      <Text style={{ fontSize: 13, lineHeight: 18, color: p.sub, paddingHorizontal: 4 }}>
        {source === 'phone'
          ? "Your phone's own voices. Free, and they work without a key."
          : `${source === 'gemini' ? 'Gemini' : 'Grok'} voices sound more natural. They use your ${source === 'gemini' ? 'Gemini' : 'Grok'} key and cost money for each answer read. Long answers are read up to about 1,500 letters.`}
      </Text>
      {source !== 'phone' && !keys[source] ? (
        <Text style={{ fontSize: 13, color: p.neg, paddingHorizontal: 4 }}>{`Add a ${source === 'gemini' ? 'Gemini' : 'Grok'} API key above to use these voices. Until then the phone's voice is used.`}</Text>
      ) : null}
      {voiceNote ? <Text style={{ fontSize: 13, color: p.neg, paddingHorizontal: 4 }}>{voiceNote}</Text> : null}
      <Card style={{ padding: 0, overflow: 'hidden' }}>
        {voices === null ? (
          <View style={{ padding: 16, alignItems: 'center' }}>
            <ActivityIndicator color={p.sub} />
          </View>
        ) : voices.length === 0 ? (
          <Text style={{ fontSize: 14, color: p.sub, padding: 14 }}>{source === 'phone' ? 'No voices found for this language. Pick another language, or add voices in the phone\u2019s text-to-speech settings.' : 'No voices found.'}</Text>
        ) : (
          <>
            {source === 'phone' ? (
              <VoiceRow name="Phone default" note="The voice your phone uses" on={!chosenVoice} playing={testing === ''} onPick={() => change({ voices: { ...config.voices, phone: '' } })} onTest={() => test('')} last={false} />
            ) : null}
            {voices.map((v, i) => (
              <VoiceRow
                key={v.id}
                name={v.name}
                note={v.note}
                on={v.id === chosenVoice}
                playing={testing === v.id}
                onPick={() => change({ voices: { ...config.voices, [source]: v.id } })}
                onTest={() => test(v.id)}
                last={i === voices.length - 1}
              />
            ))}
          </>
        )}
      </Card>
      <Text style={{ fontSize: 13, color: p.sub, paddingHorizontal: 4 }}>Language you speak to Khazanchi in:</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {SPEECH_LANGS.map((l) => (
          <Chip key={l.id || 'auto'} label={l.name} on={config.speechLang === l.id} onPress={() => change({ speechLang: l.id })} />
        ))}
      </View>

      <GroupLabel>Privacy</GroupLabel>
      <Card style={{ padding: 14, gap: 8 }}>
        <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>
          To answer, Khazanchi sends your question and the numbers it looks up to the AI you chose. It sends only what the question needs. The names of your accounts and categories go with every question, so entries land in the right place.
        </Text>
        <Text style={{ fontSize: 14, lineHeight: 20, color: p.text }}>Nothing is saved to your ledger until you tap Save on a card. Khazanchi cannot edit or delete entries. Talk about investments is information, not financial advice.</Text>
      </Card>
      <Card style={{ padding: 0 }}>
        <Pressable
          testID="khazanchi-settings.clear"
          onPress={() => {
            writeJson(settings, KHAZANCHI_CHAT_KEY, []);
            setCleared(true);
          }}
          style={{ minHeight: 50, paddingHorizontal: 16, justifyContent: 'center' }}
        >
          <Text style={{ fontSize: 17, color: cleared ? p.sub : p.neg }}>{cleared ? 'Chat cleared' : 'Clear the chat'}</Text>
        </Pressable>
      </Card>
    </SheetScreen>
  );
}

function VoiceRow({ name, note, on, playing, onPick, onTest, last }: { name: string; note?: string | undefined; on: boolean; playing: boolean; onPick: () => void; onTest: () => void; last: boolean }) {
  const { p } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingLeft: 14, paddingRight: 6, borderBottomWidth: last ? 0 : 0.5, borderBottomColor: p.sep }}>
      <Pressable accessibilityRole="radio" accessibilityState={{ selected: on }} onPress={onPick} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
        <View style={{ width: 20, alignItems: 'center' }}>{on ? <Icon name="check" size={18} color={p.accent} width={2.6} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 16, fontWeight: on ? '700' : '400', color: p.text }}>{name}</Text>
          {note ? <Text style={{ fontSize: 12, color: p.sub }}>{note}</Text> : null}
        </View>
      </Pressable>
      <Pressable accessibilityLabel={playing ? `Stop ${name}` : `Hear ${name}`} onPress={onTest} hitSlop={6} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
        <Glyph name={playing ? 'stop' : 'speaker'} size={19} color={playing ? p.accent : p.sub} />
      </Pressable>
    </View>
  );
}
