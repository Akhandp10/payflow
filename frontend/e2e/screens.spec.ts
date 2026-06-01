import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, pay, signUp, test } from './helpers';

/**
 * Takes pictures of every page for a visual check: SCREENS=folder npx playwright test screens
 * Needs the demo data: e2e/stack.sh demo
 */
const folder = process.env.SCREENS;
test.skip(!folder, 'Only runs when SCREENS is set');

async function logIn(page: Page) {
  await page.goto('/login');
  await page.getByLabel('Email').fill('demo@payflow.example');
  await page.getByLabel('Password', { exact: true }).fill('demo-password');
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
}

for (const width of [360, 1440]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`${width}px ${theme}`, async ({ page }) => {
      test.setTimeout(120_000);
      mkdirSync(folder!, { recursive: true });
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      const shoot = async (name: string, fullPage = true) => {
        await expect(page.getByRole('status', { name: 'Loading' })).toHaveCount(0);
        await page.waitForTimeout(400);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        expect.soft(overflow, `${name} scrolls sideways`).toBeLessThanOrEqual(0);
        await page.screenshot({ path: `${folder}/${name}-${width}-${theme}.png`, fullPage });
      };
      const open = async (name: string, path: string) => {
        await page.goto(path);
        await expect(page.getByRole('heading').first()).toBeVisible();
        await shoot(name);
      };

      await open('landing', '/');
      await open('login', '/login');
      await open('login-error', '/login?error=google_email_exists');
      await open('register', '/register');
      await open('not-found', '/nothing-here');
      await page.goto('/login');
      await page.getByRole('link', { name: 'Continue with Google' }).click();
      await page.getByLabel('Email', { exact: true }).fill(`${crypto.randomUUID()}@gmail.com`);
      await page.getByLabel('Account ID').fill(crypto.randomUUID());
      await page.getByRole('button', { name: 'Continue' }).click();
      await expect(page.getByRole('heading', { name: 'Welcome to PayFlow' })).toBeVisible();
      await shoot('welcome');
      await page.getByRole('button', { name: 'Cancel' }).click();

      await signUp(page);
      await shoot('overview-empty');
      await open('payments-empty', '/payments');
      await page.context().clearCookies();

      await logIn(page);
      await expect(page.locator('.recharts-bar-rectangle').first()).toBeVisible();
      await page.mouse.move(0, 0);
      await shoot('overview');
      if (width === 1440) await page.screenshot({ path: `${folder}/hero-${theme}.png` });
      await page.locator('.recharts-surface').hover();
      await expect(page.getByText(/\d+ succeeded, \d+ failed/)).toBeVisible();
      await shoot('overview-tooltip', false);
      await open('payments', '/payments');
      await open('payments-filtered', '/payments?status=FAILED&range=custom&from=2026-01-01&to=2030-12-31&q=INV');
      await open('orders', '/orders');
      await open('refunds', '/refunds');
      await open('ledger', '/ledger');
      await open('developers', '/developers');
      await open('settings', '/settings');
      if (width === 360) {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await shoot('menu', false);
        await page.keyboard.press('Escape');
      }

      await page.goto('/orders?status=REFUNDED');
      await page.getByRole('table', { name: 'Orders' }).getByRole('link').first().click();
      await expect(page.getByText('Full order ID')).toBeVisible();
      await shoot('order');
      await page.goto('/refunds');
      await page.getByRole('table', { name: 'Refunds' }).getByRole('link').first().click();
      await expect(page.getByText('Timeline')).toBeVisible();
      await shoot('payment');
      await page.goto('/payments?status=SUCCEEDED');
      await page.getByRole('table', { name: 'Payments' }).getByRole('link').first().click();
      await page.getByRole('button', { name: 'Refund' }).click();
      await shoot('refund-amount', false);
      await page.getByRole('button', { name: 'Continue' }).click();
      await shoot('refund-confirm', false);

      await page.goto('/developers');
      await page.getByRole('button', { name: 'Revoke Website' }).click();
      await shoot('revoke', false);
      await page.getByRole('button', { name: 'Keep key' }).click();
      await page.getByRole('button', { name: 'Create key' }).click();
      await page.getByLabel('Name').fill(`Test ${width} ${theme}`);
      await page.getByRole('dialog').getByRole('button', { name: 'Create key' }).click();
      await expect(page.getByRole('heading', { name: 'Copy your key now' })).toBeVisible();
      await shoot('new-key', false);

      await page.goto('/orders?create=1');
      await shoot('create-order', false);
      await page.getByLabel('Amount in rupees').fill('1,250');
      await page.getByRole('dialog').getByRole('button', { name: 'Create order' }).click();
      await expect(page.getByRole('heading', { name: 'Order created' })).toBeVisible();
      await shoot('order-created', false);
      const link = await page.getByRole('dialog').getByRole('link', { name: /Open checkout/ }).getAttribute('href');
      await open('checkout', link!);
      await pay(page, 'Decline');
      await expect(page.getByRole('alert')).toBeVisible();
      await shoot('checkout-declined');
      await pay(page, 'Timeout');
      await expect(page.getByRole('heading', { name: 'Waiting for the bank' })).toBeVisible();
      await shoot('checkout-waiting');
      await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible({ timeout: 20_000 });
      await shoot('checkout-paid');
      await open('checkout-unknown', '/pay/unknown');
    });
  }
}
