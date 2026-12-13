import type { HttpFetch } from '../brokers';
import { fromBase64, text, toBase64Url, utf8 } from './bytes';
import { sha256 } from './kdf';
import type { CryptoPort } from './port';

/** Where this family's Supabase project lives. The anon key is public by design: the database rules guard the data, not this key. */
export interface CloudConfig {
  url: string;
  anonKey: string;
}

export interface CloudSession {
  accessToken: string;
  refreshToken: string;
  /** Seconds since 1970 when the access token stops working. */
  expiresAt: number;
  userId: string;
  email: string;
  name: string;
}

export class CloudError extends Error {
  constructor(
    message: string,
    readonly status = 0,
    /** The sign-in is no longer good: ask the person to sign in again. */
    readonly needsLogin = false,
  ) {
    super(message);
  }
}

/** The app link Google sends the person back to. Add this exact address to the project's redirect list. */
export const APP_REDIRECT = 'tijori://cloud';

/** The project address out of whatever was pasted: a bare host, a full link with a path (the callback URL, the REST URL), stray spaces. Null when it is no https address. */
export function cleanUrl(url: string): string | null {
  const u = url.replace(/\s+/g, '');
  const m = /^(?:https:\/\/)?([a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?)(?:[/?#].*)?$/i.exec(u);
  return m ? `https://${m[1]!.toLowerCase()}` : null;
}

/** The key as pasted, without the spaces and line breaks a phone's paste can add. Null when it is too short to be a key. */
export function cleanKey(key: string): string | null {
  const k = key.replace(/\s+/g, '');
  return k.length >= 20 ? k : null;
}

/** A secret key opens the whole database past every rule. It must never be typed into a phone. */
export const isSecretKey = (key: string): boolean => {
  const k = key.replace(/\s+/g, '');
  if (k.startsWith('sb_secret_')) return true;
  const part = k.split('.')[1];
  if (!k.startsWith('eyJ') || !part) return false;
  try {
    return (JSON.parse(text(fromBase64(part))) as { role?: unknown }).role === 'service_role';
  } catch {
    return false;
  }
};

/** Tidies and checks a project address and key. Returns null when either cannot be right. */
export function cleanConfig(url: string, anonKey: string): CloudConfig | null {
  const u = cleanUrl(url);
  const k = cleanKey(anonKey);
  return u && k && !isSecretKey(k) ? { url: u, anonKey: k } : null;
}

/** Asks the project whether this key belongs to it and whether Google sign-in is on, before anyone leaves for Google. Returns null when all is well, else what to fix. */
export async function checkProject(config: CloudConfig, http: HttpFetch): Promise<string | null> {
  let res: Awaited<ReturnType<HttpFetch>>;
  try {
    res = await http(`${config.url}/auth/v1/settings`, { headers: { apikey: config.anonKey } });
  } catch {
    return 'Could not reach this project. Check the project URL and the internet.';
  }
  if (res.status === 401 || res.status === 403) return 'This key does not belong to this project. In Supabase tap Connect and copy the Publishable key again, whole.';
  if (res.status === 404) return 'No Supabase project at this URL. Copy the Project URL again from Connect.';
  if (!res.ok) return `The project answered HTTP ${res.status}. Try again in a minute.`;
  const b = await body(res);
  const external = (typeof b.external === 'object' && b.external !== null ? b.external : {}) as { google?: unknown };
  if (external.google !== true) return 'Google sign-in is off in this project. In Supabase open Authentication, Sign In / Providers, Google, turn it on and save.';
  return null;
}

// One code a person pastes on a new phone: where the project is and, for a family member, a one-time invite.
const CODE_PREFIX = 'TJ1.';
export interface PhoneCode {
  config: CloudConfig;
  invite?: string;
}

export function makePhoneCode(config: CloudConfig, invite?: string): string {
  return CODE_PREFIX + toBase64Url(utf8(JSON.stringify(invite ? { u: config.url, k: config.anonKey, t: invite } : { u: config.url, k: config.anonKey })));
}

export function readPhoneCode(code: string): PhoneCode | null {
  const c = code.replace(/\s+/g, '');
  if (!c.startsWith(CODE_PREFIX)) return null;
  try {
    const raw = JSON.parse(text(fromBase64(c.slice(CODE_PREFIX.length)))) as { u?: unknown; k?: unknown; t?: unknown };
    const config = typeof raw.u === 'string' && typeof raw.k === 'string' ? cleanConfig(raw.u, raw.k) : null;
    if (!config) return null;
    return typeof raw.t === 'string' && raw.t ? { config, invite: raw.t } : { config };
  } catch {
    return null;
  }
}

/** A fresh secret for one sign-in, and the fingerprint of it that goes to the server first (PKCE). */
export function newPkce(port: CryptoPort): { verifier: string; challenge: string } {
  const verifier = toBase64Url(port.random(32));
  return { verifier, challenge: toBase64Url(sha256(utf8(verifier))) };
}

/** The Google sign-in page for this project. Opens in the phone's browser, never inside the app. */
export function googleSignInUrl(config: CloudConfig, challenge: string, redirect = APP_REDIRECT): string {
  return `${config.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(redirect)}&code_challenge=${challenge}&code_challenge_method=s256`;
}

/** What came back on the app link: a code to trade in, an error to show, or nothing (the screen was opened by hand). */
export function readCallback(params: Record<string, string | string[] | undefined>): { code: string } | { error: string } | null {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const error = one(params.error_description) ?? one(params.error);
  if (error) return { error: error.replace(/\+/g, ' ') };
  const code = one(params.code);
  return code ? { code } : null;
}

const headers = (config: CloudConfig): Record<string, string> => ({ apikey: config.anonKey, 'Content-Type': 'application/json' });

async function body(res: Awaited<ReturnType<HttpFetch>>): Promise<Record<string, unknown>> {
  try {
    const b = (await res.json()) as unknown;
    return typeof b === 'object' && b !== null ? (b as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

const said = (b: Record<string, unknown>, status: number): string => {
  for (const k of ['error_description', 'msg', 'message', 'error']) if (typeof b[k] === 'string' && b[k]) return b[k] as string;
  return `HTTP ${status}`;
};

function toSession(b: Record<string, unknown>, nowSeconds: number): CloudSession {
  const user = (b.user ?? {}) as { id?: unknown; email?: unknown; user_metadata?: { full_name?: unknown; name?: unknown } };
  if (typeof b.access_token !== 'string' || typeof b.refresh_token !== 'string' || typeof user.id !== 'string') throw new CloudError('Sign-in: the server sent no session.');
  const meta = user.user_metadata ?? {};
  const email = typeof user.email === 'string' ? user.email : '';
  return {
    accessToken: b.access_token,
    refreshToken: b.refresh_token,
    expiresAt: nowSeconds + (typeof b.expires_in === 'number' ? b.expires_in : 3600),
    userId: user.id,
    email,
    name: typeof meta.full_name === 'string' ? meta.full_name : typeof meta.name === 'string' ? meta.name : email,
  };
}

/** Trades the code from the app link, plus the secret only this phone holds, for a session. */
export async function exchangeCode(config: CloudConfig, code: string, verifier: string, nowSeconds: number, http: HttpFetch): Promise<CloudSession> {
  const res = await http(`${config.url}/auth/v1/token?grant_type=pkce`, { method: 'POST', headers: headers(config), body: JSON.stringify({ auth_code: code, code_verifier: verifier }) });
  const b = await body(res);
  if (!res.ok)
    throw new CloudError(
      /invalid api key/i.test(said(b, res.status)) ? 'Sign-in: this project refused the key saved in Tijori. Tap Use a different project and paste the Publishable key again, whole.' : `Sign-in: ${said(b, res.status)}`,
      res.status,
      true,
    );
  return toSession(b, nowSeconds);
}

/** A new access token from the refresh token. A refused refresh means the person must sign in again. */
export async function refreshSession(config: CloudConfig, session: CloudSession, nowSeconds: number, http: HttpFetch): Promise<CloudSession> {
  const res = await http(`${config.url}/auth/v1/token?grant_type=refresh_token`, { method: 'POST', headers: headers(config), body: JSON.stringify({ refresh_token: session.refreshToken }) });
  const b = await body(res);
  if (!res.ok) throw new CloudError(`Sign-in ended: ${said(b, res.status)}`, res.status, res.status === 400 || res.status === 401 || res.status === 403);
  return toSession(b, nowSeconds);
}

/** True when the access token has under a minute left. */
export const sessionStale = (s: CloudSession, nowSeconds: number): boolean => s.expiresAt - nowSeconds < 60;

/** Tells the server to forget this sign-in. Never throws: signing out on the phone must always work. */
export async function signOutRemote(config: CloudConfig, session: CloudSession, http: HttpFetch): Promise<void> {
  try {
    await http(`${config.url}/auth/v1/logout?scope=local`, { method: 'POST', headers: { ...headers(config), Authorization: `Bearer ${session.accessToken}` } });
  } catch {
    /* offline: the token dies by itself within the hour */
  }
}
