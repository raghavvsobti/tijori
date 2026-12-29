import { failure, readEvents } from './sse';
import { AiError, type FetchLike, type FetchResponse, type Media, type ModelInfo, type ProviderId, type Reply, type Session, type StartOptions, type ToolCall, type ToolDef, type Turn, type Usage } from './types';

type Init = NonNullable<Parameters<FetchLike>[1]>;
type Obj = Record<string, unknown>;

const JSON_HEADERS = { 'content-type': 'application/json' };
// Room for a list of about 40 entries read from a statement.
const MAX_OUT = 8192;

const isAbort = (e: unknown): boolean => (e as { name?: string } | null)?.name === 'AbortError';

function parseArgs(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** One request. A dead network and a refused request both come back as words a person can act on. */
export async function call(fetch: FetchLike, url: string, init: Init, provider: string): Promise<FetchResponse> {
  let res: FetchResponse;
  try {
    res = await fetch(url, init);
  } catch (e) {
    if (isAbort(e)) throw e;
    throw new AiError(`Could not reach ${provider}. Check your internet.`);
  }
  if (!res.ok) throw await failure(res, provider);
  return res;
}

/** Earlier messages the provider will accept: no empty ones, and the first one is from the person. */
function clean(history: readonly Turn[]): Turn[] {
  const kept = history.filter((t) => t.text.trim());
  const first = kept.findIndex((t) => t.role === 'user');
  return first < 0 ? [] : kept.slice(first);
}

// ---------- Claude ----------

const CLAUDE = 'https://api.anthropic.com/v1';
// The last header lets the web app call Claude straight from the browser. The key is the person's own.
const claudeHeaders = (key: string) => ({ ...JSON_HEADERS, 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' });

async function claudeModels(key: string, fetch: FetchLike): Promise<ModelInfo[]> {
  const res = await call(fetch, `${CLAUDE}/models?limit=1000`, { headers: claudeHeaders(key) }, 'Claude');
  const j = (await res.json()) as { data?: { id: string; display_name?: string }[] };
  return (j.data ?? []).map((m) => ({ id: m.id, name: m.display_name ?? m.id }));
}

const claudeMedia = (m: Media): Obj => ({ type: m.mime === 'application/pdf' ? 'document' : 'image', source: { type: 'base64', media_type: m.mime, data: m.data } });

function claudeStart(o: StartOptions): Session {
  const messages: Obj[] = clean(o.history).map((t) => ({ role: t.role, content: t.media?.length ? [...t.media.map(claudeMedia), { type: 'text', text: t.text }] : t.text }));
  return {
    async send(onText) {
      const body = {
        model: o.model,
        max_tokens: MAX_OUT,
        system: o.system,
        messages,
        stream: true,
        ...(o.tools.length ? { tools: o.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters })) } : {}),
      };
      const res = await call(o.fetch, `${CLAUDE}/messages`, { method: 'POST', headers: claudeHeaders(o.key), body: JSON.stringify(body), ...(o.signal ? { signal: o.signal } : {}) }, 'Claude');
      const blocks: (Obj & { _json?: string })[] = [];
      const usage: Usage = { input: 0, output: 0 };
      let text = '';
      let failed = '';
      await readEvents(res, (ev) => {
        const type = ev.type;
        if (type === 'message_start') usage.input = Number(((ev.message as Obj | undefined)?.usage as Obj | undefined)?.input_tokens ?? 0);
        else if (type === 'content_block_start') blocks[Number(ev.index)] = { ...(ev.content_block as Obj), _json: '' };
        else if (type === 'content_block_delta') {
          const block = blocks[Number(ev.index)];
          const d = ev.delta as Obj;
          if (!block || !d) return;
          if (d.type === 'text_delta' && typeof d.text === 'string') {
            block.text = String(block.text ?? '') + d.text;
            text += d.text;
            onText(d.text);
          } else if (d.type === 'input_json_delta') block._json = (block._json ?? '') + String(d.partial_json ?? '');
          else if (d.type === 'thinking_delta') block.thinking = String(block.thinking ?? '') + String(d.thinking ?? '');
          else if (d.type === 'signature_delta') block.signature = String(block.signature ?? '') + String(d.signature ?? '');
        } else if (type === 'message_delta') usage.output = Number((ev.usage as Obj | undefined)?.output_tokens ?? usage.output);
        else if (type === 'error') failed = String((ev.error as Obj | undefined)?.message ?? 'Claude stopped with an error.');
      });
      if (failed) throw new AiError(`Claude: ${failed}`);
      const calls: ToolCall[] = [];
      const content = blocks
        .filter((b): b is Obj & { _json?: string } => !!b)
        .map(({ _json, ...b }) => {
          if (b.type !== 'tool_use') return b;
          const args = parseArgs(_json ?? '');
          calls.push({ id: String(b.id), name: String(b.name), args });
          return { ...b, input: args };
        })
        .filter((b) => b.type !== 'text' || String(b.text ?? '').length > 0);
      if (content.length) messages.push({ role: 'assistant', content });
      return { text, calls, usage };
    },
    addResults(results) {
      messages.push({ role: 'user', content: results.map((r) => ({ type: 'tool_result', tool_use_id: r.call.id, content: r.result })) });
    },
  };
}

// ---------- Gemini ----------

export const GEMINI = 'https://generativelanguage.googleapis.com/v1beta';
export const geminiHeaders = (key: string) => ({ ...JSON_HEADERS, 'x-goog-api-key': key });

interface GeminiModel {
  name: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}

export async function geminiRawModels(key: string, fetch: FetchLike): Promise<GeminiModel[]> {
  const res = await call(fetch, `${GEMINI}/models?pageSize=1000`, { headers: geminiHeaders(key) }, 'Gemini');
  return ((await res.json()) as { models?: GeminiModel[] }).models ?? [];
}

const version = (id: string): number => Number(/-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
const newestFirst = (a: ModelInfo, b: ModelInfo): number => version(b.id) - version(a.id) || a.id.localeCompare(b.id);
const NOT_CHAT = /tts|image|embedding|live|audio|robotics|computer-use|aqa/;

export function geminiChatModels(raw: readonly GeminiModel[]): ModelInfo[] {
  return raw
    .map((m) => ({ id: m.name.replace(/^models\//, ''), name: m.displayName ?? m.name, methods: m.supportedGenerationMethods ?? [] }))
    .filter((m) => m.id.startsWith('gemini') && m.methods.includes('generateContent') && !NOT_CHAT.test(m.id))
    .map(({ id, name }) => ({ id, name }))
    .sort(newestFirst);
}

/** Gemini models that turn text into speech, newest first. */
export function geminiTtsModels(raw: readonly GeminiModel[]): ModelInfo[] {
  return raw
    .map((m) => ({ id: m.name.replace(/^models\//, ''), name: m.displayName ?? m.name }))
    .filter((m) => m.id.startsWith('gemini') && /tts/.test(m.id))
    .sort(newestFirst);
}

function geminiStart(o: StartOptions): Session {
  const contents: Obj[] = clean(o.history).map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [...(t.media ?? []).map((m) => ({ inlineData: { mimeType: m.mime, data: m.data } })), { text: t.text }] }));
  return {
    async send(onText) {
      const body = {
        systemInstruction: { parts: [{ text: o.system }] },
        contents,
        ...(o.tools.length ? { tools: [{ functionDeclarations: o.tools.map((t) => ({ name: t.name, description: t.description, ...(Object.keys(t.parameters.properties).length ? { parameters: t.parameters } : {}) })) }] } : {}),
      };
      const url = `${GEMINI}/models/${encodeURIComponent(o.model)}:streamGenerateContent?alt=sse`;
      const res = await call(o.fetch, url, { method: 'POST', headers: geminiHeaders(o.key), body: JSON.stringify(body), ...(o.signal ? { signal: o.signal } : {}) }, 'Gemini');
      const parts: Obj[] = [];
      const calls: ToolCall[] = [];
      const usage: Usage = { input: 0, output: 0 };
      let text = '';
      let failed = '';
      await readEvents(res, (ev) => {
        const err = ev.error as Obj | undefined;
        if (err) failed = String(err.message ?? 'Gemini stopped with an error.');
        const blocked = (ev.promptFeedback as Obj | undefined)?.blockReason;
        if (blocked) failed = `Gemini would not answer this (${String(blocked)}).`;
        const um = ev.usageMetadata as Obj | undefined;
        if (um) {
          usage.input = Number(um.promptTokenCount ?? usage.input);
          usage.output = Number(um.candidatesTokenCount ?? 0) + Number(um.thoughtsTokenCount ?? 0);
        }
        const got = ((ev.candidates as Obj[] | undefined)?.[0]?.content as Obj | undefined)?.parts as Obj[] | undefined;
        for (const part of got ?? []) {
          const fc = part.functionCall as Obj | undefined;
          if (fc) {
            calls.push({ id: typeof fc.id === 'string' && fc.id ? fc.id : `g_${calls.length}`, name: String(fc.name), args: (fc.args as Record<string, unknown> | undefined) ?? {} });
            parts.push(part);
            continue;
          }
          const plain = typeof part.text === 'string' && !part.thought && !part.thoughtSignature;
          if (plain) {
            text += part.text as string;
            onText(part.text as string);
            const last = parts[parts.length - 1];
            // Words arrive in pieces. Join them, but never touch a part that carries a signature: Gemini wants those back as sent.
            if (last && typeof last.text === 'string' && !last.thought && !last.thoughtSignature && !last.functionCall) last.text = (last.text as string) + (part.text as string);
            else parts.push({ ...part });
          } else parts.push(part);
        }
      });
      if (failed) throw new AiError(failed.startsWith('Gemini') ? failed : `Gemini: ${failed}`);
      if (parts.length) contents.push({ role: 'model', parts });
      return { text, calls, usage };
    },
    addResults(results) {
      contents.push({
        role: 'user',
        parts: results.map((r) => ({ functionResponse: { name: r.call.name, ...(r.call.id.startsWith('g_') ? {} : { id: r.call.id }), response: { result: r.result } } })),
      });
    },
  };
}

// ---------- Grok ----------

// xAI moved its docs to grok.com. Both addresses are tried, and the one that answers is remembered.
const GROK_HOSTS = ['https://api.x.ai/v1', 'https://api.grok.com/v1'];
let grokHost = 0;
const grokHeaders = (key: string) => ({ ...JSON_HEADERS, authorization: `Bearer ${key}` });

export async function grokCall(fetch: FetchLike, path: string, init: Init): Promise<FetchResponse> {
  for (let i = 0; i < GROK_HOSTS.length; i++) {
    const at = (grokHost + i) % GROK_HOSTS.length;
    let res: FetchResponse;
    try {
      res = await fetch(`${GROK_HOSTS[at]}${path}`, init);
    } catch (e) {
      if (isAbort(e)) throw e;
      continue;
    }
    grokHost = at;
    if (!res.ok) throw await failure(res, 'Grok');
    return res;
  }
  throw new AiError('Could not reach Grok. Check your internet.');
}

const dollars = (centsPer100M: number): string => {
  const d = centsPer100M / 10_000;
  return `$${d >= 10 ? d.toFixed(0) : d.toFixed(2).replace(/\.?0+$/, '')}`;
};

interface GrokModel {
  id: string;
  created?: number;
  output_modalities?: string[];
  prompt_text_token_price?: number;
  completion_text_token_price?: number;
}

const grokInfo = (m: GrokModel): ModelInfo => ({
  id: m.id,
  name: m.id,
  ...(m.prompt_text_token_price && m.completion_text_token_price ? { note: `${dollars(m.prompt_text_token_price)} in, ${dollars(m.completion_text_token_price)} out, per 1M tokens` } : {}),
});

async function grokModels(key: string, fetch: FetchLike): Promise<ModelInfo[]> {
  const byNewest = (a: GrokModel, b: GrokModel) => (b.created ?? 0) - (a.created ?? 0);
  try {
    const res = await grokCall(fetch, '/language-models', { headers: grokHeaders(key) });
    const list = ((await res.json()) as { models?: GrokModel[] }).models ?? [];
    const chat = list.filter((m) => !m.output_modalities || m.output_modalities.includes('text'));
    if (chat.length) return chat.sort(byNewest).map(grokInfo);
  } catch (e) {
    if (e instanceof AiError && (e.status === 401 || e.status === 403)) throw e;
  }
  const res = await grokCall(fetch, '/models', { headers: grokHeaders(key) });
  const list = ((await res.json()) as { data?: GrokModel[] }).data ?? [];
  return list
    .filter((m) => !/image|imagine|video|tts|embed/.test(m.id))
    .sort(byNewest)
    .map(grokInfo);
}

function grokContent(t: Turn): unknown {
  if (!t.media?.length) return t.text;
  if (t.media.some((m) => !m.mime.startsWith('image/'))) throw new AiError('Grok cannot read a scanned PDF. Attach a screenshot of the page, or switch to Claude or Gemini at the top.');
  return [...t.media.map((m) => ({ type: 'image_url', image_url: { url: `data:${m.mime};base64,${m.data}` } })), { type: 'text', text: t.text }];
}

function grokStart(o: StartOptions): Session {
  const messages: Obj[] = [{ role: 'system', content: o.system }, ...clean(o.history).map((t) => ({ role: t.role, content: grokContent(t) }))];
  return {
    async send(onText) {
      const body = {
        model: o.model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(o.tools.length ? { tools: o.tools.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
      };
      const res = await grokCall(o.fetch, '/chat/completions', { method: 'POST', headers: grokHeaders(o.key), body: JSON.stringify(body), ...(o.signal ? { signal: o.signal } : {}) });
      const pending: { id: string; name: string; json: string }[] = [];
      const usage: Usage = { input: 0, output: 0 };
      let text = '';
      let failed = '';
      await readEvents(res, (ev) => {
        if (ev.error) failed = String((ev.error as Obj).message ?? ev.error);
        const u = ev.usage as Obj | undefined;
        if (u) {
          usage.input = Number(u.prompt_tokens ?? usage.input);
          usage.output = Number(u.completion_tokens ?? usage.output);
        }
        const delta = (ev.choices as Obj[] | undefined)?.[0]?.delta as Obj | undefined;
        if (!delta) return;
        if (typeof delta.content === 'string' && delta.content) {
          text += delta.content;
          onText(delta.content);
        }
        for (const tc of (delta.tool_calls as Obj[] | undefined) ?? []) {
          const at = Number(tc.index ?? pending.length);
          const fn = (tc.function as Obj | undefined) ?? {};
          const slot = (pending[at] ??= { id: '', name: '', json: '' });
          if (typeof tc.id === 'string') slot.id = tc.id;
          if (typeof fn.name === 'string') slot.name += fn.name;
          if (typeof fn.arguments === 'string') slot.json += fn.arguments;
        }
      });
      if (failed) throw new AiError(`Grok: ${failed}`);
      const made = pending.filter((c) => c && c.name).map((c, i) => ({ ...c, id: c.id || `x_${i}` }));
      const calls: ToolCall[] = made.map((c) => ({ id: c.id, name: c.name, args: parseArgs(c.json) }));
      if (text || made.length) {
        messages.push({
          role: 'assistant',
          content: text || null,
          ...(made.length ? { tool_calls: made.map((c) => ({ id: c.id, type: 'function', function: { name: c.name, arguments: c.json || '{}' } })) } : {}),
        });
      }
      return { text, calls, usage };
    },
    addResults(results) {
      for (const r of results) messages.push({ role: 'tool', tool_call_id: r.call.id, content: r.result });
    },
  };
}

// ---------- One door for all three ----------

/** The models this key may use, newest first. Asked from the provider each time, so new models show up on their own. */
export async function listModels(provider: ProviderId, key: string, fetch: FetchLike): Promise<ModelInfo[]> {
  if (provider === 'claude') return claudeModels(key, fetch);
  if (provider === 'gemini') return geminiChatModels(await geminiRawModels(key, fetch));
  return grokModels(key, fetch);
}

export function start(provider: ProviderId, o: StartOptions): Session {
  if (provider === 'claude') return claudeStart(o);
  if (provider === 'gemini') return geminiStart(o);
  return grokStart(o);
}

const CHEAP: Record<ProviderId, RegExp> = { claude: /haiku/, gemini: /flash(?!-lite)/, grok: /fast|mini/ };

/** The model to start with: the newest low-cost one, so a first chat does not surprise anyone with its price. */
export function pickDefault(provider: ProviderId, models: readonly ModelInfo[]): string | undefined {
  return (models.find((m) => CHEAP[provider].test(m.id) && !/preview|exp/.test(m.id)) ?? models.find((m) => CHEAP[provider].test(m.id)) ?? models[0])?.id;
}

export type { Reply, ToolDef };
