import type { Settings } from '@tijori/capture';
import { readJson, writeJson } from '../persisted';
import type { Book, Card } from './tools';
import { fileNote, openFile, type FileRef } from './files';
import type { ModelInfo, ProviderId, Turn, Usage } from './types';

/** How Khazanchi is set up on this phone. Never synced and never in a backup. */
export const KHAZANCHI_KEY = 'khazanchi';
/** The chat on this phone. */
export const KHAZANCHI_CHAT_KEY = 'khazanchiChat';
/** The model lists last fetched from each provider, so the picker opens at once. */
export const KHAZANCHI_MODELS_KEY = 'khazanchiModels';

export const LOGOS = [
  { id: 'combo', name: 'Dial + voice' },
  { id: 'dial', name: 'Dial' },
  { id: 'vault', name: 'Vault door' },
  { id: 'ring', name: 'Voice ring' },
  { id: 'keyhole', name: 'Keyhole' },
  { id: 'coin', name: 'Coin' },
  { id: 'face', name: 'Tijori face' },
  { id: 'beads', name: 'Munim beads' },
  { id: 'stack', name: 'Coin stack' },
] as const;
export type LogoId = (typeof LOGOS)[number]['id'];

/** Where the speaking voice comes from. The phone's own voices are free. Gemini and Grok voices sound more natural and cost money per use. */
export type VoiceSource = 'phone' | 'gemini' | 'grok';

export interface Config {
  provider: ProviderId;
  /** The model picked for each provider. Empty until the first fetch picks a low-cost one. */
  models: Partial<Record<ProviderId, string>>;
  logo: LogoId;
  /** Show the floating button on the main pages. */
  button: boolean;
  /** Where the button sits, as a share of the free height: 0 is the top, 1 is just above the tab bar. */
  buttonY: number;
  /** Replies appear letter by letter. */
  typing: boolean;
  /** Read every reply aloud, not only the ones asked by voice. */
  speak: boolean;
  voiceSource: VoiceSource;
  voices: Partial<Record<VoiceSource, string>>;
  /** Language for listening and for phone voices, like en-IN. Empty follows the phone. */
  speechLang: string;
  /** Speaking speed for phone voices. 1 is normal. */
  rate: number;
}

export const DEFAULT_CONFIG: Config = { provider: 'claude', models: {}, logo: 'combo', button: true, buttonY: 1, typing: true, speak: false, voiceSource: 'phone', voices: {}, speechLang: '', rate: 1 };

export const SPEECH_LANGS = [
  { id: '', name: 'Same as phone' },
  { id: 'en-IN', name: 'English (India)' },
  { id: 'hi-IN', name: 'Hindi' },
  { id: 'en-US', name: 'English (US)' },
  { id: 'en-GB', name: 'English (UK)' },
  { id: 'ar-AE', name: 'Arabic (UAE)' },
] as const;

export function readConfig(settings: Settings): Config {
  const saved = readJson<Partial<Config>>(settings, KHAZANCHI_KEY, {});
  const c = { ...DEFAULT_CONFIG, ...saved, models: { ...saved.models }, voices: { ...saved.voices } };
  if (!LOGOS.some((l) => l.id === c.logo)) c.logo = DEFAULT_CONFIG.logo;
  return c;
}

export const writeConfig = (settings: Settings, c: Config): void => writeJson(settings, KHAZANCHI_KEY, c);

export type ModelCache = Partial<Record<ProviderId, { at: string; models: ModelInfo[] }>>;

/** One message in the chat. */
export interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  at: string;
  cards?: Card[];
  /** Files that came with the question. Only their names are saved. */
  files?: FileRef[];
  usage?: Usage;
  /** Provider that handled this question or answer. Older local items without provenance stay visible, never sent. */
  provider?: ProviderId;
  /** Which model answered. */
  model?: string;
  /** Set when the answer failed. The text then holds what went wrong. */
  failed?: boolean;
  /** Asked by voice, so the answer is read aloud. */
  voice?: boolean;
}

export const KEEP_ITEMS = 80;
/** How many earlier messages go back to the model with each question. More costs more with every message. */
export const HISTORY_ITEMS = 14;

const stateOf = (status: string): string => (status === 'saved' ? 'saved it' : status === 'cancelled' ? 'cancelled it' : 'has not saved it yet');

function cardNote(c: Card): string {
  if (c.type === 'entries')
    return c.status === 'saved' ? `[You showed a list of ${c.rows.length} entries. The user saved ${c.rows.filter((r) => r.on).length} of them.]` : `[You showed a list of ${c.rows.length} entries. The user ${stateOf(c.status)}.]`;
  if (c.type === 'deposit') return `[You showed a deposit card: ${c.deposit.bank} ${c.deposit.currency} ${(c.deposit.amountMinor / 100).toFixed(2)}. The user ${stateOf(c.status)}.]`;
  if (c.type === 'import') return `[You showed a button that opens the import screen for "${c.name}".]`;
  if (c.type === 'chart') return `[You showed a chart: ${c.title}]`;
  if (c.type === 'budget') return `[You showed a budget card. The user ${c.status === 'saved' ? 'saved it' : c.status === 'cancelled' ? 'cancelled it' : 'has not saved it yet'}.]`;
  const what = `${c.draft.kind} ${c.draft.currency} ${(c.draft.minor / 100).toFixed(2)}${c.draft.merchant ? ` at ${c.draft.merchant}` : ''} on ${c.draft.date}`;
  const state = c.status === 'saved' ? 'saved it' : c.status === 'cancelled' ? 'cancelled it' : c.status === 'edited' ? 'opened it in the form to finish it there' : 'has not saved it yet';
  return `[You showed an entry card: ${what}. The user ${state}.]`;
}

/** Keep prior text/cards visible locally, but only send history from the chosen provider.
 * Old media and raw extracted file text are available only on the explicit attached question (or its retry). */
export function historyFor(items: readonly ChatItem[], provider: ProviderId, max = HISTORY_ITEMS): Turn[] {
  const latest = [...items].reverse().find(i => !i.failed);
  if (latest?.role !== 'user' || latest.provider !== provider) return [];
  const kept = items.filter(i => !i.failed && i.provider === provider).slice(-max);
  return kept
    .map((i): Turn => {
      const fresh = i === latest;
      const media = fresh ? (i.files ?? []).flatMap(f => openFile(f.id)?.media ?? []) : [];
      return { role: i.role, text: [...(i.files ?? []).map(f => fileNote(f, fresh)), i.text.trim(), ...(i.cards ?? []).map(cardNote)].filter(Boolean).join('\n'), ...(media.length ? { media } : {}) };
    })
    .filter(t => t.text);
}

/** Scope both the request's conversation and its file tools. Don't give systemPrompt/read_file
 * access to the global in-memory attachment cache: even a neutral follow-up must not leak a prior provider's file. */
export function requestContext(items: readonly ChatItem[], provider: ProviderId, book: () => Book): { history: Turn[]; book: () => Book } {
  const latest = [...items].reverse().find(i => !i.failed);
  const allowed = new Set(latest?.role === 'user' && latest.provider === provider ? latest.files?.map(f => f.id) ?? [] : []);
  return {
    history: historyFor(items, provider),
    book: () => {
      const current = book();
      return { ...current, files: (current.files ?? []).filter(f => allowed.has(f.id)) };
    },
  };
}

/** A Retry click must identify the *current tail failure*, never some later question.
 * The explicit ID is checked again after any async key lookup and pending answer flush. */
export function retryQuestion(items: readonly ChatItem[], failedId: string, provider: ProviderId): ChatItem | undefined {
  const failure = items[items.length - 1];
  const question = items[items.length - 2];
  return failure?.id === failedId && failure.failed && failure.role === 'assistant' &&
    failure.provider === provider && question?.role === 'user' && question.provider === provider ? question : undefined;
}

export const trimChat = (items: readonly ChatItem[]): ChatItem[] => items.slice(-KEEP_ITEMS);

/** "1.2k" for 1234. Token counts are how providers bill, so they show under each answer. */
export function shortCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return `${Math.round(n / 1000)}k`;
}
