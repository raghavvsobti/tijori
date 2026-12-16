import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { APP_ICONS, appIcon } from './app-icon';

describe('app icon themes', () => {
  it('falls back to solid gold for a missing or retired choice', () => {
    expect(appIcon(null)).toBe('gold');
    expect(appIcon('neon')).toBe('gold');
    expect(appIcon('royal')).toBe('royal');
  });

  it('match the launcher aliases the Android plugin makes', () => {
    const plugin = readFileSync(new URL('../plugins/app-icons.js', import.meta.url).pathname, 'utf8');
    for (const i of APP_ICONS) expect(plugin).toContain(`'${i.id}'`);
  });
});
