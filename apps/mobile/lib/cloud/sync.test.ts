import { describe, expect, it } from 'vitest';
import type { PushRow, RemoteRow } from './api';
import { MASS_DELETE_MIN, MassDelete, WrongKey, canon, fingerprint, freshState, runSync, type Kind, type LocalRec, type SyncState } from './sync';

/** A stand-in server: rows by key, one rising number per save. */
class Server {
  rows = new Map<string, RemoteRow>();
  seq = 0;
  pushes = 0;
  pull = async (after: number) => [...this.rows.values()].filter((r) => r.seq > after).sort((a, b) => a.seq - b.seq);
  push = async (rows: PushRow[]) => {
    this.pushes++;
    for (const r of rows) this.rows.set(`${r.kind}:${r.id}`, { ...r, seq: ++this.seq });
  };
}

/** A stand-in phone: its rows, its memory, and a sync that applies what comes back. */
class Phone {
  recs = new Map<string, LocalRec>();
  state: SyncState = freshState();
  constructor(
    readonly server: Server,
    readonly key = 'k1',
    readonly canWrite = true,
  ) {}
  set(kind: Kind, id: string, value: unknown) {
    this.recs.set(`${kind}:${id}`, { kind, id, json: typeof value === 'string' ? value : canon(value) });
  }
  del(kind: Kind, id: string) {
    this.recs.delete(`${kind}:${id}`);
  }
  get(kind: Kind, id: string) {
    return this.recs.get(`${kind}:${id}`)?.json;
  }
  async sync(allowMassDelete = false) {
    const out = await runSync({
      local: [...this.recs.values()],
      state: this.state,
      canWrite: this.canWrite,
      pull: this.server.pull,
      push: this.server.push,
      seal: async (p) => `${this.key}|${p}`,
      open: async (s) => {
        if (!s.startsWith(`${this.key}|`)) throw new Error('bad key');
        return s.slice(this.key.length + 1);
      },
      allowMassDelete,
    });
    for (const r of out.removes) this.del(r.kind, r.id);
    for (const r of out.upserts) this.recs.set(`${r.kind}:${r.id}`, r);
    this.state = out.state;
    return out;
  }
}

describe('canon and fingerprint', () => {
  it('writes the same row the same way whatever the key order', () => {
    expect(canon({ b: 1, a: { d: [{ z: 1, y: 2 }], c: undefined, e: null } })).toBe(canon({ a: { d: [{ y: 2, z: 1 }] }, b: 1 }));
    expect(canon({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });
  it('tells changed from unchanged', () => {
    expect(fingerprint('abc')).toBe(fingerprint('abc'));
    expect(fingerprint('abc')).not.toBe(fingerprint('abd'));
    expect(fingerprint('')).not.toBe(fingerprint(' '));
  });
});

describe('sync between phones', () => {
  it('sends everything the first time and nothing the second', async () => {
    const s = new Server();
    const a = new Phone(s);
    a.set('entry', 'e1', { id: 'e1', amt: 5 });
    a.set('setting', 'budgets', '[{"x":1}]');
    expect((await a.sync()).pushed).toBe(2);
    expect([...s.rows.values()].every((r) => !r.body.includes('"amt"') || r.body.startsWith('k1|'))).toBe(true);
    const again = await a.sync();
    expect(again.pushed).toBe(0);
    expect(again.upserts).toHaveLength(0);
    expect(s.pushes).toBe(1);
  });

  it('carries adds, edits and deletes to the other phone', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1', amt: 5 });
    a.set('entry', 'e2', { id: 'e2', amt: 7 });
    await a.sync();
    const first = await b.sync();
    expect(first.upserts).toHaveLength(2);
    expect(first.pushed).toBe(0);
    expect(b.get('entry', 'e1')).toBe(a.get('entry', 'e1'));

    b.set('entry', 'e1', { id: 'e1', amt: 6 });
    b.del('entry', 'e2');
    b.set('entry', 'e3', { id: 'e3', amt: 1 });
    expect((await b.sync()).pushed).toBe(3);
    const back = await a.sync();
    expect(back.upserts.map((u) => u.id).sort()).toEqual(['e1', 'e3']);
    expect(back.removes).toEqual([{ kind: 'entry', id: 'e2' }]);
    expect(a.get('entry', 'e1')).toBe('{"amt":6,"id":"e1"}');
    expect(a.get('entry', 'e2')).toBeUndefined();
    expect((await a.sync()).pushed).toBe(0);
    expect((await b.sync()).upserts).toHaveLength(0);
  });

  it('lets the server copy win when both phones changed the same row', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1', note: 'start' });
    await a.sync();
    await b.sync();
    a.set('entry', 'e1', { id: 'e1', note: 'from a' });
    b.set('entry', 'e1', { id: 'e1', note: 'from b' });
    await a.sync();
    const out = await b.sync();
    expect(out.pushed).toBe(0);
    expect(b.get('entry', 'e1')).toBe('{"id":"e1","note":"from a"}');
    await a.sync();
    expect(a.get('entry', 'e1')).toBe(b.get('entry', 'e1'));
  });

  it('keeps separate changes from both phones', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1' });
    b.set('entry', 'e2', { id: 'e2' });
    await a.sync();
    await b.sync();
    await a.sync();
    expect([...a.recs.keys()].sort()).toEqual(['entry:e1', 'entry:e2']);
    expect([...b.recs.keys()].sort()).toEqual(['entry:e1', 'entry:e2']);
  });

  it('brings a row back when one phone deleted it and another edited it', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1', n: 1 });
    await a.sync();
    await b.sync();
    a.set('entry', 'e1', { id: 'e1', n: 2 });
    await a.sync();
    b.del('entry', 'e1');
    const out = await b.sync();
    expect(out.upserts).toHaveLength(1);
    expect(out.pushed).toBe(0);
    expect(b.get('entry', 'e1')).toBe('{"id":"e1","n":2}');
  });

  it('a delete from one phone beats an edit not yet sent from another', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1', n: 1 });
    await a.sync();
    await b.sync();
    a.del('entry', 'e1');
    await a.sync();
    b.set('entry', 'e1', { id: 'e1', n: 9 });
    const out = await b.sync();
    expect(out.removes).toHaveLength(1);
    expect(out.pushed).toBe(0);
    expect(b.get('entry', 'e1')).toBeUndefined();
  });

  it('does not resend its own rows when they come back', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    a.set('entry', 'e1', { id: 'e1' });
    await a.sync();
    await b.sync();
    b.set('entry', 'e2', { id: 'e2' });
    await b.sync();
    const out = await b.sync();
    expect(out.upserts).toHaveLength(0);
    expect(out.pushed).toBe(0);
    expect(b.state.seq).toBe(2);
  });

  it('a reader takes changes and sends none', async () => {
    const s = new Server();
    const a = new Phone(s);
    const viewer = new Phone(s, 'k1', false);
    a.set('entry', 'e1', { id: 'e1' });
    await a.sync();
    await viewer.sync();
    viewer.set('entry', 'mine', { id: 'mine' });
    viewer.del('entry', 'e1');
    const out = await viewer.sync();
    expect(out.pushed).toBe(0);
    expect(out.heldBack).toBe(2);
    expect(s.rows.size).toBe(1);
  });

  it('stops before deleting most of the family data, and goes on once confirmed', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s);
    for (let i = 0; i < MASS_DELETE_MIN + 5; i++) a.set('entry', `e${i}`, { id: `e${i}` });
    await a.sync();
    await b.sync();
    b.recs.clear();
    await expect(b.sync()).rejects.toBeInstanceOf(MassDelete);
    expect([...s.rows.values()].some((r) => r.deleted)).toBe(false);
    expect((await b.sync(true)).pushed).toBe(MASS_DELETE_MIN + 5);
    await a.sync();
    expect(a.recs.size).toBe(0);
  });

  it('a few deletes among many rows go through unasked', async () => {
    const s = new Server();
    const a = new Phone(s);
    for (let i = 0; i < 100; i++) a.set('entry', `e${i}`, { id: `e${i}` });
    await a.sync();
    for (let i = 0; i < 30; i++) a.del('entry', `e${i}`);
    expect((await a.sync()).pushed).toBe(30);
  });

  it('stops with a clear error when the key is wrong, changing nothing', async () => {
    const s = new Server();
    const a = new Phone(s);
    const b = new Phone(s, 'other');
    a.set('entry', 'e1', { id: 'e1' });
    await a.sync();
    b.set('entry', 'x', { id: 'x' });
    await expect(b.sync()).rejects.toBeInstanceOf(WrongKey);
    expect(s.rows.size).toBe(1);
    expect(b.state.seq).toBe(0);
  });

  it('skips row kinds it does not know and still moves on', async () => {
    const s = new Server();
    await s.push([{ kind: 'future', id: 'f1', body: 'k1|{}', deleted: false }]);
    const a = new Phone(s);
    const out = await a.sync();
    expect(out.upserts).toHaveLength(0);
    expect(a.state.seq).toBe(1);
  });

  it('settles after many mixed rounds on three phones', async () => {
    const s = new Server();
    const phones = [new Phone(s), new Phone(s), new Phone(s)];
    let n = 0;
    for (let round = 0; round < 30; round++) {
      const p = phones[round % 3]!;
      p.set('entry', `e${n++}`, { id: n, round });
      if (round % 4 === 0 && p.recs.size > 2) p.recs.delete([...p.recs.keys()][0]!);
      if (round % 5 === 0) p.set('setting', 'budgets', `[${round}]`);
      await p.sync();
    }
    for (const p of phones) await p.sync();
    for (const p of phones) await p.sync();
    const view = (p: Phone) => JSON.stringify([...p.recs.values()].sort((x, y) => `${x.kind}:${x.id}`.localeCompare(`${y.kind}:${y.id}`)));
    expect(view(phones[0]!)).toBe(view(phones[1]!));
    expect(view(phones[1]!)).toBe(view(phones[2]!));
    expect(phones[0]!.recs.size).toBeGreaterThan(20);
  });
});
