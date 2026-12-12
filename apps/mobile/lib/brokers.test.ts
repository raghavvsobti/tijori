import { describe, expect, it } from 'vitest';
import { BrokerError, growwHoldings, growwToken, growwTotpToken, kiteHoldings, kiteLoginUrl, kiteRequestToken, kiteSession, type HttpFetch } from './brokers';
import { sha256Hex } from './sha256';

type Call = { url: string; init?: Parameters<HttpFetch>[1] };
const fake = (routes: Record<string, [number, unknown]>) => {
  const calls: Call[] = [];
  const http: HttpFetch = async (url, init) => {
    calls.push({ url, ...(init ? { init } : {}) });
    const [status, body] = routes[url] ?? [404, { message: 'nope' }];
    return { ok: status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
  return { http, calls };
};

describe('Zerodha', () => {
  it('builds the login URL and reads the request token', () => {
    expect(kiteLoginUrl('ab c')).toBe('https://kite.zerodha.com/connect/login?v=3&api_key=ab%20c');
    expect(kiteRequestToken('https://127.0.0.1/tijori?action=login&type=login&status=success&request_token=RT1')).toBe('RT1');
    expect(kiteRequestToken('https://127.0.0.1/tijori?status=cancelled')).toBeNull();
    expect(kiteRequestToken('https://127.0.0.1/tijori')).toBeNull();
  });
  it('swaps the request token with a checksum', async () => {
    const { http, calls } = fake({ 'https://api.kite.trade/session/token': [200, { data: { access_token: 'AT' } }] });
    expect(await kiteSession('KEY', 'SEC', 'RT', http)).toBe('AT');
    expect(calls[0]!.init?.body).toBe(`api_key=KEY&request_token=RT&checksum=${sha256Hex('KEYRTSEC')}`);
  });
  it('reads shares and Coin funds', async () => {
    const { http, calls } = fake({
      'https://api.kite.trade/portfolio/holdings': [
        200,
        {
          data: [
            { tradingsymbol: 'INFY', exchange: 'NSE', isin: 'INE009A01021', quantity: 4, t1_quantity: 1, average_price: 1500, last_price: 1800.5 },
            { tradingsymbol: 'ZERO', quantity: 0 },
            { tradingsymbol: 'SBIN', exchange: 'BSE', quantity: 2, average_price: 600 },
          ],
        },
      ],
      'https://api.kite.trade/mf/holdings': [200, { data: [{ tradingsymbol: 'INF846K01DP8', fund: 'AXIS BLUECHIP', quantity: 10.5, average_price: 50, last_price: 60 }] }],
    });
    expect(await kiteHoldings('K', 'T', http)).toEqual([
      { kind: 'stock', isin: 'INE009A01021', symbol: 'INFY.NS', name: 'INFY', units: 5, priceMinor: 180_050, investedMinor: 750_000 },
      { kind: 'stock', symbol: 'SBIN.BO', name: 'SBIN', units: 2, investedMinor: 120_000 },
      { kind: 'fund', isin: 'INF846K01DP8', name: 'AXIS BLUECHIP', units: 10.5, priceMinor: 6000, valueMinor: 63_000, investedMinor: 52_500 },
    ]);
    expect(calls[0]!.init?.headers?.Authorization).toBe('token K:T');
  });
  it('asks for login again when the token expired', async () => {
    const { http } = fake({ 'https://api.kite.trade/portfolio/holdings': [403, { error_type: 'TokenException', message: 'Incorrect api_key or access_token.' }] });
    await expect(kiteHoldings('K', 'T', http)).rejects.toMatchObject({ needsLogin: true, message: 'Zerodha: Incorrect api_key or access_token.' });
  });
});

describe('Groww', () => {
  it('gets a token with secret + timestamp checksum', async () => {
    const { http, calls } = fake({ 'https://api.groww.in/v1/token/api/access': [200, { token: 'GT' }] });
    expect(await growwToken('KEY', 'SEC', 1765000000.7, http)).toBe('GT');
    expect(JSON.parse(calls[0]!.init!.body!)).toEqual({ key_type: 'approval', checksum: sha256Hex('SEC1765000000'), timestamp: '1765000000' });
    expect(calls[0]!.init?.headers?.Authorization).toBe('Bearer KEY');
  });
  it('gets a token with a TOTP code and no approval', async () => {
    const { http, calls } = fake({ 'https://api.groww.in/v1/token/api/access': [200, { token: 'TT' }] });
    expect(await growwTotpToken('TOTPTOKEN', 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ', 59, http)).toBe('TT');
    expect(JSON.parse(calls[0]!.init!.body!)).toEqual({ key_type: 'totp', totp: '287082' });
    expect(calls[0]!.init?.headers?.Authorization).toBe('Bearer TOTPTOKEN');
  });
  it('explains a bad TOTP secret or a refused code', async () => {
    const { http } = fake({ 'https://api.groww.in/v1/token/api/access': [200, {}] });
    await expect(growwTotpToken('T', 'not base32!', 1, http)).rejects.toThrow(/does not belong/);
    await expect(growwTotpToken('T', 'GEZDGNBVGY3TQOJQ', 1, http)).rejects.toThrow(/Check the TOTP token/);
  });
  it('explains a missing approval', async () => {
    const { http } = fake({ 'https://api.groww.in/v1/token/api/access': [200, {}] });
    await expect(growwToken('K', 'S', 1, http)).rejects.toBeInstanceOf(BrokerError);
  });
  it('reads holdings', async () => {
    const { http } = fake({
      'https://api.groww.in/v1/holdings/user': [
        200,
        {
          status: 'SUCCESS',
          payload: {
            holdings: [
              { isin: 'INE002A01018', trading_symbol: 'RELIANCE', quantity: 10, average_price: 1200 },
              { trading_symbol: 'X', quantity: 0 },
            ],
          },
        },
      ],
    });
    expect(await growwHoldings('GT', http)).toEqual([{ kind: 'stock', isin: 'INE002A01018', symbol: 'RELIANCE.NS', name: 'RELIANCE', units: 10, investedMinor: 1_200_000, priceMinor: 120_000 }]);
  });
});
