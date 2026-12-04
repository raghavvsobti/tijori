// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SEEDS } from '@tijori/test-kit';

const redirect = vi.fn();
const replace = vi.fn();
const reset = vi.fn();
const injectSms = vi.fn();
let params: Record<string, string> = {};

vi.mock('expo-router', () => ({
  Redirect: ({ href }: { href: string }) => {
    redirect(href);
    return null;
  },
  useRouter: () => ({ replace }),
  useLocalSearchParams: () => params,
}));
vi.mock('./test-seeds', async () => {
  const { SEEDS: seeds } = await import('@tijori/test-kit');
  const { isTestMode: on } = await import('./test-mode');
  return { findTestSeed: (n: string) => (on() ? seeds[n] : undefined) };
});
vi.mock('./app-state', () => ({ useAppState: () => ({ reset, injectSms }) }));

import TestReset from '../app/__test/reset';
import TestInjectSms from '../app/__test/inject-sms';
import { isTestMode } from './test-mode';

describe('test hooks are off in a release build', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    params = { seed: 'baseline', sender: 'ENBD', body: 'x', at: '2026-11-27T14:05' };
  });
  afterEach(() => vi.unstubAllEnvs());

  it('isTestMode is false unless EXPO_PUBLIC_TIJORI_TEST=1', () => {
    expect(isTestMode()).toBe(false);
    vi.stubEnv('EXPO_PUBLIC_TIJORI_TEST', '1');
    expect(isTestMode()).toBe(true);
  });

  it('/__test/reset redirects home and never resets the data', () => {
    render(<TestReset />);
    expect(redirect).toHaveBeenCalledWith('/');
    expect(reset).not.toHaveBeenCalled();
  });

  it('/__test/inject-sms redirects home and never injects a message', () => {
    render(<TestInjectSms />);
    expect(redirect).toHaveBeenCalledWith('/');
    expect(injectSms).not.toHaveBeenCalled();
  });

  it('in a test build, /__test/reset loads the named seed', () => {
    vi.stubEnv('EXPO_PUBLIC_TIJORI_TEST', '1');
    render(<TestReset />);
    expect(reset).toHaveBeenCalledWith(SEEDS.baseline);
  });

  it('in a test build, /__test/inject-sms sends the message', () => {
    vi.stubEnv('EXPO_PUBLIC_TIJORI_TEST', '1');
    render(<TestInjectSms />);
    expect(injectSms).toHaveBeenCalledWith('ENBD', 'x', '2026-11-27T14:05');
  });
});
