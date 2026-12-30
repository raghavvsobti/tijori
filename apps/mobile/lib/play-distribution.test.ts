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
    for (const permission of ['READ_SMS', 'RECEIVE_SMS', 'REQUEST_INSTALL_PACKAGES', 'READ_MEDIA_IMAGES', 'READ_MEDIA_VIDEO', 'READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW']) {
      expect(result.android?.permissions).not.toContain('android.permission.' + permission);
      expect(result.android?.blockedPermissions).toContain('android.permission.' + permission);
    }
    expect(result.android?.permissions).toContain('android.permission.RECORD_AUDIO');
    expect(result.android?.allowBackup).toBe(false);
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
  it('blocks native SMS, notification capture and installer entry points, but keeps document reading', async () => {
    vi.doUnmock('../modules/sms-reader');
    vi.stubEnv('EXPO_PUBLIC_TIJORI_PLAY', '1');
    const native = {
      getPermissionStatus: vi.fn(async () => 'granted'),
      requestPermission: vi.fn(async () => 'granted'),
      scanInbox: vi.fn(async () => []), addListener: vi.fn(), isNotificationAccessGranted: vi.fn(() => true),
      drainUpiNotifications: vi.fn(() => []), openNotificationAccessSettings: vi.fn(), lastUpiNotification: vi.fn(),
      installApk: vi.fn(), openInstallSettings: vi.fn(), canInstallApps: vi.fn(() => true), setWatch: vi.fn(),
      readPdfText: vi.fn(async () => 'DUMMY STATEMENT'),
    };
    vi.doMock('react-native', () => ({ Platform: { OS: 'android' } }));
    vi.doMock('expo-modules-core', () => ({ requireOptionalNativeModule: () => native }));
    vi.doMock('./pdf-web', () => ({ readPdfInBrowser: vi.fn() }));
    const reader = await import('../modules/sms-reader');
    expect(await reader.getPermissionStatus()).toBe('unsupported');
    expect(await reader.requestPermission()).toBe('unsupported');
    expect(await reader.scanInbox()).toEqual([]);
    expect(reader.addSmsReceivedListener(() => {})).toBeNull();
    expect(reader.isNotificationAccessGranted()).toBe(false);
    reader.openNotificationAccessSettings();
    expect(reader.drainUpiNotifications(()=>'dummy')).toEqual([]);
    expect(reader.addUpiNudgeListener(() => {})).toBeNull();
    expect(reader.lastUpiNotification()).toBeNull();
    reader.setWatch(['dummy'], true);
    expect(reader.canInstallApk()).toBe(false);
    expect(reader.canInstallApps()).toBe(false);
    reader.openInstallSettings();
    reader.installApk('dummy');
    for (const f of Object.values(native)) expect(f).not.toHaveBeenCalled();
    expect(await reader.readPdfText('dummy','')).toBe('DUMMY STATEMENT');
    expect(native.readPdfText).toHaveBeenCalledOnce();
    vi.resetModules();
    vi.stubEnv('EXPO_PUBLIC_TIJORI_PLAY', '');
    const direct = await import('../modules/sms-reader');
    expect(await direct.getPermissionStatus()).toBe('granted');
    expect(direct.canInstallApk()).toBe(true);
    direct.installApk('dummy');
    expect(native.installApk).toHaveBeenCalledWith('dummy');
  });
});
