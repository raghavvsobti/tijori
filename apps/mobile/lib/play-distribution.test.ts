import { afterEach, describe, expect, it, vi } from 'vitest';
import config from '../app.config';
import app from '../app.json';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});
describe('Play distribution', () => {
  it('keeps normal APK config unchanged but blocks native inherited permissions in Play', () => {
    vi.stubEnv('EXPO_PUBLIC_TIJORI_PLAY', '');
    vi.stubEnv('EXPO_PUBLIC_TIJORI_TEST', '');
    expect(config({ config: app.expo as unknown as Parameters<typeof config>[0]['config'] }).android?.permissions).toContain('android.permission.READ_SMS');
    vi.stubEnv('EXPO_PUBLIC_TIJORI_PLAY', '1');
    const result = config({ config: app.expo as Parameters<typeof config>[0]['config'] });
    for (const permission of ['READ_SMS', 'RECEIVE_SMS', 'REQUEST_INSTALL_PACKAGES']) {
      expect(result.android?.permissions).not.toContain('android.permission.' + permission);
      expect(result.android?.blockedPermissions).toContain('android.permission.' + permission);
    }
    expect(result.android?.permissions).toContain('android.permission.RECORD_AUDIO');
    expect(result.plugins).toContain('./plugins/play-manifest');
    expect(result.updates?.enabled).toBe(false);
    expect(result.scheme).toBe('tijori');
    expect(result.android?.intentFilters).toEqual(app.expo.android.intentFilters);
    vi.stubEnv('EXPO_PUBLIC_TIJORI_TEST', '1');
    expect(() => config({ config: app.expo as Parameters<typeof config>[0]['config'] })).toThrow();
  });
  it('does not fetch GitHub updates or enter the APK installer on Play', async () => {
    vi.stubEnv('EXPO_PUBLIC_TIJORI_PLAY', '1');
    const fetch = vi.fn(() => { throw new Error('unexpected network call'); });
    vi.stubGlobal('fetch', fetch);
    vi.doMock('react-native', () => ({ Platform: { OS: 'android' }, Linking: {} }));
    vi.doMock('expo-updates', () => ({}));
    vi.doMock('expo-file-system', () => ({ Paths: {} }));
    vi.doMock('expo-file-system/legacy', () => ({}));
    vi.doMock('../modules/sms-reader', () => ({}));
    const { findUpdate, installRelease } = await import('./app-update');
    expect(await findUpdate()).toEqual({ kind: 'none' });
    await expect(installRelease({ build: 999, url: 'https://example.invalid', sizeBytes: 1 }, () => undefined)).rejects.toThrow('Google Play');
    expect(fetch).not.toHaveBeenCalled();
  });
});
