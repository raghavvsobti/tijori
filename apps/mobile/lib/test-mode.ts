/** The test hooks (tijori-test:// deep links, /__test routes, window.__TIJORI_TEST__) exist only in
 *  builds made with EXPO_PUBLIC_TIJORI_TEST=1. A release build has none of them, so no website or
 *  app can open a link that wipes data or injects fake transactions. Read at call time, not import
 *  time, so tests can switch it. Metro inlines the literal at build time. */
export function isTestMode(): boolean {
  return process.env.EXPO_PUBLIC_TIJORI_TEST === '1';
}
