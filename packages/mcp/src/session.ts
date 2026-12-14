import { createServer, type Server } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { myVaults, pullRows, pushRows, type Conn, type VaultInfo } from '../../../apps/mobile/lib/cloud/api';
import { logEvent } from '../../../apps/mobile/lib/cloud/audit';
import { cleanConfig, isSecretKey, exchangeCode, googleSignInUrl, newPkce, refreshSession, sessionStale, type CloudConfig, type CloudSession } from '../../../apps/mobile/lib/cloud/auth';
import { subtlePort } from '../../../apps/mobile/lib/cloud/port-subtle';
import { WrongPassphrase, openText, openVaultKey, sealText } from '../../../apps/mobile/lib/cloud/vault-key';
import type { HttpFetch } from '../../../apps/mobile/lib/brokers';
import { Book, type Rec } from './book';
import type { Live } from './tools';

export const DEFAULT_PORT = 8787;

/**
 * Where the project address and publishable key are kept between sessions, when they were typed on the setup page.
 * Both are public: the apps carry them too. The passphrase and the session are never written here or anywhere.
 */
export const savedConfigPath = (home = homedir()): string => join(home, '.tijori', 'mcp-project.json');
function readSaved(path: string): { url: string; key: string } | null {
  try {
    const o = JSON.parse(readFileSync(path, 'utf8')) as { url?: unknown; key?: unknown };
    return typeof o.url === 'string' && typeof o.key === 'string' ? { url: o.url, key: o.key } : null;
  } catch {
    return null;
  }
}

// Every call says it comes from a Claude session, so the family's audit log shows it as such.
const tagged: HttpFetch = (url, init) => fetch(url, { ...init, headers: { ...(init?.headers ?? {}), 'X-Client-Info': 'tijori-claude' } }) as unknown as ReturnType<HttpFetch>;
const now = () => Math.floor(Date.now() / 1000);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const page = (title: string, body: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#17332A;color:#1C1A15;font:17px/1.5 system-ui,sans-serif}
main{width:min(440px,92vw);background:#F3EAD3;border-radius:20px;padding:32px;box-sizing:border-box}h1{margin:0 0 10px;font-size:26px}p{margin:0 0 16px;color:#5B5546}
a.b,button{display:block;width:100%;box-sizing:border-box;text-align:center;padding:14px;border:0;border-radius:12px;background:#17332A;color:#F3EAD3;font:700 17px system-ui;text-decoration:none;cursor:pointer}
input,select{width:100%;box-sizing:border-box;padding:13px;margin:0 0 12px;border:1.5px solid #C9BFA4;border-radius:12px;font:17px system-ui;background:#fff}.e{color:#A8281F}</style>
<main><h1>${esc(title)}</h1>${body}</main>`;

/**
 * One Claude session's way into a family Tijori. Signing in and the passphrase happen on a page this process
 * serves on this computer only. The passphrase and the key live in memory and are gone when the session ends:
 * nothing is written to disk, and the passphrase never passes through Claude.
 */
export class Session implements Live {
  private config: CloudConfig | null;
  private auth: CloudSession | null = null;
  private vault: VaultInfo | null = null;
  private keyHex = '';
  private seq = 0;
  private data = new Book([]);
  private server: Server | null = null;
  private pkce: { verifier: string } | null = null;
  private vaults: VaultInfo[] = [];
  /** Guards the passphrase form: only the page this process served can post to it. */
  private formToken = randomBytes(16).toString('hex');
  private waiters: (() => void)[] = [];

  private http: HttpFetch;
  readonly port: number;
  private openBrowser: boolean;

  private savedPath: string;

  constructor(o: { env?: Record<string, string | undefined>; http?: HttpFetch; openBrowser?: boolean; savedPath?: string } = {}) {
    const env = o.env ?? process.env;
    this.savedPath = o.savedPath ?? savedConfigPath();
    // the settings win; otherwise what the setup page saved last time
    const saved = readSaved(this.savedPath);
    this.config = cleanConfig(env.TIJORI_SUPABASE_URL ?? '', env.TIJORI_SUPABASE_KEY ?? '') ?? (saved ? cleanConfig(saved.url, saved.key) : null);
    this.port = Number(env.TIJORI_MCP_PORT ?? DEFAULT_PORT);
    this.http = o.http ?? tagged;
    this.openBrowser = o.openBrowser ?? true;
  }
  /** Where Google sends the person back to: this computer. It must be in the Supabase project's Redirect URLs. */
  get redirect(): string {
    return `http://127.0.0.1:${this.port}/callback`;
  }

  get ready(): boolean {
    return !!this.keyHex && !!this.vault;
  }
  status(): string {
    if (!this.config) return `Not set up yet. Call tijori_connect: a page on this computer asks once for the Supabase project URL and publishable key.`;
    if (!this.ready) return `Not signed in. Call tijori_connect, then sign in and type the passphrase at http://127.0.0.1:${this.port}/`;
    return `Signed in as ${this.auth?.email ?? 'someone'}. Open: ${this.vault!.name} (${this.vault!.role}). ${this.data.entries().length} entries in memory. Nothing is saved on this computer.`;
  }

  private async conn(): Promise<Conn> {
    if (!this.config || !this.auth) throw new Error('Not signed in. Call tijori_connect first.');
    if (sessionStale(this.auth, now())) this.auth = await refreshSession(this.config, this.auth, now(), this.http);
    return { config: this.config, token: this.auth.accessToken, http: this.http };
  }

  /** Starts the sign-in page on this computer and waits for the person to finish there. */
  async connect(waitMs = 170_000): Promise<string> {
    if (this.ready) return this.status();
    await this.listen();
    const url = `http://127.0.0.1:${this.port}/`;
    // try to open the browser. If that fails the link in the answer still works.
    if (this.openBrowser)
      try {
        const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
        spawn(cmd, process.platform === 'win32' ? ['/c', 'start', '', url] : [url], { stdio: 'ignore', detached: true })
          .on('error', () => undefined)
          .unref();
      } catch {
        /* no browser to open */
      }
    const done = await new Promise<boolean>((resolve) => {
      const t = setTimeout(() => resolve(false), waitMs);
      this.waiters.push(() => {
        clearTimeout(t);
        resolve(true);
      });
    });
    return done ? this.status() : `Waiting for you. Open ${url} in a browser on this computer, sign in with Google and type your family passphrase. Then ask again.`;
  }

  private listen(): Promise<void> {
    if (this.server) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const s = createServer(
        (req, res) =>
          void this.handle(req.url ?? '/', req.method ?? 'GET', req, res).catch((e: unknown) =>
            this.send(res, 500, page('Something went wrong', `<p class="e">${esc(e instanceof Error ? e.message : String(e))}</p><a class="b" href="/">Start again</a>`)),
          ),
      );
      s.once('error', (e: NodeJS.ErrnoException) => reject(new Error(e.code === 'EADDRINUSE' ? `Port ${this.port} on this computer is in use. Close the other Tijori session, or set TIJORI_MCP_PORT.` : e.message)));
      // this computer only: nothing else on the network can reach the page
      s.listen(this.port, '127.0.0.1', () => {
        this.server = s;
        resolve();
      });
    });
  }

  private send(res: import('node:http').ServerResponse, code: number, html: string, headers: Record<string, string> = {}) {
    res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...headers });
    res.end(html);
  }

  private async handle(rawUrl: string, method: string, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
    const url = new URL(rawUrl, `http://127.0.0.1:${this.port}`);
    if (!this.config) return this.setup(url, method, req, res);
    const config = this.config;
    if (this.ready) return this.send(res, 200, page('Tijori is open for Claude', '<p>Go back to Claude and ask away. Close this tab.</p><p>When this Claude session ends, it forgets the passphrase and the data.</p>'));
    if (url.pathname === '/' && !this.auth) {
      return this.send(
        res,
        200,
        page('Let Claude into your Tijori', `<p>Sign in with the Google account you use in Tijori. Then you type your family passphrase here, on this computer. Claude never sees it.</p><a class="b" href="/go">Continue with Google</a>`),
      );
    }
    if (url.pathname === '/go') {
      const p = newPkce(subtlePort);
      this.pkce = { verifier: p.verifier };
      return this.send(res, 302, '', { Location: googleSignInUrl(config, p.challenge, this.redirect) });
    }
    if (url.pathname === '/callback') {
      const code = url.searchParams.get('code');
      if (!code || !this.pkce) {
        const why = url.searchParams.get('error_description') ?? 'Google did not send a sign-in code.';
        return this.send(
          res,
          400,
          page('Sign-in did not finish', `<p class="e">${esc(why)}</p><p>In Supabase, Authentication, URL Configuration, the Redirect URLs must include <b>${esc(this.redirect)}</b>.</p><a class="b" href="/">Try again</a>`),
        );
      }
      this.auth = await exchangeCode(config, code, this.pkce.verifier, now(), this.http);
      this.pkce = null;
      this.vaults = await myVaults(await this.conn(), this.auth.userId);
      return this.send(res, 302, '', { Location: '/' });
    }
    if (url.pathname === '/' && method === 'GET') return this.send(res, 200, this.form(''));
    if (url.pathname === '/open' && method === 'POST') {
      const body = new URLSearchParams(
        await new Promise<string>((ok) => {
          let s = '';
          req.on('data', (c: Buffer) => (s += c.toString('utf8').slice(0, 4096 - s.length)));
          req.on('end', () => ok(s));
        }),
      );
      if (body.get('token') !== this.formToken) return this.send(res, 403, page('Not from this page', '<p class="e">That request did not come from the sign-in page.</p><a class="b" href="/">Start again</a>'));
      const pick = this.vaults.find((v) => v.id === body.get('vault')) ?? this.vaults[0];
      if (!pick) return this.send(res, 200, this.form('This Google account is not in any family Tijori.'));
      try {
        this.keyHex = await openVaultKey(subtlePort, body.get('passphrase') ?? '', pick.lock);
      } catch (e) {
        return this.send(res, 200, this.form(e instanceof WrongPassphrase ? 'That passphrase does not open this Tijori. Capital letters and spaces inside count.' : e instanceof Error ? e.message : String(e)));
      }
      this.vault = pick;
      await this.refresh();
      void logEvent(await this.conn(), pick.id, 'claude.connect');
      this.send(res, 200, page('Tijori is open for Claude', `<p>${esc(pick.name)} is open. Go back to Claude and ask away. Close this tab.</p><p>When this Claude session ends, it forgets the passphrase and the data.</p>`));
      for (const w of this.waiters.splice(0)) w();
      // the page has done its job: stop listening
      this.server?.close();
      this.server = null;
      return;
    }
    return this.send(res, 404, page('Nothing here', '<a class="b" href="/">Start again</a>'));
  }

  /** First time only: the project address and publishable key, the same two the Tijori app uses. */
  private async setup(url: URL, method: string, req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
    const form = (error: string) =>
      page(
        'Connect to your Tijori project',
        `<p>Once only. Paste the Supabase project URL and publishable key, the same two you put in the Tijori app. Both are public. Never paste the secret or service_role key.</p>${error ? `<p class="e">${esc(error)}</p>` : ''}<form method="post" action="/setup"><input type="hidden" name="token" value="${this.formToken}"><input name="url" placeholder="https://your-project.supabase.co" autocomplete="off" required><input name="key" placeholder="sb_publishable_..." autocomplete="off" required><button>Save</button></form>`,
      );
    if (url.pathname !== '/setup' || method !== 'POST') return this.send(res, 200, form(''));
    const body = new URLSearchParams(
      await new Promise<string>((ok) => {
        let s = '';
        req.on('data', (c: Buffer) => (s += c.toString('utf8').slice(0, 4096 - s.length)));
        req.on('end', () => ok(s));
      }),
    );
    if (body.get('token') !== this.formToken) return this.send(res, 403, page('Not from this page', '<a class="b" href="/">Start again</a>'));
    const key = (body.get('key') ?? '').trim();
    if (isSecretKey(key)) return this.send(res, 200, form('That is a secret key. It gives full access to the database and must never leave Supabase. Use the publishable key.'));
    const config = cleanConfig(body.get('url') ?? '', key);
    if (!config) return this.send(res, 200, form('Check the project URL (https://something.supabase.co) and the publishable key.'));
    mkdirSync(join(this.savedPath, '..'), { recursive: true, mode: 0o700 });
    writeFileSync(this.savedPath, JSON.stringify({ url: config.url, key: config.anonKey }), { mode: 0o600 });
    this.config = config;
    return this.send(res, 302, '', { Location: '/' });
  }

  private form(error: string): string {
    if (this.vaults.length === 0) return page('No family Tijori', `<p class="e">${esc(this.auth?.email ?? 'This account')} is not in any family Tijori. Sign in with the account you use in the app.</p>`);
    const pick =
      this.vaults.length > 1
        ? `<select name="vault">${this.vaults.map((v) => `<option value="${esc(v.id)}">${esc(v.name)} (${esc(v.role)})</option>`).join('')}</select>`
        : `<input type="hidden" name="vault" value="${esc(this.vaults[0]!.id)}"><p><b>${esc(this.vaults[0]!.name)}</b></p>`;
    return page(
      'Type your family passphrase',
      `<p>Signed in as ${esc(this.auth?.email ?? '')}. The passphrase stays on this computer, in memory, for this Claude session only.</p>${error ? `<p class="e">${esc(error)}</p>` : ''}<form method="post" action="/open"><input type="hidden" name="token" value="${this.formToken}">${pick}<input type="password" name="passphrase" placeholder="Passphrase" autofocus autocomplete="off" required><button>Open for Claude</button></form>`,
    );
  }

  // ---- what the tools use ----
  book = (): Book => this.data;
  newId = (prefix: string): string => `${prefix}_${crypto.randomUUID()}`;

  async refresh(): Promise<void> {
    if (!this.ready) throw new Error('Not signed in. Call tijori_connect first.');
    const rows = await pullRows(await this.conn(), this.vault!.id, this.seq);
    const fresh: Rec[] = [];
    for (const r of rows) {
      this.seq = Math.max(this.seq, r.seq);
      if (r.deleted) this.data.remove(r.kind, r.id);
      else fresh.push({ kind: r.kind, id: r.id, json: await openText(subtlePort, this.keyHex, r.body) });
    }
    this.data.apply(fresh);
  }

  async save(recs: readonly Rec[]): Promise<void> {
    if (!this.ready) throw new Error('Not signed in. Call tijori_connect first.');
    if (this.vault!.role === 'viewer') throw new Error('You can only look at this Tijori. Its owner has to let you edit.');
    const rows = [];
    for (const r of recs) rows.push({ kind: r.kind, id: r.id, body: await sealText(subtlePort, this.keyHex, r.json), deleted: false });
    await pushRows(await this.conn(), this.vault!.id, rows);
  }

  noteRead(tool: string): void {
    if (!this.ready) return;
    void this.conn()
      .then((c) => logEvent(c, this.vault!.id, 'claude.read', tool))
      .catch(() => undefined);
  }

  /** Forgets everything: the session, the key, the data. */
  disconnect(): string {
    this.auth = null;
    this.vault = null;
    this.keyHex = '';
    this.seq = 0;
    this.data = new Book([]);
    this.server?.close();
    this.server = null;
    return 'Signed out of this Claude session. The passphrase and the data are gone from memory.';
  }
}
