import type { ExpoConfig } from 'expo/config';

const PLAY_BLOCKED = ['android.permission.READ_SMS', 'android.permission.RECEIVE_SMS',
  'android.permission.REQUEST_INSTALL_PACKAGES', 'android.permission.READ_MEDIA_IMAGES',
  'android.permission.READ_MEDIA_VIDEO', 'android.permission.READ_EXTERNAL_STORAGE',
  'android.permission.WRITE_EXTERNAL_STORAGE', 'android.permission.SYSTEM_ALERT_WINDOW'];

/** Play is an isolated channel. Never share the sideload preview OTA or E2E scheme. */
export default ({ config }: { config: ExpoConfig }): ExpoConfig => {
  const play = process.env.EXPO_PUBLIC_TIJORI_PLAY === '1';
  if (play && process.env.EXPO_PUBLIC_TIJORI_TEST === '1') throw new Error('Play cannot enable test deep links');
  if (!play) return {
    ...config,
    scheme: process.env.EXPO_PUBLIC_TIJORI_TEST === '1' ? ['tijori', 'tijori-test'] : 'tijori',
  };
  return {
    ...config,
    scheme: 'tijori',
    android: {
      ...config.android,
      allowBackup: false,
      permissions: (config.android?.permissions ?? []).filter(p => !PLAY_BLOCKED.includes(p)),
      blockedPermissions: [...new Set([...(config.android?.blockedPermissions ?? []), ...PLAY_BLOCKED])],
    },
    plugins: [...(config.plugins ?? []), './plugins/play-manifest'],
    // No GitHub updater and no Expo updates in the Play flavor; Play delivers app updates.
    updates: { ...config.updates, enabled: false },
  };
};
