import { GEMINI, call, geminiHeaders, geminiRawModels, geminiTtsModels, grokCall } from './providers';
import { AiError, type FetchLike } from './types';

/** A voice the person may pick. */
export interface VoiceOption {
  id: string;
  name: string;
  note?: string;
}

export interface Audio {
  bytes: Uint8Array;
  mime: string;
}

/** Paid voices read at most this many letters of one answer, so a long report does not cost a lot to hear. */
export const PAID_SPEECH_CHARS = 1500;

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function fromBase64(text: string): Uint8Array {
  const clean = text.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const a = B64.indexOf(clean[i]!);
    const b = B64.indexOf(clean[i + 1] ?? 'A');
    const c = clean[i + 2] ? B64.indexOf(clean[i + 2]!) : -1;
    const d = clean[i + 3] ? B64.indexOf(clean[i + 3]!) : -1;
    out[o++] = (a << 2) | (b >> 4);
    if (c >= 0) out[o++] = ((b & 15) << 4) | (c >> 2);
    if (d >= 0) out[o++] = ((c & 3) << 6) | d;
  }
  return out.subarray(0, o);
}

export function toBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = bytes[i + 1];
    const c = bytes[i + 2];
    out += B64[a >> 2]! + B64[((a & 3) << 4) | ((b ?? 0) >> 4)]! + (b === undefined ? '=' : B64[((b & 15) << 2) | ((c ?? 0) >> 6)]!) + (c === undefined ? '=' : B64[c & 63]!);
  }
  return out;
}

const isWav = (b: Uint8Array): boolean => b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46;

/** Puts a WAV header on raw 16-bit mono sound, so any player opens it. */
export function pcmToWav(pcm: Uint8Array, rate = 24_000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const tag = (at: number, s: string) => [...s].forEach((ch, i) => v.setUint8(at + i, ch.charCodeAt(0)));
  tag(0, 'RIFF');
  v.setUint32(4, 36 + pcm.length, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  tag(36, 'data');
  v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** An answer as words to say: no table lines, stars, hashes or link marks. */
export function speakable(text: string, max = Infinity): string {
  const plain = text
    .split('\n')
    .filter((l) => !/^\s*\|?[\s:|-]+\|[\s:|-]*$/.test(l))
    .map((l) =>
      l
        .replace(/^\s*#{1,6}\s*/, '')
        .replace(/^\s*(?:[-*•]|\d+[.)])\s+/, '')
        .replace(/^\s*\|/, '')
        .replace(/\|\s*$/, '')
        .replace(/\s*\|\s*/g, ', ')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/[*_`~]+/g, '')
        .trim(),
    )
    .filter(Boolean)
    .join('. ')
    .replace(/\.\s*\./g, '.')
    .replace(/([:;,])\./g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (plain.length <= max) return plain;
  const cut = plain.slice(0, max);
  const stop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('? '), cut.lastIndexOf('! '));
  return (stop > max * 0.5 ? cut.slice(0, stop + 1) : cut).trim();
}

// ---------- Gemini voices ----------

/** Gemini's built-in voices, as its docs list them. Used when the live list cannot be fetched. */
const GEMINI_VOICES: [string, string][] = [
  ['Kore', 'Firm'],
  ['Puck', 'Upbeat'],
  ['Zephyr', 'Bright'],
  ['Charon', 'Informative'],
  ['Fenrir', 'Excitable'],
  ['Leda', 'Youthful'],
  ['Aoede', 'Breezy'],
  ['Callirrhoe', 'Easy-going'],
  ['Iapetus', 'Clear'],
  ['Despina', 'Smooth'],
  ['Algieba', 'Smooth'],
  ['Algenib', 'Gravelly'],
  ['Rasalgethi', 'Informative'],
  ['Alnilam', 'Firm'],
  ['Pulcherrima', 'Forward'],
  ['Achernar', 'Soft'],
  ['Gacrux', 'Mature'],
  ['Zubenelgenubi', 'Casual'],
  ['Sadaltager', 'Knowledgeable'],
  ['Sulafat', 'Warm'],
  ['Orus', 'Firm'],
  ['Autonoe', 'Bright'],
  ['Enceladus', 'Breathy'],
  ['Umbriel', 'Easy-going'],
  ['Erinome', 'Clear'],
  ['Laomedeia', 'Upbeat'],
  ['Schedar', 'Even'],
  ['Achird', 'Friendly'],
  ['Sadachbia', 'Lively'],
  ['Vindemiatrix', 'Gentle'],
];

export const DEFAULT_GEMINI_VOICE = 'Kore';

export async function geminiVoices(key: string, fetch: FetchLike): Promise<VoiceOption[]> {
  const known: VoiceOption[] = GEMINI_VOICES.map(([id, note]) => ({ id, name: id, note }));
  if (!key) return known;
  try {
    const res = await call(fetch, `${GEMINI}/voices?type=prebuilt&page_size=100`, { headers: geminiHeaders(key) }, 'Gemini');
    const list = ((await res.json()) as { voices?: Record<string, unknown>[] }).voices ?? [];
    for (const v of list) {
      const raw = v.voiceName ?? v.voice_name ?? v.displayName ?? v.name;
      const id = typeof raw === 'string' ? raw.replace(/^voices\//, '') : '';
      if (id && /^[A-Za-z][A-Za-z0-9_-]*$/.test(id) && !known.some((k) => k.id.toLowerCase() === id.toLowerCase())) known.push({ id, name: id });
    }
  } catch {
    // The built-in list still works.
  }
  return known;
}

let ttsModel: { key: string; id: string } | null = null;

async function geminiTtsModel(key: string, fetch: FetchLike): Promise<string> {
  if (ttsModel?.key === key) return ttsModel.id;
  const all = geminiTtsModels(await geminiRawModels(key, fetch));
  const id = (all.find((m) => /flash/.test(m.id) && !/lite|preview/.test(m.id)) ?? all.find((m) => /flash/.test(m.id)) ?? all[0])?.id;
  if (!id) throw new AiError('This Gemini key has no speech model. Pick another voice source.');
  ttsModel = { key, id };
  return id;
}

export async function geminiSpeak(key: string, voice: string, text: string, fetch: FetchLike): Promise<Audio> {
  const model = await geminiTtsModel(key, fetch);
  const url = `${GEMINI}/models/${encodeURIComponent(model)}:generateContent`;
  const body = (voiceConfig: unknown) => JSON.stringify({ contents: [{ role: 'user', parts: [{ text }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig } } });
  const post = (voiceConfig: unknown) => call(fetch, url, { method: 'POST', headers: geminiHeaders(key), body: body(voiceConfig) }, 'Gemini');
  let res;
  try {
    res = await post({ prebuiltVoiceConfig: { voiceName: voice } });
  } catch (e) {
    // Gemini's docs show two shapes for the voice. Try the other one before giving up.
    if (!(e instanceof AiError) || e.status !== 400) throw e;
    res = await post({ voice });
  }
  const j = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[] };
  const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!part?.data) throw new AiError('Gemini sent no sound. Try again or pick another voice.');
  const bytes = fromBase64(part.data);
  if (isWav(bytes)) return { bytes, mime: 'audio/wav' };
  const rate = Number(/rate=(\d+)/.exec(part.mimeType ?? '')?.[1] ?? 24_000);
  return { bytes: pcmToWav(bytes, rate), mime: 'audio/wav' };
}

// ---------- Grok voices ----------

const GROK_VOICES: VoiceOption[] = [
  { id: 'eve', name: 'Eve' },
  { id: 'ara', name: 'Ara' },
  { id: 'rex', name: 'Rex' },
  { id: 'sal', name: 'Sal' },
  { id: 'leo', name: 'Leo' },
];

export const DEFAULT_GROK_VOICE = 'eve';

export async function grokVoices(key: string, fetch: FetchLike): Promise<VoiceOption[]> {
  if (!key) return GROK_VOICES;
  try {
    const res = await grokCall(fetch, '/tts/voices', { headers: { authorization: `Bearer ${key}` } });
    const list = ((await res.json()) as { voices?: { voice_id?: string; name?: string }[] }).voices ?? [];
    const live = list.filter((v) => v.voice_id).map((v) => ({ id: v.voice_id!, name: v.name ?? v.voice_id! }));
    return live.length ? live : GROK_VOICES;
  } catch {
    return GROK_VOICES;
  }
}

export async function grokSpeak(key: string, voice: string, text: string, fetch: FetchLike): Promise<Audio> {
  const res = await grokCall(fetch, '/tts', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` }, body: JSON.stringify({ text, voice_id: voice, language: 'auto' }) });
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (!bytes.length) throw new AiError('Grok sent no sound. Try again or pick another voice.');
  return { bytes, mime: 'audio/mpeg' };
}
