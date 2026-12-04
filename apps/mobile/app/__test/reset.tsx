import { useEffect, useRef } from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import type { SEEDS as SeedMap } from '@tijori/test-kit';
import { isTestMode } from '../../lib/test-mode';
import { useAppState } from '../../lib/app-state';

/** The web half of the tijori-test:// contract (e2e/README.md): wipes the store and loads a named
 *  seed, then lands on Home, exactly like Maestro's `tijori-test://reset?seed=<name>` deep link
 *  does on native. A real route file, not a pathname watched from the root layout, because Expo
 *  Router's static web build 404s anything that isn't one before the layout ever runs. */
export default function TestReset() {
  if (!isTestMode()) return <Redirect href="/" />;
  return <TestResetInner />;
}

function TestResetInner() {
  const router = useRouter();
  const { reset } = useAppState();
  const { seed } = useLocalSearchParams<{ seed?: string }>();
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !seed) return;
    done.current = true;
    // Imported on demand, so a release bundle never pulls in the seed data.
    void import('@tijori/test-kit').then(({ SEEDS }) => {
      const found = (SEEDS as typeof SeedMap)[seed];
      if (found) reset(found);
      router.replace('/(tabs)');
    });
  }, [seed, reset, router]);

  return null;
}
