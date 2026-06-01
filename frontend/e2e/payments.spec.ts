import { readFile } from 'node:fs/promises';
import { createOrder, expect, payOrder, signUp, test } from './helpers';

test('a customer is declined, tries again and pays', async ({ page }) => {
  await signUp(page, 'Chai Shop');
  const link = await createOrder(page, '1,250.50', 'INV-1');

  await page.goto(link);
  await expect(page.getByRole('heading', { name: '₹1,250.50' })).toBeVisible();
  await expect(page.getByText('Test mode, no real money')).toBeVisible();
  await page.getByRole('button', { name: /Get declined/ }).click();
  await expect(page.getByRole('alert')).toContainText('No money was taken');
  await page.getByRole('button', { name: /Pay successfully/ }).click();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();

  await page.goto('/ledger');
  await expect(page.getByRole('table', { name: 'Ledger' }).getByText('₹1,225.49').first()).toBeVisible();
});

test('a timed-out payment survives a reload and finishes by itself', async ({ page }) => {
  await signUp(page);
  await page.goto(await createOrder(page, '100'));
  await page.getByRole('button', { name: /Let the bank time out/ }).click();
  await expect(page.getByRole('heading', { name: 'Waiting for the bank' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Waiting for the bank' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible({ timeout: 20_000 });
});

test('a merchant refunds a payment in two parts', async ({ page }) => {
  await signUp(page);
  await payOrder(page, await createOrder(page, '100', 'REFUND-ME'));
  await page.goto('/payments');
  await page.getByRole('table', { name: 'Payments' }).getByRole('link').first().click();
  await expect(page.getByRole('heading', { name: '₹100.00' })).toBeVisible();

  await page.getByRole('button', { name: 'Refund' }).click();
  await page.getByLabel('Amount in rupees').fill('100.01');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('You can refund at most ₹100.00')).toBeVisible();
  await page.getByLabel('Amount in rupees').fill('30');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Refund ₹30.00' }).click();
  await expect(page.getByRole('heading', { name: '₹30.00 refunded' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Refund' }).click();
  await expect(page.getByLabel('Amount in rupees')).toHaveValue('70.00');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Refund ₹70.00' }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Fully refunded' })).toBeDisabled();
  await expect(page.getByText('Refund succeeded, ₹70.00')).toBeVisible();

  await page.goto('/overview');
  await page.locator('.recharts-surface').hover({ position: { x: 100, y: 100 } });
  await expect(page.getByText(/\d+ succeeded, \d+ failed/)).toBeVisible();
  await expect(page.getByText(/Below zero because the 2% fee/)).toBeVisible();
});

test('payments can be filtered and exported', async ({ page }) => {
  await signUp(page);
  await payOrder(page, await createOrder(page, '10', 'FIRST'));
  await payOrder(page, await createOrder(page, '20', 'SECOND'));
  await page.goto('/payments');
  const table = page.getByRole('table', { name: 'Payments' });
  await expect(table.getByText('SECOND')).toBeVisible();
  await page.getByRole('searchbox').fill('first');
  await expect(table.getByText('SECOND')).toBeHidden();
  await expect(page).toHaveURL(/q=first/);

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV' }).click();
  const csv = await readFile(await (await downloading).path(), 'utf8');
  expect(csv).toContain('"FIRST",SUCCEEDED,10.00,0.20,0.00');
  expect(csv).not.toContain('SECOND');

  await page.getByLabel('Status').selectOption('Failed');
  await expect(page.getByText('Nothing found')).toBeVisible();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(table.getByText('SECOND')).toBeVisible();
});

test('an API key works until it is revoked', async ({ page, request }) => {
  await signUp(page);
  await page.goto('/developers');
  await page.getByRole('button', { name: 'Create key' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Website');
  await dialog.getByRole('button', { name: 'Create key' }).click();
  const key = (await dialog.getByText(/^pf_test_/).textContent())!;
  const status = async () =>
    (await request.get('http://localhost:18080/api/v1/orders', { headers: { 'X-Api-Key': key } })).status();
  expect(await status()).toBe(200);

  await dialog.getByRole('button', { name: 'I have saved it' }).click();
  expect(await page.content()).not.toContain(key);
  await page.getByRole('button', { name: 'Revoke Website' }).click();
  await page.getByRole('alertdialog', { name: 'Revoke “Website”?' }).getByRole('button', { name: 'Revoke key' }).click();
  await expect(page.getByText('Revoked')).toBeVisible();
  expect(await status()).toBe(401);
});
