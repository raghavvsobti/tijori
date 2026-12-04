import { memoryStorage, type AppStorage } from '@tijori/capture';

/** Web build, and every Node test (vitest aliases 'react-native' to 'react-native-web', so
 *  Platform.OS is 'web' there too): everything lives in memory, gone on reload. The native build
 *  gets its own implementation, store-factory.native.ts, backed by @tijori/db/native (expo-sqlite);
 *  Metro picks whichever file matches the platform it bundles for. A `.native.ts` sibling, rather
 *  than a runtime `Platform.OS` branch, keeps expo-sqlite out of the web bundle entirely. */
export function openStorage(): AppStorage {
  return memoryStorage();
}
