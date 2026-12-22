import { useCallback, useMemo } from 'react';
import { useAppState } from '../app-state';
import { usePersisted } from '../persisted';
import { DEFAULT_CONFIG, KHAZANCHI_KEY, LOGOS, type Config } from './config';

/** Khazanchi's settings on this phone, and a way to change some of them. */
export function useConfig(): [Config, (patch: Partial<Config>) => void] {
  const { settings } = useAppState();
  const [saved, save] = usePersisted<Partial<Config>>(settings, KHAZANCHI_KEY, {});
  const config = useMemo(() => {
    const c: Config = { ...DEFAULT_CONFIG, ...saved, models: { ...saved.models }, voices: { ...saved.voices } };
    if (!LOGOS.some((l) => l.id === c.logo)) c.logo = DEFAULT_CONFIG.logo;
    return c;
  }, [saved]);
  const change = useCallback((patch: Partial<Config>) => save({ ...config, ...patch }), [config, save]);
  return [config, change];
}
