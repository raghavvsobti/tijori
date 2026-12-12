import type { Settings } from '@tijori/capture';
import { BrokerError, growwHoldings, growwToken, growwTotpToken, kiteHoldings, kiteSession, type HttpFetch } from './brokers';
import { nowLocal } from './clock';
import { AMFI_URL, applyNavs, mergeFunds, mergeStocks, mfapiUrl, parseAmfiFull, parseMfapi, searchUrl, symbolFromSearch, type ImportedHolding } from './holdings';
import { SIPS_KEY, STOCKS_KEY, type HoldingSource, type Sip, type Stock } from './investments';
import { readJson, writeJson } from './persisted';

/** Broker keys and the CAS password. Kept in this phone's database only, never sent anywhere
 *  except to the broker they belong to. */
export const BROKER_KEYS_KEY = 'brokerKeys';
export const SYNC_STATUS_KEY = 'investSync';

export interface BrokerKeys {
  zerodha?: { apiKey: string; secret: string; accessToken?: string; tokenAt?: string };
  /** `mode: 'totp'`: apiKey holds the TOTP token and secret the TOTP secret. Syncs with no daily approval. */
  groww?: { apiKey: string; secret: string; mode?: 'totp' | 'approval' };
  casPassword?: string;
}

export interface SyncResult {
  at: string;
  shares: number;
  funds: number;
  error?: string;
}
export type SyncStatus = Partial<Record<'zerodha' | 'groww' | 'cas' | 'nav', SyncResult>>;

const http: HttpFetch = (url, init) => fetch(url, init as RequestInit) as unknown as ReturnType<HttpFetch>;

/** Kite tokens run out at about 6 AM. True when a token got at `tokenAt` still works at `now`. */
export function kiteTokenLive(tokenAt: string | undefined, now: string): boolean {
  if (!tokenAt) return false;
  const day = now.slice(0, 10);
  const sixToday = `${day}T06:00`;
  if (now >= sixToday) return tokenAt >= sixToday;
  const d = new Date(`${day}T00:00:00`);
  d.setDate(d.getDate() - 1);
  const y = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return tokenAt >= `${y}T06:00`;
}

const setStatus = (settings: Settings, key: keyof SyncStatus, r: SyncResult) => writeJson(settings, SYNC_STATUS_KEY, { ...readJson<SyncStatus>(settings, SYNC_STATUS_KEY, {}), [key]: r });

/** Finds the NSE symbol for shares that only have an ISIN, so their price updates daily. */
export async function resolveSymbols(list: readonly ImportedHolding[], get: HttpFetch = http): Promise<ImportedHolding[]> {
  return Promise.all(
    list.map(async (h) => {
      if (h.kind !== 'stock' || h.symbol || !h.isin) return h;
      try {
        const res = await get(searchUrl(h.isin), { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } });
        const sym = res.ok ? symbolFromSearch(await res.json()) : null;
        return sym ? { ...h, symbol: sym } : h;
      } catch {
        return h;
      }
    }),
  );
}

/** Writes holdings from one source into Stocks and Mutual funds. */
export function applyHoldings(settings: Settings, list: readonly ImportedHolding[], source: HoldingSource): { shares: number; funds: number } {
  const now = nowLocal();
  writeJson(settings, STOCKS_KEY, mergeStocks(readJson<Stock[]>(settings, STOCKS_KEY, []), list, source, now));
  writeJson(settings, SIPS_KEY, mergeFunds(readJson<Sip[]>(settings, SIPS_KEY, []), list, source, now.slice(0, 10)));
  return { shares: list.filter((h) => h.kind === 'stock').length, funds: list.filter((h) => h.kind === 'fund').length };
}

async function run(settings: Settings, key: keyof SyncStatus, source: HoldingSource, load: () => Promise<ImportedHolding[]>): Promise<SyncResult> {
  const at = nowLocal();
  try {
    const list = await resolveSymbols(await load());
    const r: SyncResult = { at, ...applyHoldings(settings, list, source) };
    setStatus(settings, key, r);
    return r;
  } catch (e) {
    const r: SyncResult = { at, shares: 0, funds: 0, error: e instanceof Error ? e.message : String(e) };
    setStatus(settings, key, r);
    if (e instanceof BrokerError && e.needsLogin) throw e;
    return r;
  }
}

/** After the Kite login page hands back a request token. */
export async function finishKiteLogin(settings: Settings, requestToken: string, get: HttpFetch = http): Promise<SyncResult> {
  const keys = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const z = keys.zerodha;
  if (!z) throw new BrokerError('Add your Zerodha key first');
  const accessToken = await kiteSession(z.apiKey, z.secret, requestToken, get);
  writeJson(settings, BROKER_KEYS_KEY, { ...keys, zerodha: { ...z, accessToken, tokenAt: nowLocal() } });
  return syncZerodha(settings, get);
}

/** Syncs Zerodha with today's token. Throws BrokerError(needsLogin) when a fresh login is needed. */
export async function syncZerodha(settings: Settings, get: HttpFetch = http): Promise<SyncResult> {
  const z = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {}).zerodha;
  if (!z?.accessToken || !kiteTokenLive(z.tokenAt, nowLocal())) throw new BrokerError('Log in to Zerodha for today', true);
  return run(settings, 'zerodha', 'zerodha', () => kiteHoldings(z.apiKey, z.accessToken!, get));
}

export async function syncGroww(settings: Settings, get: HttpFetch = http): Promise<SyncResult> {
  const g = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {}).groww;
  if (!g) throw new BrokerError('Add your Groww key first');
  const token = () => (g.mode === 'totp' ? growwTotpToken(g.apiKey, g.secret, Date.now() / 1000, get) : growwToken(g.apiKey, g.secret, Date.now() / 1000, get));
  return run(settings, 'groww', 'groww', async () => growwHoldings(await token(), get));
}

/** Holdings read from a CAS PDF the user already reviewed. */
export async function importCas(settings: Settings, list: readonly ImportedHolding[]): Promise<SyncResult> {
  return run(settings, 'cas', 'cas', async () => [...list]);
}

/** Daily: today's NAV from AMFI for every fund with units. */
export async function syncNav(settings: Settings, force = false, get: HttpFetch = http): Promise<SyncResult | null> {
  const sips = readJson<Sip[]>(settings, SIPS_KEY, []);
  if (!sips.some((s) => s.isin || s.units)) return null;
  const last = readJson<SyncStatus>(settings, SYNC_STATUS_KEY, {}).nav;
  const now = nowLocal();
  if (!force && last && !last.error && (new Date(`${now}:00`).getTime() - new Date(`${last.at}:00`).getTime()) / 60_000 < 180) return last;
  try {
    const res = await get(AMFI_URL);
    if (!res.ok) throw new Error(`AMFI: HTTP ${res.status}`);
    const navs = parseAmfiFull(await res.text());
    const latest = readJson<Sip[]>(settings, SIPS_KEY, []);
    let next = applyNavs(latest, navs);
    // A fund seen for the first time has no previous NAV yet, so no 1D change. Take the last two
    // NAVs from mfapi.in once for those (a few at most each run).
    const missing = next.filter((f) => f.schemeCode && f.prevNav === undefined).slice(0, 12);
    const prev = new Map<string, number>();
    await Promise.all(
      missing.map(async (f) => {
        try {
          const r = await get(mfapiUrl(f.schemeCode!));
          const hist = r.ok ? parseMfapi(await r.json()) : [];
          if (hist.length >= 2) prev.set(f.id, hist[hist.length - 2]![1]);
        } catch {
          /* try again next run */
        }
      }),
    );
    if (prev.size) next = next.map((f) => (prev.has(f.id) ? { ...f, prevNav: prev.get(f.id)! } : f));
    writeJson(settings, SIPS_KEY, next);
    const r: SyncResult = { at: now, shares: 0, funds: next.filter((s, i) => s !== latest[i]).length };
    setStatus(settings, 'nav', r);
    return r;
  } catch (e) {
    const r: SyncResult = { at: now, shares: 0, funds: 0, error: e instanceof Error ? e.message : String(e) };
    setStatus(settings, 'nav', r);
    return r;
  }
}

/** Once a day on launch: fund NAVs, Zerodha if today's login is still good, and Groww. Quiet on failure. */
export async function dailyInvestSync(settings: Settings): Promise<void> {
  const today = nowLocal().slice(0, 10);
  const status = readJson<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const keys = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const due = (k: keyof SyncStatus) => status[k]?.at.slice(0, 10) !== today;
  const jobs: Promise<unknown>[] = [];
  if (keys.zerodha?.accessToken && kiteTokenLive(keys.zerodha.tokenAt, nowLocal()) && due('zerodha')) jobs.push(syncZerodha(settings).catch(() => null));
  if (keys.groww && due('groww')) jobs.push(syncGroww(settings).catch(() => null));
  await Promise.all(jobs);
  await syncNav(settings);
}
