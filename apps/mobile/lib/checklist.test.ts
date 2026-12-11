import { describe, expect, it } from 'vitest';
import { checklist, daysSince, showChecklist } from './checklist';

const now = new Date('2026-12-12T10:00:00Z');
const base = { entryCount: 0, budgetCount: 0, tourSeen: false, lastBackupAt: '', now };

describe('checklist', () => {
  it('starts with three things to do and no backup nag', () => {
    const list = checklist(base);
    expect(list.filter((i) => !i.done).map((i) => i.id)).toEqual(['entry', 'budget', 'tour']);
    expect(showChecklist(list, '', now)).toBe(true);
  });
  it('asks for a backup once there is data, and again when it is stale', () => {
    expect(checklist({ ...base, entryCount: 9 }).find((i) => i.id === 'backup')).toMatchObject({ done: false, line: 'No backup yet. Your data lives only on this phone.' });
    expect(checklist({ ...base, entryCount: 9, lastBackupAt: '2026-12-10T10:00:00Z' }).find((i) => i.id === 'backup')).toMatchObject({ done: true, line: 'Last backup 2 days ago.' });
    expect(checklist({ ...base, entryCount: 9, lastBackupAt: '2026-10-01T10:00:00Z' }).find((i) => i.id === 'backup')!.done).toBe(false);
    expect(checklist({ ...base, entryCount: 9, lastBackupAt: '2026-12-12T09:00:00Z' }).find((i) => i.id === 'backup')!.line).toBe('Last backup today.');
  });
  it('goes away when all is done, or for 30 days when hidden', () => {
    const done = checklist({ entryCount: 9, budgetCount: 1, tourSeen: true, lastBackupAt: '2026-12-11T10:00:00Z', now });
    expect(showChecklist(done, '', now)).toBe(false);
    const open = checklist(base);
    expect(showChecklist(open, '2026-12-01T10:00:00Z', now)).toBe(false);
    expect(showChecklist(open, '2026-11-01T10:00:00Z', now)).toBe(true);
  });
  it('counts days and shrugs at junk', () => {
    expect(daysSince('2026-12-11T10:00:00Z', now)).toBe(1);
    expect(daysSince('nope', now)).toBeNull();
    expect(daysSince('2027-01-01T00:00:00Z', now)).toBe(0);
  });
});
