import type { Settings } from '@tijori/capture';
import { BrokerError } from './brokers';
import { nowLocal } from './clock';
import { keepTechs, technicals, todaysTechs, type Technicals } from './guidance';
import { fundKey, mfapiUrl, parseMfapi } from './holdings';
import { holdingLines } from './invest-export';
import { INVEST_HISTORY_KEY, estimatedBefore, freshness, keep, snapshotOf, type Fresh, type Snapshot } from './invest-history';
import { BROKER_KEYS_KEY, SYNC_STATUS_KEY, kiteTokenLive, syncGroww, syncNav, syncZerodha, type BrokerKeys, type SyncStatus } from './invest-sync';
import { SIPS_KEY, STOCKS_KEY, type Sip, type Stock } from './investments';
import { readJson, writeJson } from './persisted';
import { foldRows, fundGroups, fundRow } from './portfolio';
import { PRICE_STATUS_KEY, syncPrices, type PriceStatus } from './price-sync';
import { parseSeries, yahooSymbol } from './prices';

const ok = (r?: { at: string; error?: string }) => (r && !r.error ? r.at : undefined);

/** Which sources were synced recently enough for a report. */
export function reportFreshness(settings: Settings, now = nowLocal()): Fresh[] {
  const status = readJson<SyncStatus>(settings, SYNC_STATUS_KEY, {});
  const keys = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  const price = readJson<PriceStatus | null>(settings, PRICE_STATUS_KEY, null);
  const stocks = readJson<Stock[]>(settings, STOCKS_KEY, []);
  const sips = readJson<Sip[]>(settings, SIPS_KEY, []);
  const z = ok(status.zerodha);
  const g = ok(status.groww);
  const n = ok(status.nav);
  return freshness(now, {
    ...(z ? { zerodha: z } : {}),
    ...(g ? { groww: g } : {}),
    ...(n ? { nav: n } : {}),
    ...(price && price.updated > 0 ? { prices: price.at } : {}),
    has: { zerodha: !!keys.zerodha, groww: !!keys.groww, funds: sips.some((s) => s.isin || s.units), stocks: stocks.length > 0 },
  });
}

export interface Freshened {
  fresh: Fresh[];
  /** Zerodha needs today's login before it can sync. */
  needsZerodhaLogin: boolean;
}

/**
 * Before a report: syncs every source that was not synced recently. Groww, NAVs and prices sync by themselves.
 * Zerodha syncs when today's login is still good; otherwise the caller asks the user to log in.
 */
export async function freshenForReport(settings: Settings): Promise<Freshened> {
  const stale = new Set(
    reportFreshness(settings)
      .filter((f) => !f.fresh)
      .map((f) => f.key),
  );
  const keys = readJson<BrokerKeys>(settings, BROKER_KEYS_KEY, {});
  let needsZerodhaLogin = false;
  const jobs: Promise<unknown>[] = [];
  if (stale.has('groww')) jobs.push(syncGroww(settings).catch(() => null));
  if (stale.has('zerodha')) {
    if (keys.zerodha?.accessToken && kiteTokenLive(keys.zerodha.tokenAt, nowLocal())) {
      jobs.push(
        syncZerodha(settings).catch((e: unknown) => {
          if (e instanceof BrokerError && e.needsLogin) needsZerodhaLogin = true;
        }),
      );
    } else needsZerodhaLogin = true;
  }
  await Promise.all(jobs);
  if (stale.has('nav')) await syncNav(settings, true).catch(() => null);
  // Holdings may have changed, so prices always refresh after a broker sync.
  if (stale.has('prices') || jobs.length) await syncPrices(settings, true).catch(() => null);
  return { fresh: reportFreshness(settings), needsZerodhaLogin };
}

/** Saves today's snapshot (the last one of the day wins). The first ever save also adds a stand-in for the day before. */
export function saveSnapshot(settings: Settings, at = nowLocal()): Snapshot[] {
  const rows = holdingLines(readJson<Stock[]>(settings, STOCKS_KEY, []), readJson<Sip[]>(settings, SIPS_KEY, []));
  let history = readJson<Snapshot[]>(settings, INVEST_HISTORY_KEY, []);
  if (!rows.length) return history;
  if (!history.length) history = keep(history, estimatedBefore(rows, at));
  history = keep(history, snapshotOf(rows, at));
  writeJson(settings, INVEST_HISTORY_KEY, history);
  return history;
}

type Http = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;
const HEADERS = { headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' } };

/** A year of prices for every holding, turned into trend numbers. Uses today's AI guidance check when there is one. */
export async function loadTechs(settings: Settings, day: string, http: Http = fetch as unknown as Http): Promise<Record<string, Technicals | null>> {
  const kept = todaysTechs(day);
  if (kept) return kept;
  const stocks = readJson<Stock[]>(settings, STOCKS_KEY, []);
  const sips = readJson<Sip[]>(settings, SIPS_KEY, []);
  const groups = fundGroups(sips, fundKey);
  const byId = new Map(sips.map((f) => [f.id, f]));
  const funds = foldRows(
    sips.map((f) => fundRow(f)),
    (r) => groups.get(r.id) ?? r.id,
  );
  const out: Record<string, Technicals | null> = {};
  const closes = async (load: () => Promise<number[]>) => {
    try {
      return await load();
    } catch {
      return [];
    }
  };
  await Promise.all([
    ...stocks.map(async (s) => {
      const list = await closes(async () => {
        const res = await http(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSymbol(s))}?interval=1d&range=1y`, HEADERS);
        return res.ok ? parseSeries(await res.json()) : [];
      });
      out[s.id] = technicals(list);
    }),
    ...funds.map(async (r) => {
      const code = (r.ids ?? [r.id]).map((id) => byId.get(id)?.schemeCode).find(Boolean);
      const list = code
        ? await closes(async () => {
            const res = await http(mfapiUrl(code));
            return res.ok
              ? parseMfapi(await res.json())
                  .slice(-260)
                  .map(([, nav]) => nav)
              : [];
          })
        : [];
      out[r.id] = technicals(list);
    }),
  ]);
  if (Object.values(out).some(Boolean)) keepTechs(day, out);
  return out;
}
