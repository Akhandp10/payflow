import { continueWithGoogle, expect, newEmail, PASSWORD, signUp, test } from './helpers';

const googleUser = () => ({ email: newEmail(), sub: crypto.randomUUID() });

async function logOut(page: import('@playwright/test').Page) {
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
}

test('a new Google user chooses a business name and can come back', async ({ page, context }) => {
  const user = googleUser();
  await page.goto('/payments');
  await continueWithGoogle(page, user);
  await expect(page.getByText(user.email)).toBeVisible();
  await page.goto('/overview');
  await expect(page.getByRole('heading', { name: 'Welcome to PayFlow' })).toBeVisible();

  await page.getByLabel('Business name').fill('Google Chai Shop');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account, Google Chai Shop' })).toBeVisible();

  const cookie = (await context.cookies()).find((c) => c.name === 'payflow_session');
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
  expect(await page.evaluate(() => document.cookie)).not.toContain('payflow_session');

  await logOut(page);
  await continueWithGoogle(page, user);
  await expect(page.getByRole('button', { name: 'Account, Google Chai Shop' })).toBeVisible();
});

test('an existing email is not linked silently, but can be linked in Settings', async ({ page }) => {
  const email = await signUp(page, 'Password Shop');
  const google = { email, sub: crypto.randomUUID() };
  await logOut(page);

  await continueWithGoogle(page, google);
  await expect(page.getByRole('alert')).toContainText('This email already has a PayFlow account');

  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Link Google' }).click();
  await page.getByLabel('Account ID').fill(google.sub);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText('Google is linked')).toBeVisible();

  await logOut(page);
  await continueWithGoogle(page, google);
  await expect(page.getByRole('button', { name: 'Account, Password Shop' })).toBeVisible();
});

test('cancelled and unverified Google logins are explained', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('alert')).toContainText('You cancelled the Google login');

  await continueWithGoogle(page, { ...googleUser(), verified: false });
  await expect(page.getByRole('alert')).toContainText('not verified this email');
});

test('an ended session leads to the login and back to the same page', async ({ page, context }) => {
  const email = await signUp(page);
  await page.goto('/refunds');
  await expect(page.getByText('No refunds yet')).toBeVisible();
  await context.clearCookies({ name: 'payflow_session' });
  await page.getByRole('link', { name: 'Ledger' }).click();
  await expect(page.getByRole('alert')).toContainText('your session ended');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Ledger' })).toBeVisible();
});
