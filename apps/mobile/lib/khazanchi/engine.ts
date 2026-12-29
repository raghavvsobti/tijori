import { start } from './providers';
import { runTool, toolsFor, systemPrompt, toolLabel, type Book, type Card } from './tools';
import type { FetchLike, ProviderId, Turn, Usage } from './types';

export interface AskOptions {
  provider: ProviderId;
  key: string;
  model: string;
  /** Read fresh before each tool runs, so a tool sees what the last one changed. */
  book: () => Book;
  /** Earlier messages, oldest first, ending with the new question. */
  history: Turn[];
  fetch: FetchLike;
  signal?: AbortSignal;
  userName?: string;
  /** The person is listening, so the answer must be short and plain. */
  voice?: boolean;
  onText: (chunk: string) => void;
  /** What Khazanchi is doing right now, or null when it is writing the answer. */
  onStatus: (label: string | null) => void;
  onCards: (cards: Card[]) => void;
}

export interface Answer {
  text: string;
  cards: Card[];
  usage: Usage;
}

/** The model may ask for tools, read the results, and ask again. This many rounds, then it must answer. */
const MAX_ROUNDS = 6;
/** A long statement is read in parts, so files get more rounds. */
const MAX_ROUNDS_FILES = 12;

/** Answers one question: sends it, runs the tools the model asks for, and streams the words back. */
export async function ask(o: AskOptions): Promise<Answer> {
  const withFiles = !!o.book().files?.length;
  const session = start(o.provider, {
    key: o.key,
    model: o.model,
    system: systemPrompt(o.book(), { ...(o.userName ? { userName: o.userName } : {}), ...(o.voice ? { voice: true } : {}) }),
    history: o.history,
    tools: toolsFor(o.book()),
    fetch: o.fetch,
    ...(o.signal ? { signal: o.signal } : {}),
  });
  const usage: Usage = { input: 0, output: 0 };
  const cards: Card[] = [];
  let text = '';
  const say = (chunk: string) => {
    text += chunk;
    o.onText(chunk);
  };
  for (let round = 0; round < (withFiles ? MAX_ROUNDS_FILES : MAX_ROUNDS); round++) {
    o.onStatus(round === 0 ? 'Thinking' : 'Reading the numbers');
    let first = true;
    const reply = await session.send((chunk) => {
      if (first) {
        first = false;
        o.onStatus(null);
        // Words before a tool call and words after it are separate thoughts.
        if (text && !text.endsWith('\n')) say('\n\n');
      }
      say(chunk);
    });
    usage.input += reply.usage.input;
    usage.output += reply.usage.output;
    if (!reply.calls.length) break;
    const results = reply.calls.map((call) => {
      o.onStatus(toolLabel(call.name));
      const out = runTool(o.book(), call);
      if (out.cards?.length) {
        cards.push(...out.cards);
        o.onCards(out.cards);
      }
      return { call, result: out.result };
    });
    session.addResults(results);
  }
  o.onStatus(null);
  if (!text.trim() && !cards.length) say('I could not get an answer this time. Please ask again.');
  return { text: text.trim(), cards, usage };
}
