import { describe, expect, it } from 'vitest';
import { memoryStorage } from '@tijori/capture';
import { readJson, writeJson } from './persisted';

describe('persisted JSON lists', () => {
  it('round-trips a value and falls back on a missing or corrupt one', () => {
    const { settings } = memoryStorage();
    expect(readJson(settings, 'budgets', [])).toEqual([]);
    writeJson(settings, 'budgets', [{ categoryId: 'dining', currency: 'AED', limitMinor: 60000 }]);
    expect(readJson(settings, 'budgets', [])).toHaveLength(1);
    settings.set('budgets', '{oops');
    expect(readJson(settings, 'budgets', ['x'])).toEqual(['x']);
  });
});
