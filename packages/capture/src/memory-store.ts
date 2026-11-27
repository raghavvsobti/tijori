import type { Account, CategoryRule, Entry, RawMessage } from '@tijori/core';
import type { Candidate, CaptureStore, LogEvent } from './pipeline';

/** In-memory CaptureStore for tests and for the web demo build. */
export class MemoryStore implements CaptureStore {
  readonly messages: RawMessage[] = [];
  readonly saved: Entry[] = [];
  readonly candidates: Candidate[] = [];
  readonly events: LogEvent[] = [];

  constructor(
    private readonly accts: Account[],
    private readonly ruleList: CategoryRule[] = [],
    seed: Entry[] = [],
  ) {
    this.saved.push(...seed);
  }

  accounts = () => this.accts;
  entries = () => this.saved;
  rules = () => this.ruleList;
  recentMessages = () => this.messages;
  saveMessage = (m: RawMessage) => void this.messages.push(m);
  saveEntry = (e: Entry) => void this.saved.push(e);
  saveCandidate = (c: Candidate) => void this.candidates.push(c);
  log = (e: LogEvent) => void this.events.push(e);
}
