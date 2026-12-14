import { TOOLS, type Live, type Tool } from './tools';

export interface Gate {
  ready: boolean;
  status: () => string;
  connect: () => Promise<string>;
  disconnect: () => string;
}

type Msg = { jsonrpc: '2.0'; id?: number | string | null; method?: string; params?: Record<string, unknown> };

const SESSION_TOOLS = [
  {
    name: 'tijori_connect',
    description:
      'Opens the user’s Tijori for this Claude session. A page opens on their computer where they sign in with Google and type their family passphrase. Call this first, and again in each new session: nothing is remembered between sessions. The passphrase is typed on that page, never in the chat. Do not ask the user for it.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  { name: 'tijori_status', description: 'Says whether this session is signed in, as whom, and which family Tijori is open.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'tijori_disconnect', description: 'Signs this Claude session out of Tijori and forgets the passphrase and the data.', inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];

const text = (s: string, isError = false) => ({ content: [{ type: 'text', text: s }], ...(isError ? { isError: true } : {}) });

/** Answers one message of the Model Context Protocol. Returns nothing for a notification. */
export async function answer(msg: Msg, live: Live & Gate, tools: readonly Tool[] = TOOLS): Promise<object | null> {
  const reply = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });
  if (msg.id === undefined || msg.id === null) return null;
  switch (msg.method) {
    case 'initialize':
      return reply({
        protocolVersion: typeof msg.params?.protocolVersion === 'string' ? msg.params.protocolVersion : '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'tijori', version: '0.1.0' },
        instructions:
          'Tijori is the user’s money ledger. Call tijori_connect first: the user signs in and types their passphrase on a local page. Never ask for the passphrase in chat. Read with the list and summary tools. Before a tool that changes something, say what you are about to do. Nothing can be deleted through these tools.',
      });
    case 'ping':
      return reply({});
    case 'tools/list':
      return reply({ tools: [...SESSION_TOOLS, ...tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema, annotations: { readOnlyHint: !t.writes, destructiveHint: false } }))] });
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      const args = (typeof msg.params?.arguments === 'object' && msg.params.arguments !== null ? msg.params.arguments : {}) as Record<string, unknown>;
      try {
        if (name === 'tijori_connect') return reply(text(await live.connect()));
        if (name === 'tijori_status') return reply(text(live.status()));
        if (name === 'tijori_disconnect') return reply(text(live.disconnect()));
        const tool = tools.find((t) => t.name === name);
        if (!tool) return fail(-32602, `No tool called ${name}.`);
        if (!live.ready) return reply(text('Tijori is not open in this session. Call tijori_connect first: the user signs in and types their passphrase on their own computer.', true));
        const missing = (tool.inputSchema.required ?? []).filter((k) => args[k] === undefined || args[k] === null || args[k] === '');
        if (missing.length) return reply(text(`Missing: ${missing.join(', ')}.`, true));
        const out = await tool.run(live, args);
        return reply(text(typeof out === 'string' ? out : JSON.stringify(out, null, 2)));
      } catch (e) {
        return reply(text(e instanceof Error ? e.message : String(e), true));
      }
    }
    default:
      return fail(-32601, `Method not found: ${msg.method}`);
  }
}

/** Reads messages from Claude, one per line, and writes each answer back on a line of its own. */
export function serve(live: Live & Gate, input: NodeJS.ReadableStream = process.stdin, output: NodeJS.WritableStream = process.stdout): void {
  let buf = '';
  input.setEncoding('utf8');
  input.on('data', (chunk: string) => {
    buf += chunk;
    for (let at = buf.indexOf('\n'); at >= 0; at = buf.indexOf('\n')) {
      const line = buf.slice(0, at).trim();
      buf = buf.slice(at + 1);
      if (!line) continue;
      let msg: Msg;
      try {
        msg = JSON.parse(line) as Msg;
      } catch {
        output.write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
        continue;
      }
      void answer(msg, live).then((res) => res && output.write(`${JSON.stringify(res)}\n`));
    }
  });
  // Claude closed the session: forget everything and go
  input.on('end', () => {
    live.disconnect();
    process.exit(0);
  });
}
