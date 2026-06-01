import { readFile } from 'node:fs/promises';
import { createOrder, expect, pay, payOrder, signUp, test } from './helpers';

test('a customer is declined, tries again and pays', async ({ page }) => {
  await signUp(page, 'Chai Shop');
  const link = await createOrder(page, '1,250.50', 'INV-1');

  await page.goto(link);
  await expect(page.getByRole('heading', { name: '₹1,250.50' })).toBeVisible();
  await expect(page.getByText('Test mode', { exact: true })).toBeVisible();
  await pay(page, 'Decline');
  await expect(page.getByRole('alert')).toContainText('No money was taken');
  await pay(page, 'Success');
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();

  await page.goto('/ledger');
  await expect(page.getByRole('table', { name: 'Ledger' }).getByText('₹1,225.49').first()).toBeVisible();
});

test('a timed-out payment survives a reload and finishes by itself', async ({ page }) => {
  await signUp(page);
  await page.goto(await createOrder(page, '100'));
  await pay(page, 'Timeout');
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
  await expect(page.getByText('₹70.00 returned to the customer')).toBeVisible();

  await page.goto('/overview');
  await page.locator('.recharts-surface').hover({ position: { x: 100, y: 100 } });
  await expect(page.getByText(/\d+ succeeded, \d+ failed/)).toBeVisible();
  await expect(page.getByText(/Below zero because the 2% fee/)).toBeVisible();
});

test('order details explain a partial refund, and the Refunded filter finds the order', async ({ page }) => {
  await signUp(page);
  await payOrder(page, await createOrder(page, '100', 'PARTIAL'));
  await payOrder(page, await createOrder(page, '50', 'KEPT'));
  await page.goto('/orders');
  const orders = page.getByRole('table', { name: 'Orders' });
  await orders.getByRole('row', { name: /PARTIAL/ }).getByRole('link').click();
  await page.getByRole('button', { name: 'Refund' }).click();
  await page.getByLabel('Amount in rupees').fill('30');
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Refund ₹30.00' }).click();
  await page.getByRole('button', { name: 'Done' }).click();

  await expect(page.getByText('Partially refunded')).toBeVisible();
  await expect(page.getByText('₹30.00 returned to the customer')).toBeVisible();
  await expect(page.getByText('₹68.00')).toBeVisible(); // 100 - 2 fee - 30
  const total = page.getByRole('table', { name: 'Ledger entries' }).getByRole('row', { name: /Total/ });
  await expect(total).toContainText('Balanced');
  await expect(total.getByText('₹130.00')).toHaveCount(2);

  await page.getByRole('link', { name: 'Orders' }).last().click();
  await page.getByRole('button', { name: 'Refunded', exact: true }).click();
  await expect(orders.getByText('KEPT')).toBeHidden();
  await expect(orders.getByRole('row', { name: /PARTIAL/ })).toContainText('Partially refunded');
  await page.getByRole('button', { name: 'Paid', exact: true }).click();
  await expect(orders.getByText('PARTIAL', { exact: true })).toBeHidden();
  await expect(orders.getByText('KEPT')).toBeVisible();
});

test('a webhook that Hookline refuses appears under Needs attention', async ({ page }) => {
  await signUp(page);
  await expect(page.getByText(/Nothing right now/)).toBeVisible();
  await payOrder(page, await createOrder(page, '503', 'REFUSED')); // the fake Hookline refuses this amount
  await expect(async () => {
    await page.goto('/overview');
    await expect(page.getByText('1 webhook is retrying')).toBeVisible({ timeout: 1000 });
  }).toPass({ timeout: 15_000 });
  await expect(page.getByText(/Hookline did not accept it\. (Next|The next) attempt/)).toBeVisible();
  await expect(page.getByText('Ledger is balanced')).toBeVisible();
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

  await page.getByRole('button', { name: 'Declined' }).click();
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
