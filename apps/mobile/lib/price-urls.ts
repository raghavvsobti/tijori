import { Platform } from 'react-native';

/**
 * Where prices come from. The phone asks the price sites directly. A browser is not allowed to, so the live web app asks
 * its own address instead and the host passes the question on (see `rewrites` in vercel.json and netlify.toml).
 * Only the share or fund code is in it, never anything about the person.
 */
const throughHost = (): boolean => Platform.OS === 'web' && process.env.EXPO_PUBLIC_TIJORI_TEST !== '1' && process.env.NODE_ENV === 'production';

/** Daily prices of a share, index, metal or currency pair. */
export const chartUrl = (symbol: string, interval: string, range: string, host = throughHost()): string =>
  `${host ? '/prices/chart' : 'https://query1.finance.yahoo.com/v8/finance/chart'}/${encodeURIComponent(symbol)}?interval=${interval}&range=${range}`;

/** Every past price of a mutual fund, by its scheme code. */
export const fundUrl = (code: string, host = throughHost()): string => `${host ? '/prices/fund' : 'https://api.mfapi.in/mf'}/${encodeURIComponent(code)}`;
