import { memoryStorage, type AppStorage } from '@tijori/capture';
import { isTestMode } from './test-mode';
import { browserStorage } from './web-storage';

/** The web app: the ledger and settings live in this browser, so a reload keeps everything. Test builds stay in memory. */
export function openStorage(): AppStorage {
  if (isTestMode() || typeof window === 'undefined' || !window.localStorage) return memoryStorage();
  const s = browserStorage(window.localStorage);
  // Write what is waiting when the tab is hidden or closed.
  window.addEventListener('pagehide', () => s.flush());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') s.flush();
  });
  return s;
}
