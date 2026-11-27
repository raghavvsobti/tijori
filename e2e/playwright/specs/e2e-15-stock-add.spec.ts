import { expect, test } from '@playwright/test';
import { byId, resetTo } from './helpers';

test('E2E-15 · adding shares and invested amount derives the buy price', async ({ page }) => {
  await resetTo(page, 'baseline');
  await page.goto('/wealth/stocks');
  await byId(page, 'stocks.add').click();
  await byId(page, 'stock.symbol').fill('INFY');
  await page.getByRole('option', { name: /INFY · Infosys/ }).click();
  await byId(page, 'stock.shares').fill('25');
  await byId(page, 'stock.invested').fill('37500');
  await expect(byId(page, 'stock.buy-price')).toHaveValue('1500.00');
  await byId(page, 'stock.save').click();
  await expect(byId(page, 'stocks.row.INFY')).toContainText('25 shares');
});

test('E2E-15b · typing the buy price fills the invested amount instead', async ({ page }) => {
  await resetTo(page, 'baseline');
  await page.goto('/wealth/stocks');
  await byId(page, 'stocks.add').click();
  await byId(page, 'stock.shares').fill('10');
  await byId(page, 'stock.buy-price').fill('232.10');
  await expect(byId(page, 'stock.invested')).toHaveValue('2321.00');
});
