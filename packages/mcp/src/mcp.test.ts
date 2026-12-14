import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CATEGORIES, type Account, type Entry } from '@tijori/core';
import { memoryStorage } from '@tijori/capture';
import { writeJson } from '../../../apps/mobile/lib/persisted';
import { CONFIG_KEY, beginSignIn, createAndLink, finishSignIn, syncNow, type CloudEnv } from '../../../apps/mobile/lib/cloud/cloud';
import { FakeCloud } from '../../../apps/mobile/lib/cloud/fake-server';
import { subtlePort } from '../../../apps/mobile/lib/cloud/port-subtle';
import { emptyProfile, type Invoice } from '../../../apps/mobile/lib/invoice/model';
import { Book } from './book';
import { answer } from './server';
import { Session } from './session';
import { TOOLS } from './tools';

const CONFIG = { url: 'https://abc.supabase.co', anonKey: 'anon-key-anon-key-anon-key-anon' };
const acct = (id: string, institution: string, last4: string): Account => ({ id, profileId: 'me', currency: 'AED', kind: 'bank', institution, last4, smsSenders: [] });
const month = new Date().toISOString().slice(0, 7);
const entry = (id: string, minor: number, merchant: string, categoryId: string, day = '05'): Entry => ({
  id,
  accountId: 'a1',
  kind: minor < 0 ? 'expense' : 'income',
  money: { minor, currency: 'AED' },
  occurredAt: `${month}-${day}T10:00` as Entry['occurredAt'],
  source: 'manual',
  merchant,
  categoryId,
});

/** A phone with a family Tijori on the stand-in server: two accounts, a few entries, a budget and invoice details. */
async function family() {
  const server = new FakeCloud();
  const storage = memoryStorage({
    accounts: [acct('a1', 'Emirates NBD', '4821'), acct('a2', 'Mashreq', '7710')],
    categories: [...DEFAULT_CATEGORIES],
    rules: [],
    entries: [entry('e0', 2000000, 'Salary', 'salary', '01'), entry('e1', -8650, 'Carrefour', 'groceries'), entry('e2', -31000, 'ENOC', 'fuel'), entry('e3', -4200, 'Starbucks', 'dining')],
  });
  const env: CloudEnv = { settings: storage.settings, store: () => storage.store, refresh: () => undefined, reset: (s) => void storage.replace(s), http: server.http, port: subtlePort, nowSeconds: () => Math.floor(Date.now() / 1000) };
  writeJson(storage.settings, CONFIG_KEY, CONFIG);
  writeJson(storage.settings, 'budgets', [{ categoryId: 'groceries', currency: 'AED', limitMinor: 60000 }]);
  writeJson(storage.settings, 'deposits', [
    { id: 'fd1', bank: 'ADCB', kind: 'FD', type: 'Local', currency: 'AED', amountMinor: 5000000, ratePct: 4.5, startOn: `${new Date().getFullYear()}-01-10`, termMonths: 24, autoRenew: false, remindDays: 7 },
  ]);
  writeJson(storage.settings, 'sips', [{ id: 'mf1', name: 'Parag Parikh Flexi Cap', currency: 'INR', monthlyMinor: 1000000, day: 5, startOn: '2024-01-05', investedMinor: 24000000, valueMinor: 30000000 }]);
  writeJson(storage.settings, 'stocks', [{ id: 'st1', symbol: 'EMAAR', market: 'UAE', units: 100, investedMinor: 1000000, priceMinor: 1450 }]);
  writeJson(storage.settings, 'giveTake', [{ id: 'p1', name: 'Arjun', direction: 'give', money: { minor: 200000, currency: 'AED' }, payments: [{ minor: 50000, currency: 'AED' }] }]);
  writeJson(storage.settings, 'invoiceProfile', { ...emptyProfile(), me: { name: 'Raghav Sobti', address: 'Dubai', email: '', phone: '', taxId: '' } });
  beginSignIn(env, CONFIG);
  await finishSignIn(env, server.signIn('raghav@gmail.com', 'Raghav'));
  await createAndLink(env, 'Sobti family', 'open sesame 42');
  return { server, storage, env };
}

let open: Session | null = null;
afterEach(() => void open?.disconnect());
let nextPort = 18801;

/** Walks the sign-in page the way a person's browser would. */
async function signIn(server: FakeCloud, passphrase: string) {
  const port = nextPort++;
  const s = new Session({ env: { TIJORI_SUPABASE_URL: CONFIG.url, TIJORI_SUPABASE_KEY: CONFIG.anonKey, TIJORI_MCP_PORT: String(port) }, http: server.http, openBrowser: false });
  open = s;
  const base = `http://127.0.0.1:${port}`;
  const waiting = s.connect(5000);
  await new Promise((r) => setTimeout(r, 60));
  const first = await (await fetch(`${base}/`)).text();
  const go = await fetch(`${base}/go`, { redirect: 'manual' });
  const back = await fetch(`${base}/callback?code=${server.signIn('raghav@gmail.com', 'Raghav')}`, { redirect: 'manual' });
  const form = await (await fetch(`${base}/`)).text();
  const token = /name="token" value="([0-9a-f]+)"/.exec(form)?.[1] ?? '';
  const vault = /name="vault" value="([^"]+)"/.exec(form)?.[1] ?? '';
  const post = (pass: string, tok = token) => fetch(`${base}/open`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: tok, vault, passphrase: pass }).toString() });
  return { s, first, go, back, form, post, waiting, base, passphrase };
}

const call = async (s: Session, name: string, args: Record<string, unknown> = {}) => {
  const res = (await answer({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, s)) as { result: { content: { text: string }[]; isError?: boolean } };
  return { text: res.result.content[0]!.text, isError: !!res.result.isError };
};

describe('signing a Claude session in', () => {
  it('needs Google and the passphrase, on a page served on this computer only', async () => {
    const { server } = await family();
    const f = await signIn(server, 'open sesame 42');
    expect(f.first).toContain('Continue with Google');
    expect(f.go.status).toBe(302);
    expect(f.go.headers.get('location')).toContain(`redirect_to=${encodeURIComponent(`http://127.0.0.1:${f.s.port}/callback`)}`);
    expect(f.back.status).toBe(302);
    expect(f.form).toContain('Type your family passphrase');
    expect(f.form).toContain('Sobti family');
    expect(f.s.ready).toBe(false);
    // tools refuse until the passphrase is in
    expect((await call(f.s, 'tijori_summary')).isError).toBe(true);
    // a form posted from somewhere else is refused
    expect((await f.post('open sesame 42', 'not-the-token')).status).toBe(403);
    expect(await (await f.post('wrong one')).text()).toContain('does not open this Tijori');
    expect(f.s.ready).toBe(false);
    expect(await (await f.post('open sesame 42')).text()).toContain('is open');
    expect(await f.waiting).toContain('Signed in as raghav@gmail.com');
    expect(f.s.ready).toBe(true);
    // the page is gone once it has done its job
    await expect(fetch(`${f.base}/`)).rejects.toThrow();
  });
  it('with nothing set up, asks once for the project on its own page, refuses a secret key, and remembers', async () => {
    const { server } = await family();
    const dir = await import('node:fs').then((fs) => fs.mkdtempSync('/tmp/tj-'));
    const savedPath = `${dir}/p.json`;
    const port = nextPort++;
    const s = new Session({ env: { TIJORI_MCP_PORT: String(port) }, http: server.http, openBrowser: false, savedPath });
    open = s;
    expect(s.status()).toContain('Not set up yet');
    void s.connect(3000);
    await new Promise((r) => setTimeout(r, 60));
    const base = `http://127.0.0.1:${port}`;
    const first = await (await fetch(`${base}/`)).text();
    expect(first).toContain('Connect to your Tijori project');
    const token = /name="token" value="([0-9a-f]+)"/.exec(first)![1]!;
    const post = (url: string, key: string) => fetch(`${base}/setup`, { method: 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token, url, key }).toString() });
    expect(await (await post(CONFIG.url, 'sb_secret_abcdefghijklmnopqrstuvwx')).text()).toContain('That is a secret key');
    expect((await post(`${CONFIG.url}/rest/v1/`, CONFIG.anonKey)).status).toBe(302);
    expect(await (await fetch(`${base}/`)).text()).toContain('Continue with Google');
    const again = new Session({ env: {}, openBrowser: false, savedPath });
    expect(again.status()).toContain('Not signed in');
  });
  it('forgets everything on disconnect', async () => {
    const { server } = await family();
    const f = await signIn(server, 'open sesame 42');
    await f.post('open sesame 42');
    await f.waiting;
    expect((await call(f.s, 'tijori_disconnect')).text).toContain('gone from memory');
    expect(f.s.ready).toBe(false);
    expect(f.s.book().entries()).toHaveLength(0);
    expect((await call(f.s, 'tijori_list_accounts')).isError).toBe(true);
  });
});

describe('what Claude can read and do', () => {
  async function ready() {
    const fam = await family();
    const f = await signIn(fam.server, 'open sesame 42');
    await f.post('open sesame 42');
    await f.waiting;
    return { ...fam, s: f.s };
  }
  it('reads balances, entries, spending and budgets from the decrypted ledger', async () => {
    const { s } = await ready();
    const accounts = JSON.parse((await call(s, 'tijori_list_accounts')).text) as { name: string; balance: string }[];
    expect(accounts.find((a) => a.name.includes('4821'))!.balance).toBe('AED 19,561.50');
    const list = JSON.parse((await call(s, 'tijori_list_entries', { text: 'carre' })).text) as { total: number; entries: { merchant: string; amount: string; category: string }[] };
    expect(list.total).toBe(1);
    expect(list.entries[0]).toMatchObject({ merchant: 'Carrefour', amount: '-AED 86.50', category: 'Groceries' });
    const page = JSON.parse((await call(s, 'tijori_list_entries', { limit: 2, offset: 2 })).text) as { total: number; returned: number };
    expect(page).toMatchObject({ total: 4, returned: 2 });
    const spend = JSON.parse((await call(s, 'tijori_spending', {})).text) as { totals: string[]; rows: Record<string, string>[] };
    expect(spend.totals).toEqual(['AED 438.50']);
    expect(spend.rows[0]).toMatchObject({ category: 'Fuel', spent: 'AED 310.00' });
    const budgets = JSON.parse((await call(s, 'tijori_list_budgets')).text) as Record<string, string>[];
    expect(budgets[0]).toMatchObject({ category: 'Groceries', limit: 'AED 600.00', spent: 'AED 86.50', left: 'AED 513.50' });
    expect((await call(s, 'tijori_summary')).text).toContain('"entries_in_book": 4');
  });
  it('knows deposits, investments, money lent and net worth', async () => {
    const { s } = await ready();
    const fds = JSON.parse((await call(s, 'tijori_list_deposits')).text) as Record<string, unknown>[];
    expect(fds[0]).toMatchObject({ bank: 'ADCB', kind: 'FD', amount: 'AED 50,000.00', rate: '4.5%', term: expect.stringContaining('2') });
    expect(String(fds[0]!.maturity_value)).toMatch(/^AED 5\d,/);
    const inv = JSON.parse((await call(s, 'tijori_list_investments')).text) as { mutual_funds: Record<string, string>[]; stocks: Record<string, string>[] };
    expect(inv.mutual_funds[0]).toMatchObject({ name: 'Parag Parikh Flexi Cap', invested: expect.stringContaining('2,40,000'), value: expect.stringContaining('3,00,000'), gain_pct: '25.0%' });
    expect(inv.stocks[0]).toMatchObject({ symbol: 'EMAAR', value: 'AED 1,450.00', gain: 'AED 11,450.00'.replace('11,450.00', '-8,550.00').replace('AED -', '-AED ') });
    const people = JSON.parse((await call(s, 'tijori_list_give_take')).text) as Record<string, string>[];
    expect(people[0]).toMatchObject({ name: 'Arjun', left: 'AED 1,500.00' });
    const worth = JSON.parse((await call(s, 'tijori_net_worth')).text) as { currency: string; assets: Record<string, string> }[];
    const aed = worth.find((w) => w.currency === 'AED')!;
    expect(aed.assets).toMatchObject({ 'Lent to others': 'AED 1,500.00', Stocks: 'AED 1,450.00' });
    expect(aed.assets['Fixed deposits']).toMatch(/^AED 5\d,/);
    expect(worth.map((w) => w.currency)).toContain('INR');
  });
  it('adds an entry that the phone then receives', async () => {
    const { s, env, storage } = await ready();
    const out = await call(s, 'tijori_add_entry', { account: '4821', kind: 'expense', amount: 45, merchant: 'Bubbles Car Wash', category: 'fuel', date: `${month}-09` });
    expect(out.isError).toBe(false);
    expect(out.text).toContain('Added expense of AED 45.00 at Bubbles Car Wash to Emirates NBD ••4821, under Fuel');
    await syncNow(env);
    const got = storage.store.entries().find((e) => e.merchant === 'Bubbles Car Wash')!;
    expect(got).toMatchObject({ accountId: 'a1', kind: 'expense', money: { minor: -4500, currency: 'AED' }, categoryId: 'fuel', source: 'manual' });
  });
  it('sees what the phone added since, before answering', async () => {
    const { s, env, storage } = await ready();
    storage.store.saveEntry(entry('e9', -1000, 'Late shop', 'groceries'));
    await syncNow(env);
    expect((await call(s, 'tijori_list_entries', { text: 'late' })).text).toContain('Late shop');
  });
  it('recategorises an entry, sets a budget, and explains a bad ask in words', async () => {
    const { s, env, storage } = await ready();
    expect((await call(s, 'tijori_update_entry', { id: 'e3', category: 'groceries' })).text).toContain('category to Groceries');
    expect((await call(s, 'tijori_set_budget', { category: 'fuel', currency: 'aed', limit: 500 })).text).toBe('Budget for Fuel is now AED 500.00 a month.');
    await syncNow(env);
    expect(storage.store.entries().find((e) => e.id === 'e3')!.categoryId).toBe('groceries');
    expect(JSON.parse(storage.settings.get('budgets')!)).toContainEqual({ categoryId: 'fuel', currency: 'AED', limitMinor: 50000 });
    const bad = await call(s, 'tijori_add_entry', { account: 'HSBC', kind: 'expense', amount: 5 });
    expect(bad.isError).toBe(true);
    expect(bad.text).toContain('No account matches "HSBC". Accounts: Emirates NBD ••4821, Mashreq ••7710.');
    expect((await call(s, 'tijori_add_entry', { account: '4821', kind: 'expense' })).text).toBe('Missing: amount.');
    expect((await call(s, 'tijori_add_entry', { account: '4821', kind: 'expense', amount: -5 })).isError).toBe(true);
  });
  it('makes an invoice with the country tax and marks it paid', async () => {
    const { s, env, storage } = await ready();
    const made = await call(s, 'tijori_create_invoice', {
      client_name: 'Acme Trading LLC',
      items: [
        { description: 'Design', price: 1000 },
        { description: 'Hosting', quantity: 12, price: 49 },
      ],
    });
    expect(made.text).toMatch(/Made invoice INV-\d{4}-001 for Acme Trading LLC: AED 1,667.40 including VAT 5% AED 79.40/);
    const india = await call(s, 'tijori_create_invoice', { client_name: 'Bharat Pvt Ltd', country: 'IN', items: [{ description: 'Consulting', price: 10000 }] });
    expect(india.text).toMatch(/INV-\d{4}-002 .*INR 11,800.00 including GST 18% INR 1,800.00/);
    expect((await call(s, 'tijori_create_invoice', { client_name: 'X', country: 'ZZ', items: [{ description: 'a', price: 1 }] })).isError).toBe(true);
    const list = JSON.parse((await call(s, 'tijori_list_invoices', { status: 'unpaid' })).text) as { number: string }[];
    expect(list).toHaveLength(2);
    expect((await call(s, 'tijori_mark_invoice_paid', { number: list[1]!.number })).text).toContain('marked paid');
    await syncNow(env);
    const saved = JSON.parse(storage.settings.get('invoices')!) as Invoice[];
    expect(saved.map((i) => i.status).sort()).toEqual(['paid', 'unpaid']);
    expect(saved.find((i) => i.to.name === 'Acme Trading LLC')!.from.name).toBe('Raghav Sobti');
  });
});

describe('the protocol', () => {
  const idle = new Session({ env: {}, openBrowser: false });
  it('introduces itself and lists its tools, none of which deletes', async () => {
    const init = (await answer({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18' } }, idle)) as { result: { protocolVersion: string; serverInfo: { name: string } } };
    expect(init.result).toMatchObject({ protocolVersion: '2025-06-18', serverInfo: { name: 'tijori' } });
    const list = (await answer({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, idle)) as { result: { tools: { name: string; annotations?: { destructiveHint: boolean; readOnlyHint: boolean } }[] } };
    const names = list.result.tools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['tijori_connect', 'tijori_summary', 'tijori_add_entry', 'tijori_create_invoice']));
    expect(names.some((n) => /delete|remove|wipe/.test(n))).toBe(false);
    expect(list.result.tools.find((t) => t.name === 'tijori_summary')!.annotations).toEqual({ readOnlyHint: true, destructiveHint: false });
    expect(new Set(names).size).toBe(names.length);
    expect(
      TOOLS.filter((t) => t.writes)
        .map((t) => t.name)
        .sort(),
    ).toEqual(['tijori_add_entry', 'tijori_create_invoice', 'tijori_mark_invoice_paid', 'tijori_set_budget', 'tijori_update_entry']);
  });
  it('ignores notifications and refuses what it does not know', async () => {
    expect(await answer({ jsonrpc: '2.0', method: 'notifications/initialized' }, idle)).toBeNull();
    expect(await answer({ jsonrpc: '2.0', id: 2, method: 'resources/list' }, idle)).toMatchObject({ error: { code: -32601 } });
    expect(await answer({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'nope' } }, new Proxy(idle, { get: (t, k) => (k === 'ready' ? true : Reflect.get(t, k)) }))).toMatchObject({ error: { code: -32602 } });
  });
  it('a book with no rows answers with empty lists, not errors', () => {
    const b = new Book([]);
    expect(b.listAccounts()).toEqual([]);
    expect(b.spending({}).rows).toEqual([]);
    expect(b.summary().entries_in_book).toBe(0);
  });
});
