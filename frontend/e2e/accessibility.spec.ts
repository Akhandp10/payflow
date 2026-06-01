import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { createOrder, expect, payOrder, signUp, test } from './helpers';

/** WCAG 2.2 A and AA rules that can be checked automatically. */
async function check(page: Page, name: string) {
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveClass(theme === 'dark' ? /dark/ : /^(?!.*dark)/);
    await page.waitForTimeout(100); // colours have finished changing
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
      .analyze();
    const problems = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')} ${n.failureSummary}`));
    expect(problems, `${name}, ${theme}`).toEqual([]);
  }
}

test('public pages have no accessibility problems', async ({ page }) => {
  for (const path of ['/', '/login?error=google_cancelled', '/register', '/pay/unknown', '/nothing-here']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await check(page, path);
  }
});

for (const width of [360, 1440]) {
  test(`dashboard and checkout have no accessibility problems at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 900 });
    await signUp(page);
    await check(page, 'empty overview');
    await payOrder(page, await createOrder(page, '100', 'A11Y'));
    await check(page, 'paid checkout');
    await page.goto(await createOrder(page, '100'));
    await expect(page.getByRole('button', { name: /^Pay ₹/ })).toBeVisible();
    await check(page, 'checkout');

    for (const path of ['/overview', '/payments', '/orders', '/refunds', '/ledger', '/developers', '/settings']) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByRole('status', { name: 'Loading' })).toHaveCount(0);
      await check(page, path);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    await page.goto('/orders');
    await page.getByRole('table', { name: 'Orders' }).getByRole('row', { name: /A11Y/ }).getByRole('link').click();
    await expect(page.getByText('Full order ID')).toBeVisible();
    await check(page, 'order details');
    await page.goto('/payments');
    await page.getByRole('table', { name: 'Payments' }).getByRole('link').first().click();
    await page.getByRole('button', { name: 'Refund' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await check(page, 'refund dialog');
  });
}

test('an order can be created and the menu used with the keyboard only', async ({ page }) => {
  await signUp(page);
  await page.goto('/orders');
  await expect(page.getByText('No orders yet')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Create order' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Amount in rupees')).toBeFocused();
  await page.keyboard.type('55');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Order created' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('table', { name: 'Orders' }).getByText('₹55.00')).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole('button', { name: 'Open menu' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('link', { name: 'Refunds' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Refunds' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
});
