import type { StoreSeed } from '@tijori/capture';
import { isTestMode } from './test-mode';

/** Looks up a named test seed. The seed data is required only in test builds, so a release bundle
 *  never carries it. Synchronous on purpose: the reset route must finish before the next step of a
 *  test starts. */
export function findTestSeed(name: string): StoreSeed | undefined {
  if (!isTestMode()) return undefined;
  const { SEEDS } = require('@tijori/test-kit') as { SEEDS: Record<string, StoreSeed> };
  return SEEDS[name];
}
