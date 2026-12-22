import { AiError, type FetchResponse } from './types';

/** Splits a server-sent-events stream into its `data:` payloads. Feed it text as it arrives. */
export function sseParser(onData: (data: string) => void): { push(text: string): void; end(): void } {
  let buf = '';
  const take = (line: string) => {
    if (!line.startsWith('data:')) return;
    const data = line.slice(5).trim();
    if (data && data !== '[DONE]') onData(data);
  };
  return {
    push(text) {
      buf += text;
      let nl = buf.indexOf('\n');
      while (nl >= 0) {
        take(buf.slice(0, nl).replace(/\r$/, ''));
        buf = buf.slice(nl + 1);
        nl = buf.indexOf('\n');
      }
    },
    end() {
      if (buf.trim()) take(buf.trim());
      buf = '';
    },
  };
}

/** Reads a streamed reply and hands each event's JSON to `onEvent`. Falls back to the whole body where streams are missing. */
export async function readEvents(res: FetchResponse, onEvent: (event: Record<string, unknown>) => void): Promise<void> {
  const parser = sseParser((data) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }
    if (parsed && typeof parsed === 'object') onEvent(parsed as Record<string, unknown>);
  });
  const reader = res.body?.getReader?.();
  if (!reader) {
    parser.push(await res.text());
    parser.end();
    return;
  }
  const decoder = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) parser.push(decoder.decode(value, { stream: true }));
  }
  parser.end();
}

/** Turns a failed reply into words a person can act on. */
export async function failure(res: FetchResponse, provider: string): Promise<AiError> {
  let detail = '';
  try {
    const body = await res.text();
    try {
      const j = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
      detail = (typeof j.error === 'string' ? j.error : j.error?.message) ?? j.message ?? '';
    } catch {
      detail = body.slice(0, 200);
    }
  } catch {
    // no body
  }
  const s = res.status;
  if (s === 401 || s === 403) return new AiError(`${provider} did not accept the API key. Check the key in Khazanchi settings.`, s);
  if (s === 429) return new AiError(`${provider} says too many requests, or the account has no credit left. Try again in a minute.`, s);
  if (s === 404) return new AiError(`${provider} does not know this model. Pick another model.`, s);
  if (s >= 500) return new AiError(`${provider} is having trouble right now. Try again in a minute.`, s);
  return new AiError(detail ? `${provider}: ${detail}` : `${provider} answered with error ${s}.`, s);
}
