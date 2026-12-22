import type { Config } from './config';
import { getKey } from './keys';
import { aiFetch } from './net';
import { DEFAULT_GEMINI_VOICE, DEFAULT_GROK_VOICE, PAID_SPEECH_CHARS, geminiSpeak, grokSpeak, speakable } from './speech-api';
import { playAudio, speakPhone, stopSpeaking } from './voice';

/**
 * Reads an answer aloud with the voice the person picked. A paid voice that fails (no key, no credit,
 * no internet) falls back to the phone's own voice, so voice mode never goes silent, and `onNote` says why.
 */
export async function sayAloud(text: string, c: Config, onDone: () => void, onNote: (note: string) => void): Promise<void> {
  const phone = (words: string) => speakPhone(words, { ...(c.voices.phone ? { voice: c.voices.phone } : {}), ...(c.speechLang ? { lang: c.speechLang } : {}), rate: c.rate, onDone });
  const all = speakable(text);
  if (!all) {
    onDone();
    return;
  }
  if (c.voiceSource === 'phone') {
    phone(all);
    return;
  }
  const who = c.voiceSource === 'gemini' ? 'Gemini' : 'Grok';
  try {
    const key = await getKey(c.voiceSource);
    if (!key) throw new Error(`Add a ${who} API key to use ${who} voices.`);
    const words = speakable(text, PAID_SPEECH_CHARS);
    const audio = c.voiceSource === 'gemini' ? await geminiSpeak(key, c.voices.gemini ?? DEFAULT_GEMINI_VOICE, words, aiFetch) : await grokSpeak(key, c.voices.grok ?? DEFAULT_GROK_VOICE, words, aiFetch);
    await playAudio(audio, onDone);
  } catch (e) {
    onNote(`${e instanceof Error ? e.message : `${who} voice did not work.`} Using the phone's voice for now.`);
    phone(all);
  }
}

export { stopSpeaking };
