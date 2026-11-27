import { expect, test } from '@playwright/test';
import { byId, injectSms, resetTo } from './helpers';

test('E2E-02 · SMS becomes a saved expense', async ({ page }) => {
  await resetTo(page, 'baseline');
  await injectSms(page, 'ENBD', 'Purchase of AED 95.00 at POS ENOC 1042 with card ending 4821. Avl bal AED 9,265.00.', '2026-11-27T14:05');

  await byId(page, 'home.pending').click();
  await expect(byId(page, 'prompt.amount')).toHaveText('AED 95.00');
  await expect(byId(page, 'prompt.category.Fuel.suggested')).toBeVisible();
  await byId(page, 'prompt.save').click();
  await expect(page.getByText('All caught up')).toBeVisible();
  await byId(page, 'prompt.done').click();

  await byId(page, 'tab.activity').click();
  await expect(byId(page, 'activity.row.ENOC 1042').first()).toContainText('−AED 95.00');

  await byId(page, 'tab.wealth').click();
  await expect(byId(page, 'wealth.account.enbd.balance')).toContainText('9,265.00');
});
