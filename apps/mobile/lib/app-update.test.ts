import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-updates', () => ({}));
vi.mock('expo-file-system', () => ({ Paths: {} }));
vi.mock('expo-file-system/legacy', () => ({}));
vi.mock('../modules/sms-reader', () => ({}));
vi.mock('react-native', () => ({ Platform: { OS: 'android' }, Linking: {} }));

const { isNewer, newestApk } = await import('./app-update');

describe('app updates', () => {
  it('picks the newest apk-N release with an APK file', () => {
    const r = newestApk([
      { tag_name: 'apk-243', assets: [{ name: 'tijori.apk', browser_download_url: 'u243', size: 74e6 }] },
      { tag_name: 'apk-245', assets: [] },
      { tag_name: 'apk-244', assets: [{ name: 'tijori.apk', browser_download_url: 'u244', size: 75e6 }] },
      { tag_name: 'v1.0', assets: [{ name: 'tijori.apk', browser_download_url: 'x', size: 1 }] },
    ]);
    expect(r).toEqual({ build: 244, url: 'u244', sizeBytes: 75e6 });
  });

  it('offers only a newer build', () => {
    const r = { build: 244, url: '', sizeBytes: 0 };
    expect(isNewer(r, 244)).toBe(false);
    expect(isNewer(r, 243)).toBe(true);
    expect(isNewer(r, null)).toBe(true);
  });
});
