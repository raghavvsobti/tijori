import type { Audio as Sound, VoiceOption } from './speech-api';

/** Listening and speaking in a browser, with the browser's own speech tools. The phone build uses voice.native.ts. */
export interface SpeechHandlers {
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onError: (message: string) => void;
}

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

const w = (): (Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition }) | null => (typeof window === 'undefined' ? null : window);
const Recognizer = (): (new () => Recognition) | undefined => w()?.SpeechRecognition ?? w()?.webkitSpeechRecognition;

export const canListen = (): boolean => !!Recognizer();

let active: Recognition | null = null;

export async function listen(lang: string, h: SpeechHandlers): Promise<void> {
  stopListening(true);
  const R = Recognizer();
  if (!R) {
    h.onError('This browser cannot listen. Try Chrome, or type your question.');
    return;
  }
  const r = new R();
  active = r;
  if (lang) r.lang = lang;
  r.interimResults = true;
  r.continuous = false;
  let heard = '';
  let finished = false;
  const finish = (fn: () => void) => {
    if (finished) return;
    finished = true;
    if (active === r) active = null;
    fn();
  };
  r.onresult = (e) => {
    heard = Array.from(e.results)
      .map((res) => res[0]?.transcript ?? '')
      .join(' ')
      .trim();
    if (heard) h.onPartial(heard);
  };
  r.onerror = (e) =>
    finish(() => h.onError(e.error === 'not-allowed' ? 'The browser blocked the microphone. Allow it for this site.' : e.error === 'no-speech' ? 'I did not hear anything. Tap the mic and try again.' : 'Listening stopped. Try again.'));
  r.onend = () => finish(() => h.onFinal(heard));
  try {
    r.start();
  } catch {
    finish(() => h.onError('Listening could not start. Try again.'));
  }
}

export function stopListening(discard = false): void {
  const r = active;
  if (!r) return;
  if (discard) {
    r.onresult = null;
    r.onerror = null;
    r.onend = null;
    active = null;
    r.abort();
  } else r.stop();
}

const synth = (): SpeechSynthesis | null => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null);

export async function phoneVoices(lang: string): Promise<VoiceOption[]> {
  const s = synth();
  if (!s) return [];
  let all = s.getVoices();
  // Browsers load voices a moment after the page opens.
  if (!all.length) {
    await new Promise((r) => setTimeout(r, 300));
    all = s.getVoices();
  }
  const want = lang ? [lang.slice(0, 2).toLowerCase()] : ['en', 'hi'];
  return all
    .filter((v) => want.includes(v.lang.slice(0, 2).toLowerCase()))
    .slice(0, 40)
    .map((v) => ({ id: v.voiceURI, name: v.name, note: v.localService ? 'On this device' : 'Needs internet' }));
}

let playing: HTMLAudioElement | null = null;
let token = 0;

export function stopSpeaking(): void {
  token++;
  synth()?.cancel();
  if (playing) {
    playing.pause();
    playing = null;
  }
}

export function speakPhone(text: string, o: { voice?: string; lang?: string; rate?: number; onDone: () => void }): void {
  stopSpeaking();
  const s = synth();
  if (!s) {
    o.onDone();
    return;
  }
  const mine = ++token;
  const u = new SpeechSynthesisUtterance(text);
  const v = o.voice ? s.getVoices().find((x) => x.voiceURI === o.voice) : undefined;
  if (v) u.voice = v;
  if (o.lang) u.lang = o.lang;
  u.rate = o.rate ?? 1;
  const done = () => {
    if (mine === token) o.onDone();
  };
  u.onend = done;
  u.onerror = done;
  s.speak(u);
}

export async function playAudio(a: Sound, onDone: () => void): Promise<void> {
  stopSpeaking();
  const mine = ++token;
  const url = URL.createObjectURL(new Blob([a.bytes as BlobPart], { type: a.mime }));
  const el = new Audio(url);
  playing = el;
  const done = () => {
    URL.revokeObjectURL(url);
    if (playing === el) playing = null;
    if (mine === token) onDone();
  };
  el.onended = done;
  el.onerror = done;
  await el.play();
}
