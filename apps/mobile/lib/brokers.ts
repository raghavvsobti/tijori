import type { ImportedHolding } from './holdings';
import { sha256Hex } from './sha256';
import { totp } from './totp';

export type HttpFetch = (url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown>; text: () => Promise<string> }>;

const paise = (n: unknown): number => Math.round(Number(n) * 100);

export class BrokerError extends Error {
  constructor(
    message: string,
    readonly needsLogin = false,
  ) {
    super(message);
  }
}

/** Groww and Kite put the reason in different places. Returns the first one found, with Groww's error code when there is one. */
function reasonOf(body: Record<string, unknown>): string {
  const err = (typeof body.error === 'object' && body.error !== null ? body.error : {}) as { code?: unknown; message?: unknown };
  const msg = [body.message, err.message, body.error_description, typeof body.error === 'string' ? body.error : undefined].find((m) => typeof m === 'string' && m.trim()) as string | undefined;
  const code = typeof err.code === 'string' ? err.code : typeof body.code === 'string' ? body.code : '';
  return [code, msg?.trim()].filter(Boolean).join(' ');
}

/** A page that is not JSON (a firewall or proxy page) as one short line of its text. */
const gist = (text: string): string =>
  text
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);

async function readJson(res: Awaited<ReturnType<HttpFetch>>, who: string, hint?: (status: number) => string | undefined): Promise<Record<string, unknown>> {
  let text = '';
  try {
    text = await res.text();
  } catch {
    /* no body */
  }
  let body: Record<string, unknown> = {};
  let json = false;
  try {
    const parsed = JSON.parse(text) as unknown;
    if (typeof parsed === 'object' && parsed !== null) {
      body = parsed as Record<string, unknown>;
      json = true;
    }
  } catch {
    /* not JSON */
  }
  if (!res.ok) {
    const why = (json ? reasonOf(body) : gist(text)).replace(/[.\s]+$/, '');
    const extra = hint?.(res.status);
    const msg = `${who}: HTTP ${res.status}${why ? `, ${why}` : ''}${extra ? `. ${extra}` : ''}`;
    throw new BrokerError(msg, res.status === 401 || res.status === 403 || body.error_type === 'TokenException');
  }
  return body;
}

// Zerodha Kite Connect (free Personal plan). Login gives a request token on the redirect URL; the
// checksum turns it into an access token that lasts until about 6 AM the next day.

export const KITE_REDIRECT = 'https://127.0.0.1/tijori';
export const kiteLoginUrl = (apiKey: string) => `https://kite.zerodha.com/connect/login?v=3&api_key=${encodeURIComponent(apiKey)}`;

/** The request token from the redirect URL after a good login, or null. */
export function kiteRequestToken(url: string): string | null {
  const q = url.split('?')[1];
  if (!q) return null;
  const params = new Map(
    q
      .split('#')[0]!
      .split('&')
      .map((kv) => kv.split('=').map(decodeURIComponent) as [string, string]),
  );
  return params.get('status') === 'success' || params.has('request_token') ? (params.get('request_token') ?? null) : null;
}

export async function kiteSession(apiKey: string, secret: string, requestToken: string, http: HttpFetch): Promise<string> {
  const checksum = sha256Hex(apiKey + requestToken + secret);
  const res = await http('https://api.kite.trade/session/token', {
    method: 'POST',
    headers: { 'X-Kite-Version': '3', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `api_key=${encodeURIComponent(apiKey)}&request_token=${encodeURIComponent(requestToken)}&checksum=${checksum}`,
  });
  const token = ((await readJson(res, 'Zerodha')).data as { access_token?: string })?.access_token;
  if (!token) throw new BrokerError('Zerodha: no access token in reply');
  return token;
}

interface KiteHolding {
  tradingsymbol: string;
  exchange?: string;
  isin?: string;
  quantity?: number;
  t1_quantity?: number;
  average_price?: number;
  last_price?: number;
}
interface KiteFund {
  tradingsymbol: string;
  fund?: string;
  quantity?: number;
  average_price?: number;
  last_price?: number;
}

/** Shares (Kite) and mutual funds (Coin) held in Zerodha. */
export async function kiteHoldings(apiKey: string, accessToken: string, http: HttpFetch): Promise<ImportedHolding[]> {
  const headers = { 'X-Kite-Version': '3', Authorization: `token ${apiKey}:${accessToken}` };
  const shares = ((await readJson(await http('https://api.kite.trade/portfolio/holdings', { headers }), 'Zerodha')).data ?? []) as KiteHolding[];
  let funds: KiteFund[] = [];
  try {
    funds = ((await readJson(await http('https://api.kite.trade/mf/holdings', { headers }), 'Zerodha')).data ?? []) as KiteFund[];
  } catch (e) {
    if (e instanceof BrokerError && e.needsLogin) throw e;
  }
  const out: ImportedHolding[] = [];
  for (const h of shares) {
    const units = (h.quantity ?? 0) + (h.t1_quantity ?? 0);
    if (!(units > 0)) continue;
    out.push({
      kind: 'stock',
      ...(h.isin ? { isin: h.isin } : {}),
      symbol: `${h.tradingsymbol}${h.exchange === 'BSE' ? '.BO' : '.NS'}`,
      name: h.tradingsymbol,
      units,
      ...(h.last_price ? { priceMinor: paise(h.last_price) } : {}),
      ...(h.average_price ? { investedMinor: Math.round(paise(h.average_price) * units) } : {}),
    });
  }
  for (const f of funds) {
    if (!((f.quantity ?? 0) > 0)) continue;
    out.push({
      kind: 'fund',
      isin: f.tradingsymbol,
      name: f.fund ?? f.tradingsymbol,
      units: f.quantity!,
      ...(f.last_price ? { priceMinor: paise(f.last_price), valueMinor: Math.round(paise(f.last_price) * f.quantity!) } : {}),
      ...(f.average_price ? { investedMinor: Math.round(paise(f.average_price) * f.quantity!) } : {}),
    });
  }
  return out;
}

// Groww Trading API (paid plan). Key + secret make a token for the day; Groww asks you to approve
// the key on its website each day before this works.

/**
 * Groww's TOTP flow: the TOTP token goes in as the key, and a fresh 6 digit code made from the TOTP secret stands in for
 * the daily approval. Nothing to approve on the website, so this can run on its own every day.
 */
const TOTP_REFUSED = 'Check that the Trading API subscription is active, that you pasted the TOTP token (not the API key) with its own secret, and that the phone sets its time automatically';
const APPROVAL_REFUSED = 'Approve this key today on the Groww API keys page, or switch to Automatic with a TOTP token';
const HOLDINGS_REFUSED = 'Groww let Tijori log in but not read holdings. Check that the Trading API subscription is active';

export async function growwTotpToken(totpToken: string, totpSecret: string, nowSeconds: number, http: HttpFetch): Promise<string> {
  let code: string;
  try {
    code = totp(totpSecret, nowSeconds);
  } catch (e) {
    throw new BrokerError(`Groww: ${e instanceof Error ? e.message : 'the TOTP secret could not be read'}`);
  }
  const res = await http('https://api.groww.in/v1/token/api/access', {
    method: 'POST',
    headers: { Authorization: `Bearer ${totpToken}`, 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-VERSION': '1.0' },
    body: JSON.stringify({ key_type: 'totp', totp: code }),
  });
  const token = (await readJson(res, 'Groww login', (st) => (st === 401 || st === 403 ? TOTP_REFUSED : undefined))).token;
  if (typeof token !== 'string' || !token) throw new BrokerError('Groww login: no token. Check the TOTP token and secret, and that this phone has the right time.');
  return token;
}

export async function growwToken(apiKey: string, secret: string, nowSeconds: number, http: HttpFetch): Promise<string> {
  const timestamp = String(Math.floor(nowSeconds));
  const res = await http('https://api.groww.in/v1/token/api/access', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json', Accept: 'application/json', 'X-API-VERSION': '1.0' },
    body: JSON.stringify({ key_type: 'approval', checksum: sha256Hex(secret + timestamp), timestamp }),
  });
  const token = (await readJson(res, 'Groww login', (st) => (st === 401 || st === 403 ? APPROVAL_REFUSED : undefined))).token;
  if (typeof token !== 'string' || !token) throw new BrokerError('Groww login: no token. Approve the key on groww.in today, then try again.', true);
  return token;
}

interface GrowwHolding {
  isin?: string;
  trading_symbol?: string;
  quantity?: number;
  average_price?: number;
}

export async function growwHoldings(token: string, http: HttpFetch): Promise<ImportedHolding[]> {
  const body = await readJson(await http('https://api.groww.in/v1/holdings/user', { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'X-API-VERSION': '1.0' } }), 'Groww holdings', (st) =>
    st === 401 || st === 403 ? HOLDINGS_REFUSED : undefined,
  );
  const list = ((body.payload as { holdings?: GrowwHolding[] })?.holdings ?? []) as GrowwHolding[];
  return list
    .filter((h) => (h.quantity ?? 0) > 0 && (h.trading_symbol || h.isin))
    .map((h) => ({
      kind: 'stock' as const,
      ...(h.isin ? { isin: h.isin } : {}),
      ...(h.trading_symbol ? { symbol: `${h.trading_symbol}.NS` } : {}),
      name: h.trading_symbol ?? h.isin!,
      units: h.quantity!,
      ...(h.average_price ? { investedMinor: Math.round(paise(h.average_price) * h.quantity!), priceMinor: paise(h.average_price) } : {}),
    }));
}
