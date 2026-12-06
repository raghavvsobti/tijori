import type { Account, Category, CategoryRule, Entry, RawMessage } from '@tijori/core';
import type { Candidate, CaptureStore, LogEvent } from './pipeline';

/** In-memory CaptureStore for tests and for the web build, which has no on-device SQLite yet. */
export class MemoryStore implements CaptureStore {
  readonly messages: RawMessage[] = [];
  readonly saved: Entry[] = [];
  readonly candidateList: Candidate[] = [];
  readonly eventList: LogEvent[] = [];

  constructor(
    private readonly accts: Account[],
    private ruleList: CategoryRule[] = [],
    seed: Entry[] = [],
    private readonly cats: Category[] = [],
  ) {
    this.saved.push(...seed);
  }

  accounts = () => this.accts;
  categories = () => this.cats;
  entries = () => this.saved;
  rules = () => this.ruleList;
  recentMessages = () => this.messages;
  candidates = () => this.candidateList;
  events = () => this.eventList;
  saveAccount = (a: Account) => {
    const i = this.accts.findIndex((x) => x.id === a.id);
    if (i >= 0) this.accts[i] = a;
    else this.accts.push(a);
  };
  saveCategory = (c: Category) => {
    const i = this.cats.findIndex((x) => x.id === c.id);
    if (i >= 0) this.cats[i] = c;
    else this.cats.push(c);
  };
  removeAccount = (id: string) => {
    const i = this.accts.findIndex((x) => x.id === id);
    if (i >= 0) this.accts.splice(i, 1);
  };
  saveMessage = (m: RawMessage) => void this.messages.push(m);
  saveEntry = (e: Entry) => void this.saved.push(e);
  deleteEntry = (id: string) => {
    const i = this.saved.findIndex((e) => e.id === id);
    if (i >= 0) this.saved.splice(i, 1);
  };
  saveCandidate = (c: Candidate) => void this.candidateList.push(c);
  removeCandidate = (id: string) => {
    const i = this.candidateList.findIndex((c) => c.id === id);
    if (i >= 0) this.candidateList.splice(i, 1);
  };
  addRule = (r: CategoryRule) => void (this.ruleList = [...this.ruleList, r]);
  log = (e: LogEvent) => void this.eventList.push(e);
}
