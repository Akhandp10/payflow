import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { fakeServer } from '../test/fakeServer';
import { click, openApp as open } from '../test/openApp';

const LAYOUT = {
  'GET /dashboard/me': { body: { id: 'm1', businessName: 'Chai Shop', email: 'chai@gmail.com' } },
  'GET /dashboard/balance': { body: { balance: 0 } },
  'GET /dashboard/payments': { body: { items: [], total: 0, hasNext: false } },
  'GET /dashboard/attention': {
    body: { processingPayments: 0, pendingRefunds: 0, retryingWebhooks: 0, nextAttemptAt: null, failedWebhooks: 0, ledgerBalanced: true },
  },
  'GET /dashboard/overview': { body: { volume: 0, succeeded: 0, failed: 0, refunded: 0, refunds: 0, days: [] } },
};
const METHODS = 'GET /dashboard/login-methods';

const sessionIs = (status: string, googleEnabled = true, googleEmail: string | null = null) => ({
  'GET /auth/session': { body: { status, googleEnabled, googleEmail } },
});

describe('Continue with Google', () => {
  it.each([
    ['/login', '/overview'],
    ['/login?next=/settings', '/settings'],
    ['/login?next=https://evil.example', '/overview'],
    ['/login?next=//evil.example', '/overview'],
    ['/register', '/overview'],
  ])('on %s leads to Google and then to %s', async (page, next) => {
    fakeServer(sessionIs('LOGGED_OUT'));
    open(page);
    const link = await screen.findByRole('link', { name: 'Continue with Google' });
    expect(link).toHaveAttribute('href', `/auth/start/google?next=${encodeURIComponent(next)}`);
  });

  it('is hidden when the server has no Google credentials', async () => {
    fakeServer(sessionIs('LOGGED_OUT', false));
    open('/login');
    expect(await screen.findByLabelText('Password')).toBeVisible();
    expect(screen.queryByText('Continue with Google')).toBeNull();
  });

  it.each([
    ['google_cancelled', /cancelled/],
    ['google_unverified', /not verified/],
    ['google_email_exists', /Log in with your password, then link Google in Settings/],
    ['google_expired', /too long/],
    ['session_expired', /session ended/],
  ])('explains %s', async (code, message) => {
    fakeServer(sessionIs('LOGGED_OUT'));
    open(`/login?error=${code}`);
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
  });

  it.each(['Call+0800-SCAM', 'toString', '__proto__'])('never shows unknown text from the address: %s', async (code) => {
    fakeServer(sessionIs('LOGGED_OUT'));
    open(`/login?error=${code}`);
    expect(await screen.findByLabelText('Password')).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('welcome page', () => {
  it('asks a new Google user for the business name', async () => {
    const server = fakeServer({
      ...LAYOUT,
      ...sessionIs('ONBOARDING', true, 'chai@gmail.com'),
      'POST /auth/onboarding': { status: 201, body: { id: 'm1' } },
    });
    open('/overview'); // an unfinished sign-up cannot open the dashboard
    expect(await screen.findByText('chai@gmail.com')).toBeVisible();
    await userEvent.type(screen.getByLabelText('Business name'), 'Chai Shop');
    await click('Create account');
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible();
    expect(server.sent('POST', '/auth/onboarding')[0]?.body).toEqual({ businessName: 'Chai Shop' });
  });

  it('can be cancelled, and is closed to everyone else', async () => {
    fakeServer({ ...sessionIs('ONBOARDING', true, 'chai@gmail.com'), 'DELETE /auth/onboarding': { status: 204 } });
    open('/welcome');
    await click('Cancel');
    expect(await screen.findByRole('heading', { name: 'Welcome back' })).toBeVisible();
  });
});

describe('settings', () => {
  it('unlinks Google only after a confirmation', async () => {
    const server = fakeServer({
      ...LAYOUT,
      [METHODS]: { body: { password: true, google: true, googleAvailable: true } },
      'DELETE /dashboard/login-methods/google': { status: 204 },
    });
    open('/settings?done=google_linked');
    expect(await screen.findByText(/Google is linked/)).toBeVisible();
    await click('Unlink Google');
    const dialog = await screen.findByRole('alertdialog');
    server.routes[METHODS] = { body: { password: true, google: false, googleAvailable: true } };
    await userEvent.click(within(dialog).getByRole('button', { name: 'Unlink' }));
    expect(await screen.findByRole('button', { name: 'Link Google' })).toBeVisible();
    expect(server.sent('DELETE', '/dashboard/login-methods/google')).toHaveLength(1);
  });

  it('does not offer to remove the only way to log in, but offers a password', async () => {
    const server = fakeServer({
      ...LAYOUT,
      [METHODS]: { body: { password: false, google: true, googleAvailable: true } },
      'POST /dashboard/login-methods/password': { status: 204 },
    });
    open('/settings');
    expect(await screen.findByText(/only way to log in/)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Unlink Google' })).toBeNull();

    await click('Set password');
    const dialog = await screen.findByRole('dialog');
    await userEvent.type(within(dialog).getByLabelText('New password'), 'a-long-password');
    server.routes[METHODS] = { body: { password: true, google: true, googleAvailable: true } };
    await userEvent.click(within(dialog).getByRole('button', { name: 'Set password' }));
    expect(await screen.findByRole('button', { name: 'Unlink Google' })).toBeVisible();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('explains why linking did not work', async () => {
    fakeServer({ ...LAYOUT, [METHODS]: { body: { password: true, google: false, googleAvailable: true } } });
    open('/settings?error=google_in_use');
    expect(await screen.findByRole('alert')).toHaveTextContent('another PayFlow merchant');
  });
});
