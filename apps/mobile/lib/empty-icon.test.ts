import { describe, expect, it } from 'vitest';
import { emptyIcon } from './empty-icon';
import { ICONS } from './theme';

describe('emptyIcon', () => {
  it('picks a picture from the title', () => {
    const want: Record<string, string> = {
      'No credit cards': 'card',
      'No card loans': 'bills',
      'No cash moves yet': 'cash',
      'No bills yet': 'bills',
      'No repeating charges yet': 'bills',
      'No goals yet': 'target',
      'No SIPs yet': 'piggy',
      'No India stocks yet': 'insights',
      'No deposits yet': 'bank',
      'No property yet': 'home2',
      'No policies yet': 'shield',
      'No documents yet': 'doc',
      'No money lent yet': 'givetake',
      'All square': 'givetake',
      'No alerts yet': 'bell',
      'No AED budgets yet': 'budget',
      'Nothing due': 'calendar',
      'No spending yet': 'activity',
      'Search your activity': 'search',
      'No activity yet': 'activity',
      'No results': 'search',
      'Something else': 'search',
    };
    for (const [title, icon] of Object.entries(want)) expect(emptyIcon(title), title).toBe(icon);
  });
  it('only names icons that exist', () => {
    for (const t of ['No credit cards', 'No goals yet', 'No policies yet', 'x']) expect(ICONS[emptyIcon(t)]).toBeTruthy();
  });
});
