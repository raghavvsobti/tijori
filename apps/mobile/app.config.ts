import type { ExpoConfig } from 'expo/config';

/** app.json holds the shared config. The extra `tijori-test` URL scheme (E2E deep links) is added
 *  only when building for tests: EXPO_PUBLIC_TIJORI_TEST=1. */
export default ({ config }: { config: ExpoConfig }): ExpoConfig => ({
  ...config,
  scheme: process.env.EXPO_PUBLIC_TIJORI_TEST === '1' ? ['tijori', 'tijori-test'] : 'tijori',
});
