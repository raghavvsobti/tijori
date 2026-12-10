import { Redirect, useLocalSearchParams } from 'expo-router';
import { LockView } from '../../lib/app-lock';
import { isTestMode } from '../../lib/test-mode';

/** Test builds only: the lock screen on its own, because tests never have a fingerprint to lock behind. */
export default function TestLock() {
  const { failed } = useLocalSearchParams<{ failed?: string }>();
  if (!isTestMode()) return <Redirect href="/" />;
  return <LockView failed={failed === '1'} canUnlock onUnlock={() => undefined} />;
}
