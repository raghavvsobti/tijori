/** Khazanchi is the assistant inside Tijori. It talks to an AI provider with the person's own API key. */
export type ProviderId = 'claude' | 'gemini' | 'grok';

export const PROVIDERS: { id: ProviderId; name: string; maker: string; keyHint: string; keySite: string }[] = [
  { id: 'claude', name: 'Claude', maker: 'Anthropic', keyHint: 'Starts with sk-ant-', keySite: 'https://console.anthropic.com/settings/keys' },
  { id: 'gemini', name: 'Gemini', maker: 'Google', keyHint: 'From Google AI Studio', keySite: 'https://aistudio.google.com/apikey' },
  { id: 'grok', name: 'Grok', maker: 'xAI', keyHint: 'Starts with xai-', keySite: 'https://console.x.ai' },
];

export const providerName = (id: ProviderId): string => PROVIDERS.find((p) => p.id === id)?.name ?? id;

export interface ModelInfo {
  id: string;
  name: string;
  /** A short extra line, like the price when the provider tells it. */
  note?: string;
}

export interface JsonSchema {
  type: 'object';
  properties: Record<string, unknown>;
  required?: string[];
}

export interface ToolDef {
  name: string;
  description: string;
  parameters: JsonSchema;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

export interface Usage {
  input: number;
  output: number;
}

/** A photo or a scanned PDF the model looks at, as base64. */
export interface Media {
  mime: string;
  data: string;
}

/** One earlier message, as plain text. */
export interface Turn {
  role: 'user' | 'assistant';
  text: string;
  media?: Media[];
}

export interface Reply {
  text: string;
  calls: ToolCall[];
  usage: Usage;
}

/** One question being answered: the model may ask for tools a few times before its final words. */
export interface Session {
  send(onText: (chunk: string) => void): Promise<Reply>;
  addResults(results: { call: ToolCall; result: string }[]): void;
}

export interface StartOptions {
  key: string;
  model: string;
  system: string;
  history: Turn[];
  tools: ToolDef[];
  fetch: FetchLike;
  signal?: AbortSignal;
}

/** The part of fetch the providers use. Tests pass a fake. */
export type FetchLike = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string; signal?: AbortSignal }) => Promise<FetchResponse>;

export interface FetchResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
  json(): Promise<unknown>;
  arrayBuffer(): Promise<ArrayBuffer>;
  body?: { getReader(): { read(): Promise<{ done: boolean; value?: Uint8Array }> } } | null;
}

/** An error with words a person can act on. */
export class AiError extends Error {
  constructor(
    message: string,
    readonly status = 0,
  ) {
    super(message);
    this.name = 'AiError';
  }
}
