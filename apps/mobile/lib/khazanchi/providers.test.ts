import { describe, expect, it } from 'vitest';
import { geminiChatModels, geminiTtsModels, listModels, pickDefault, start } from './providers';
import { sseParser } from './sse';
import { AiError, type FetchLike, type FetchResponse, type ToolDef } from './types';

const sse = (events: unknown[]): string => events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('');
const reply = (body: string, status = 200): FetchResponse => ({ ok: status < 400, status, text: async () => body, json: async () => JSON.parse(body), arrayBuffer: async () => new ArrayBuffer(0), body: null });

/** A fetch that answers from a list and keeps what it was asked. */
function fake(answers: (string | { status: number; body: string } | Error)[]) {
  const asked: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
  const fetch: FetchLike = async (url, init) => {
    asked.push({ url, body: init?.body ? (JSON.parse(init.body) as Record<string, unknown>) : {}, headers: init?.headers ?? {} });
    const a = answers.shift();
    if (a instanceof Error) throw a;
    if (a === undefined) throw new Error('no more answers');
    return typeof a === 'string' ? reply(a) : reply(a.body, a.status);
  };
  return { fetch, asked };
}

const TOOLS: ToolDef[] = [
  { name: 'get_overview', description: 'Balances.', parameters: { type: 'object', properties: {} } },
  { name: 'find_entries', description: 'Entries.', parameters: { type: 'object', properties: { merchant: { type: 'string' } } } },
];
const base = { key: 'k', model: 'm', system: 'You are Khazanchi.', history: [{ role: 'user' as const, text: 'How much on fuel?' }], tools: TOOLS };

describe('sseParser', () => {
  it('joins events that arrive cut in the middle', () => {
    const got: string[] = [];
    const p = sseParser((d) => got.push(d));
    p.push('data: {"a"');
    p.push(':1}\n\ndata: {"b":2}\r\n\r\nevent: ping\ndata: [DONE]\n');
    p.push('data: {"c":3}');
    p.end();
    expect(got).toEqual(['{"a":1}', '{"b":2}', '{"c":3}']);
  });
});

describe('Claude', () => {
  it('streams words, collects a tool call, and sends the result back', async () => {
    const first = sse([
      { type: 'message_start', message: { usage: { input_tokens: 120 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Let me ' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'check.' } },
      { type: 'content_block_stop', index: 0 },
      { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'find_entries', input: {} } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: '{"merch' } },
      { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: 'ant":"ENOC"}' } },
      { type: 'content_block_stop', index: 1 },
      { type: 'message_delta', delta: { stop_reason: 'tool_use' }, usage: { output_tokens: 30 } },
    ]);
    const second = sse([
      { type: 'message_start', message: { usage: { input_tokens: 200 } } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
      { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'AED 310.' } },
      { type: 'message_delta', delta: {}, usage: { output_tokens: 8 } },
    ]);
    const { fetch, asked } = fake([first, second]);
    const s = start('claude', { ...base, fetch });
    const said: string[] = [];
    const r1 = await s.send((t) => said.push(t));
    expect(said.join('')).toBe('Let me check.');
    expect(r1.calls).toEqual([{ id: 'toolu_1', name: 'find_entries', args: { merchant: 'ENOC' } }]);
    expect(r1.usage).toEqual({ input: 120, output: 30 });
    s.addResults([{ call: r1.calls[0]!, result: '{"found":3}' }]);
    const r2 = await s.send(() => undefined);
    expect(r2.text).toBe('AED 310.');
    expect(r2.calls).toEqual([]);
    expect(asked[0]!.url).toBe('https://api.anthropic.com/v1/messages');
    expect(asked[0]!.headers['x-api-key']).toBe('k');
    expect((asked[0]!.body.tools as { input_schema: unknown }[])[0]!.input_schema).toEqual({ type: 'object', properties: {} });
    const sent = asked[1]!.body.messages as { role: string; content: unknown }[];
    expect(sent.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(sent[1]!.content).toEqual([
      { type: 'text', text: 'Let me check.' },
      { type: 'tool_use', id: 'toolu_1', name: 'find_entries', input: { merchant: 'ENOC' } },
    ]);
    expect(sent[2]!.content).toEqual([{ type: 'tool_result', tool_use_id: 'toolu_1', content: '{"found":3}' }]);
  });

  it('says in plain words that the key is wrong', async () => {
    const { fetch } = fake([{ status: 401, body: '{"error":{"message":"invalid x-api-key"}}' }]);
    const err = await start('claude', { ...base, fetch })
      .send(() => undefined)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AiError);
    expect((err as AiError).message).toMatch(/did not accept the API key/);
  });

  it('says so when the internet is down', async () => {
    const { fetch } = fake([new TypeError('Network request failed')]);
    await expect(start('claude', { ...base, fetch }).send(() => undefined)).rejects.toThrow(/Could not reach Claude/);
  });

  it('lists models with their names', async () => {
    const { fetch, asked } = fake([JSON.stringify({ data: [{ id: 'claude-opus-9', display_name: 'Claude Opus 9' }, { id: 'claude-haiku-9' }] })]);
    expect(await listModels('claude', 'k', fetch)).toEqual([
      { id: 'claude-opus-9', name: 'Claude Opus 9' },
      { id: 'claude-haiku-9', name: 'claude-haiku-9' },
    ]);
    expect(asked[0]!.url).toContain('/v1/models');
  });
});

describe('Gemini', () => {
  it('joins streamed words and returns a signed tool call untouched', async () => {
    const first = sse([
      { candidates: [{ content: { parts: [{ text: 'One ' }] } }] },
      { candidates: [{ content: { parts: [{ text: 'moment.' }] } }] },
      { candidates: [{ content: { parts: [{ functionCall: { name: 'get_overview', args: {} }, thoughtSignature: 'sig==' }] } }], usageMetadata: { promptTokenCount: 50, candidatesTokenCount: 5, thoughtsTokenCount: 7 } },
    ]);
    const second = sse([{ candidates: [{ content: { parts: [{ text: 'You have AED 4,000.' }] } }] }]);
    const { fetch, asked } = fake([first, second]);
    const s = start('gemini', { ...base, model: 'gemini-9-flash', fetch });
    const said: string[] = [];
    const r1 = await s.send((t) => said.push(t));
    expect(said.join('')).toBe('One moment.');
    expect(r1.calls).toEqual([{ id: 'g_0', name: 'get_overview', args: {} }]);
    expect(r1.usage).toEqual({ input: 50, output: 12 });
    s.addResults([{ call: r1.calls[0]!, result: '{"ok":true}' }]);
    await s.send(() => undefined);
    expect(asked[0]!.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-9-flash:streamGenerateContent?alt=sse');
    const decl = (asked[0]!.body.tools as { functionDeclarations: Record<string, unknown>[] }[])[0]!.functionDeclarations;
    // Gemini refuses an object with no properties, so a tool with no inputs sends no schema.
    expect(decl[0]).toEqual({ name: 'get_overview', description: 'Balances.' });
    expect(decl[1]!.parameters).toBeDefined();
    const contents = asked[1]!.body.contents as { role: string; parts: unknown[] }[];
    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(contents[1]!.parts).toEqual([{ text: 'One moment.' }, { functionCall: { name: 'get_overview', args: {} }, thoughtSignature: 'sig==' }]);
    expect(contents[2]!.parts).toEqual([{ functionResponse: { name: 'get_overview', response: { result: '{"ok":true}' } } }]);
  });

  it('keeps chat models and speech models apart, newest first', () => {
    const raw = [
      { name: 'models/gemini-2.5-flash', displayName: 'Gemini 2.5 Flash', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-pro', displayName: 'Gemini 3.8 Pro', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-3.8-flash-tts', displayName: 'Gemini 3.8 Flash TTS', supportedGenerationMethods: ['generateContent'] },
      { name: 'models/gemini-embedding-001', supportedGenerationMethods: ['embedContent'] },
      { name: 'models/imagen-4', supportedGenerationMethods: ['predict'] },
    ];
    expect(geminiChatModels(raw).map((m) => m.id)).toEqual(['gemini-3.8-pro', 'gemini-2.5-flash']);
    expect(geminiTtsModels(raw).map((m) => m.id)).toEqual(['gemini-3.8-flash-tts']);
  });
});

describe('Grok', () => {
  it('collects a tool call sent in pieces and answers on the second address when the first is dead', async () => {
    const first = sse([
      { choices: [{ delta: { content: 'Checking. ' } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_1', function: { name: 'find_entries', arguments: '{"mer' } }] } }] },
      { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'chant":"Lulu"}' } }] } }] },
      { choices: [], usage: { prompt_tokens: 70, completion_tokens: 9 } },
    ]);
    const { fetch, asked } = fake([new TypeError('dns'), first, sse([{ choices: [{ delta: { content: 'AED 90.' } }] }])]);
    const s = start('grok', { ...base, fetch });
    const r1 = await s.send(() => undefined);
    expect(r1.text).toBe('Checking. ');
    expect(r1.calls).toEqual([{ id: 'call_1', name: 'find_entries', args: { merchant: 'Lulu' } }]);
    expect(r1.usage).toEqual({ input: 70, output: 9 });
    s.addResults([{ call: r1.calls[0]!, result: '[]' }]);
    const r2 = await s.send(() => undefined);
    expect(r2.text).toBe('AED 90.');
    expect(asked.map((a) => a.url)).toEqual(['https://api.x.ai/v1/chat/completions', 'https://api.grok.com/v1/chat/completions', 'https://api.grok.com/v1/chat/completions']);
    const sent = asked[2]!.body.messages as Record<string, unknown>[];
    expect(sent.map((m) => m.role)).toEqual(['system', 'user', 'assistant', 'tool']);
    expect(sent[2]!.tool_calls).toEqual([{ id: 'call_1', type: 'function', function: { name: 'find_entries', arguments: '{"merchant":"Lulu"}' } }]);
    expect(sent[3]).toEqual({ role: 'tool', tool_call_id: 'call_1', content: '[]' });
  });

  it('lists models with their price', async () => {
    const { fetch } = fake([
      JSON.stringify({
        models: [
          { id: 'grok-old', created: 1, output_modalities: ['text'], prompt_text_token_price: 20000, completion_text_token_price: 80000 },
          { id: 'grok-new-fast', created: 9, output_modalities: ['text'], prompt_text_token_price: 2000, completion_text_token_price: 5000 },
          { id: 'grok-paint', created: 5, output_modalities: ['image'] },
        ],
      }),
    ]);
    expect(await listModels('grok', 'k', fetch)).toEqual([
      { id: 'grok-new-fast', name: 'grok-new-fast', note: '$0.2 in, $0.5 out, per 1M tokens' },
      { id: 'grok-old', name: 'grok-old', note: '$2 in, $8 out, per 1M tokens' },
    ]);
  });
});

describe('pickDefault', () => {
  it('starts on the newest low-cost model', () => {
    const m = (id: string) => ({ id, name: id });
    expect(pickDefault('claude', [m('claude-opus-9'), m('claude-sonnet-9'), m('claude-haiku-9'), m('claude-haiku-8')])).toBe('claude-haiku-9');
    expect(pickDefault('gemini', [m('gemini-9-pro'), m('gemini-9-flash-lite'), m('gemini-9-flash-preview'), m('gemini-8-flash')])).toBe('gemini-8-flash');
    expect(pickDefault('grok', [m('grok-9'), m('grok-9-fast')])).toBe('grok-9-fast');
    expect(pickDefault('grok', [m('grok-9')])).toBe('grok-9');
    expect(pickDefault('claude', [])).toBeUndefined();
  });
});
