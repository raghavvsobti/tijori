import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import type * as SpeechModule from 'expo-speech';
import { canHearSpeech, hearSpeech, type SpeechHandlers } from '../../modules/sms-reader';
import type { Audio, VoiceOption } from './speech-api';

type SpeechApi = typeof SpeechModule;
let speechApi: SpeechApi | null | undefined;

/** Loaded on first use. An app installed before Khazanchi has no speech built in: it must stay quiet, not crash. */
function speech(): SpeechApi | null {
  if (speechApi === undefined) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      speechApi = require('expo-speech') as SpeechApi;
    } catch {
      speechApi = null;
    }
  }
  return speechApi;
}

/** Listening and speaking on the phone. The web build uses voice.ts. */
export const canListen = (): boolean => canHearSpeech();

let stopHearing: ((discard?: boolean) => void) | null = null;

export async function listen(lang: string, h: SpeechHandlers): Promise<void> {
  stopListening(true);
  stopHearing = await hearSpeech(lang, {
    onPartial: h.onPartial,
    onFinal: (t) => {
      stopHearing = null;
      h.onFinal(t);
    },
    onError: (m) => {
      stopHearing = null;
      h.onError(m);
    },
  });
}

/** Stops listening. With `discard`, what was heard so far is thrown away. */
export function stopListening(discard = false): void {
  const stop = stopHearing;
  if (discard) stopHearing = null;
  stop?.(discard);
}

const LANG_NAMES: Record<string, string> = { en: 'English', hi: 'Hindi', ar: 'Arabic', ur: 'Urdu', pa: 'Punjabi', gu: 'Gujarati', mr: 'Marathi', ta: 'Tamil', te: 'Telugu', bn: 'Bengali', ml: 'Malayalam', kn: 'Kannada' };
const REGIONS: Record<string, string> = { IN: 'India', US: 'US', GB: 'UK', AU: 'Australia', AE: 'UAE', NG: 'Nigeria' };

/** The phone's own voices for a language, with names a person can read. Phones name them like "en-in-x-ene-network". */
export async function phoneVoices(lang: string): Promise<VoiceOption[]> {
  const Speech = speech();
  if (!Speech) return [];
  let all: SpeechModule.Voice[] = [];
  try {
    all = await Speech.getAvailableVoicesAsync();
  } catch {
    return [];
  }
  const want = lang ? [lang.slice(0, 2).toLowerCase()] : ['en', 'hi'];
  const region = lang.split('-')[1]?.toUpperCase();
  const picked = all
    .filter((v) => want.includes(v.language.slice(0, 2).toLowerCase()))
    .sort((a, b) => {
      // The chosen country first, then India (most Tijori users), then the rest by name.
      const rank = (v: SpeechModule.Voice) => (region && v.language.toUpperCase().endsWith(region) ? 0 : /IN$/i.test(v.language) ? 1 : 2);
      return rank(a) - rank(b) || a.language.localeCompare(b.language) || a.identifier.localeCompare(b.identifier);
    })
    .slice(0, 40);
  const seen = new Map<string, number>();
  return picked.map((v) => {
    const [l = '', r = ''] = v.language.replace('_', '-').split('-');
    const place = `${LANG_NAMES[l.toLowerCase()] ?? l}${r ? ` (${REGIONS[r.toUpperCase()] ?? r.toUpperCase()})` : ''}`;
    const n = (seen.get(place) ?? 0) + 1;
    seen.set(place, n);
    const online = /network/i.test(v.identifier);
    return { id: v.identifier, name: `${place} ${n}`, note: online ? 'Needs internet' : v.quality === Speech.VoiceQuality.Enhanced ? 'On this phone, better quality' : 'On this phone' };
  });
}

let player: AudioPlayer | null = null;
let token = 0;

export function stopSpeaking(): void {
  token++;
  void speech()
    ?.stop()
    .catch(() => undefined);
  try {
    player?.pause();
    player?.remove();
  } catch {
    // already gone
  }
  player = null;
}

export function speakPhone(text: string, o: { voice?: string; lang?: string; rate?: number; onDone: () => void }): void {
  stopSpeaking();
  const mine = ++token;
  const done = () => {
    if (mine === token) o.onDone();
  };
  const Speech = speech();
  if (!Speech) {
    done();
    return;
  }
  Speech.speak(text.slice(0, Speech.maxSpeechInputLength), {
    ...(o.voice ? { voice: o.voice } : {}),
    ...(o.lang ? { language: o.lang } : {}),
    rate: o.rate ?? 1,
    onDone: done,
    onStopped: done,
    onError: done,
  });
}

/** Plays sound a provider made. It is written to the cache first, because the player reads files. */
export async function playAudio(a: Audio, onDone: () => void): Promise<void> {
  stopSpeaking();
  const mine = ++token;
  const file = new File(Paths.cache, `khazanchi-voice.${a.mime === 'audio/mpeg' ? 'mp3' : 'wav'}`);
  try {
    if (file.exists) file.delete();
    file.create();
    await file.write(a.bytes);
    if (mine !== token) return;
    await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', shouldPlayInBackground: false }).catch(() => undefined);
    const p = createAudioPlayer({ uri: file.uri });
    player = p;
    let ended = false;
    p.addListener('playbackStatusUpdate', (s) => {
      if (!s.didJustFinish || ended) return;
      ended = true;
      if (mine !== token) return;
      try {
        p.remove();
      } catch {
        // already gone
      }
      if (player === p) player = null;
      onDone();
    });
    p.play();
  } catch (e) {
    if (mine === token) onDone();
    throw e;
  }
}
