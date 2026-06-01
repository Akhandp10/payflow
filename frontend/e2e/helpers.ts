import { expect, test as base, type Page } from '@playwright/test';

/** Fails a test if the page logs an error, for example something blocked by the security policy. */
export const test = base.extend<{ noErrors: void }>({
  noErrors: [
    async ({ context }, use) => {
      const errors: string[] = [];
      context.on('weberror', (e) => errors.push(e.error().message));
      context.on('console', (m) => {
        // A 4xx answer that the page explains to the user is not an error of the page
        const ours = m.location().url.startsWith('http://localhost:18081') || !m.location().url;
        if (m.type() === 'error' && ours && !m.text().startsWith('Failed to load resource')) errors.push(m.text());
      });
      await use();
      expect(errors).toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export const PASSWORD = 'a-long-password';
const unique = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
export const newEmail = () => `e2e-${unique()}@example.com`;

export async function signUp(page: Page, businessName = 'Chai Shop') {
  const email = newEmail();
  await page.goto('/register');
  await page.getByLabel('Business name').fill(businessName);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  return email;
}

/** Creates an order in the dashboard and returns its checkout link. */
export async function createOrder(page: Page, amount: string, receipt = '') {
  await page.goto('/orders');
  await page.getByRole('button', { name: 'Create order' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Amount in rupees').fill(amount);
  await dialog.getByLabel('Receipt (optional)').fill(receipt);
  await dialog.getByRole('button', { name: 'Create order' }).click();
  const link = await dialog.getByRole('link', { name: /Open checkout/ }).getAttribute('href');
  await dialog.getByRole('button', { name: 'Done' }).click();
  return link!;
}

export async function pay(page: Page, outcome: 'Success' | 'Decline' | 'Timeout') {
  await page.getByRole('radio', { name: outcome }).check({ force: true }); // the visible circle covers the real input
  await page.getByRole('button', { name: /^Pay ₹/ }).click();
}

export async function payOrder(page: Page, link: string) {
  await page.goto(link);
  await pay(page, 'Success');
  await expect(page.getByRole('heading', { name: 'Payment successful' })).toBeVisible();
}

/** Signs in on the fake Google page. */
export async function continueWithGoogle(page: Page, user: { email: string; sub: string; verified?: boolean }) {
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.getByLabel('Email', { exact: true }).fill(user.email);
  await page.getByLabel('Account ID').fill(user.sub);
  if (user.verified === false) await page.getByLabel('Email is verified').uncheck();
  await page.getByRole('button', { name: 'Continue' }).click();
}
