import { expect, test } from '@playwright/test';
import { byId } from './helpers';

test('E2E-01 · first run setup', async ({ page }) => {
  await page.goto('/sign-in');
  await byId(page, 'signin.email').fill('me@example.com');
  await byId(page, 'signin.continue').click();

  await byId(page, 'setup.currency.AED').click();
  await byId(page, 'setup.currency.USD').click();
  await byId(page, 'setup.currency.INR').click();
  await byId(page, 'setup.next').click();

  await byId(page, 'setup.bank.Emirates NBD').click();
  await byId(page, 'setup.bank.Chase').click();
  await byId(page, 'setup.bank.HDFC').click();
  await byId(page, 'setup.next').click();
  await byId(page, 'setup.next').click();
  await byId(page, 'setup.next').click();

  await byId(page, 'setup.opening.cash.amount').fill('3215');
  await byId(page, 'setup.next').click();
  await byId(page, 'setup.skip-history').click();
  await expect(byId(page, 'tour.slide.welcome')).toBeVisible();
  await byId(page, 'tour.skip').click();

  await expect(byId(page, 'home.networth.AED')).toBeVisible();
  await expect(byId(page, 'home.networth.USD')).toBeVisible();
  await expect(byId(page, 'home.networth.INR')).toBeVisible();

  await byId(page, 'tab.activity').click();
  await expect(byId(page, 'activity.empty')).toBeVisible();
});
