import { describe, expect, it } from 'vitest';
import vercel from '../../../vercel.json';
import { chartUrl, fundUrl } from './price-urls';

describe('price addresses', () => {
  it('asks the price sites directly on the phone', () => {
    expect(chartUrl('^NSEI', '1d', '1y', false)).toBe('https://query1.finance.yahoo.com/v8/finance/chart/%5ENSEI?interval=1d&range=1y');
    expect(fundUrl('120503', false)).toBe('https://api.mfapi.in/mf/120503');
  });
  it('asks its own address on the web, and the host passes it on before the page fallback', () => {
    expect(chartUrl('TCS.NS', '1d', '1d', true)).toBe('/prices/chart/TCS.NS?interval=1d&range=1d');
    expect(fundUrl('120503', true)).toBe('/prices/fund/120503');
    expect(vercel.rewrites.map((r) => r.source)).toEqual(['/prices/chart/:symbol', '/prices/fund/:code', '/(.*)']);
  });
});
