import { useEffect, useRef } from 'react';
import { Redirect, useLocalSearchParams, useRouter } from 'expo-router';
import { useAppState } from '../../lib/app-state';
import { isTestMode } from '../../lib/test-mode';

/** The web half of `tijori-test://inject-sms?sender=&body=&at=`: sends one message through the
 *  real capture pipeline, then returns to Home, same as the native deep link does. Reachable only
 *  by an in-app client-side navigation (an Expo Router `<Link>`, or `router.push`); a `page.goto`
 *  is a full document load and would lose whatever state a test already set up, so the Playwright
 *  suite drives this one through `window.__TIJORI_TEST__.injectSms` instead (see
 *  `lib/test-harness.tsx` and `e2e/playwright/specs/helpers.ts`) and never visits this route. */
export default function TestInjectSms() {
  if (!isTestMode()) return <Redirect href="/" />;
  return <TestInjectSmsInner />;
}

function TestInjectSmsInner() {
  const router = useRouter();
  const { injectSms } = useAppState();
  const { sender, body, at } = useLocalSearchParams<{ sender?: string; body?: string; at?: string }>();
  const done = useRef(false);

  useEffect(() => {
    if (done.current || !sender || !body || !at) return;
    done.current = true;
    injectSms(sender, body, at);
    router.replace('/(tabs)');
  }, [sender, body, at, injectSms, router]);

  return null;
}
