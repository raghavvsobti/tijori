import { describe, expect, it } from 'vitest';
import { linkPath, markOpened, withStatus } from './notification-status';

const n = (id: string, at: string) => ({ id, title: 't', text: 'x', link: 'tijori://prompt', at });

describe('notification log', () => {
  it('marks opened, seen and new alerts', () => {
    const out = withStatus([n('a', '2026-12-10T09:00'), n('b', '2026-12-09T09:00'), n('c', '2026-12-10T11:00')], { a: { at: '2026-12-10T09:05', from: 'alert' } }, '2026-12-10T10:00');
    expect(out.map((x) => x.status)).toEqual(['opened', 'seen', 'new']);
    expect(out[0]).toMatchObject({ openedFrom: 'alert', openedAt: '2026-12-10T09:05' });
  });

  it('treats everything as new before the list was ever opened', () => {
    expect(withStatus([n('a', '2026-12-10T09:00')], {}, '')[0]!.status).toBe('new');
  });

  it('keeps the first open', () => {
    const once = markOpened({}, 'a', 'alert', '2026-12-10T09:05');
    expect(markOpened(once, 'a', 'list', '2026-12-10T12:00').a).toEqual({ at: '2026-12-10T09:05', from: 'alert' });
  });

  it('turns alert links into app paths', () => {
    expect(linkPath('tijori://recap?period=day')).toBe('/recap?period=day');
    expect(linkPath('tijori://prompt')).toBe('/prompt');
    expect(linkPath('tijori://')).toBe('/');
  });
});
