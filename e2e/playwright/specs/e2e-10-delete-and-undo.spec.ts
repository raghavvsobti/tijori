import { expect, test } from '@playwright/test';
import { byId, resetTo } from './helpers';

test('E2E-10 · delete and undo', async ({ page }) => {
  await resetTo(page, 'carrefour-saved');
  await byId(page, 'tab.activity').click();

  // Swipe-to-delete is native-only; the web build reveals the same `.delete` testID on tap.
  await byId(page, 'activity.row.Carrefour').click();
  await byId(page, 'activity.row.Carrefour.delete').click();
  await expect(page.getByText('Carrefour deleted')).toBeVisible();
  await byId(page, 'toast.undo').click();
  await expect(byId(page, 'activity.row.Carrefour')).toBeVisible();
});
