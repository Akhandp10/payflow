import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import { App } from '../App';
import type { ApiKey, Order, Payment, Refund } from '../api/types';
import { fakeServer } from '../test/fakeServer';

const TIME = '2026-06-01T10:00:00Z';
const LAYOUT = {
  'GET /dashboard/me': { body: { id: 'm1', businessName: 'Chai Shop', email: 'chai@example.com' } },
  'GET /dashboard/balance': { body: { balance: 9_800, currency: 'INR' } },
};
const NOTHING = { body: { items: [], hasNext: false } };

const order: Order = {
  id: '11111111-aaaa', amount: 10_050, receipt: 'R-1', status: 'CREATED', checkoutToken: 'tok', createdAt: TIME, expiresAt: TIME,
};
const payment: Payment = {
  id: '22222222-bbbb', orderId: order.id, amount: 10_000, fee: 200, status: 'SUCCEEDED', createdAt: TIME,
};
const refundOf = (amount: number, status: Refund['status']): Refund => ({
  id: `r-${amount}-${status}`, paymentId: payment.id, amount, status, createdAt: TIME,
});

function open(path: string) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  );
}

const click = async (name: string | RegExp) => userEvent.click(await screen.findByRole('button', { name }));

const loggedOut = { 'GET /auth/session': { body: { status: 'LOGGED_OUT', googleEnabled: true, googleEmail: null } } };

async function submitLogin() {
  await userEvent.type(await screen.findByLabelText('Email'), 'chai@example.com');
  await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
  await click('Log in');
}

describe('login', () => {
  it('sends visitors to the login page and then to the page they wanted', async () => {
    const server = fakeServer({
      ...LAYOUT,
      ...loggedOut,
      'GET /dashboard/payments': NOTHING,
      'POST /auth/login': { body: { id: 'm1' } },
    });
    open('/payments');
    await submitLogin();

    expect(await screen.findByRole('heading', { name: 'Payments' })).toBeVisible();
    expect(server.sent('POST', '/auth/login')[0]?.headers['X-XSRF-TOKEN']).toBe('csrf-value');
    expect(server.sent('GET', '/dashboard/payments')[0]?.credentials).toBe('same-origin');
    expect(sessionStorage.length + localStorage.length).toBe(0);
  });

  it('shows a wrong password without leaving the page', async () => {
    fakeServer({ ...loggedOut, 'POST /auth/login': { status: 401, body: { detail: 'Wrong email or password' } } });
    open('/login');
    await submitLogin();
    expect(await screen.findByRole('alert')).toHaveTextContent('Wrong email or password');
  });

  it('explains that the backend is not ready', async () => {
    fakeServer({ ...loggedOut, 'POST /auth/login': { status: 502 } });
    open('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'chai@example.com');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
    await click('Log in');
    expect(await screen.findByRole('alert')).toHaveTextContent('starting up');
  });

  it('shows which sign-up field is wrong', async () => {
    fakeServer({
      ...loggedOut,
      'POST /auth/register': {
        status: 400,
        body: { detail: 'Some fields are invalid', errors: { email: 'must be a well-formed email address' } },
      },
    });
    open('/register');
    await userEvent.type(await screen.findByLabelText('Business name'), 'Chai Shop');
    await userEvent.type(screen.getByLabelText('Email'), 'chai@example');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-password');
    await click('Create account');
    await waitFor(() => expect(screen.getByLabelText('Email')).toHaveAccessibleDescription(/well-formed/));
  });
});

describe('when logged in', () => {
  it('returns to the login page and explains it when the session has ended', async () => {
    fakeServer({ ...LAYOUT, 'GET /dashboard/orders': { status: 401, body: { detail: 'Missing or invalid credentials' } } });
    open('/orders');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('your session ended');
  });

  it('logs out on the server, and says so if that did not work', async () => {
    const server = fakeServer({ ...LAYOUT, 'GET /dashboard/refunds': NOTHING, 'POST /auth/logout': 'network error' });
    open('/refunds');
    await click('Log out');
    expect(await screen.findByRole('alert')).toHaveTextContent('You are still logged in');
    server.routes['POST /auth/logout'] = { status: 204 };
    await click('Log out');
    expect(await screen.findByRole('heading', { name: 'Log in' })).toBeVisible();
    expect(screen.queryByRole('alert')).toBeNull();
    const google = screen.getByRole('link', { name: 'Continue with Google' });
    expect(google).toHaveAttribute('href', expect.stringContaining('next=%2Forders')); // not back to refunds
  });

  it.each([
    ['/orders', 'No orders yet'],
    ['/payments', 'No payments yet'],
    ['/refunds', 'No refunds yet'],
  ])('%s has loading, error and empty states', async (path, empty) => {
    const route = `GET /dashboard${path}`;
    const server = fakeServer({ ...LAYOUT, [route]: { status: 500 } });
    open(path);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    server.routes[route] = NOTHING;
    await click('Try again');
    expect(await screen.findByText(new RegExp(empty))).toBeVisible();
  });

  it('shows the balance and explains a negative one', async () => {
    fakeServer({ ...LAYOUT, 'GET /dashboard/balance': { body: { balance: -200 } }, 'GET /dashboard/orders': NOTHING });
    open('/orders');
    const balance = await screen.findByRole('region', { name: 'Balance' });
    expect(await within(balance).findByText('-₹2.00')).toBeVisible();
    expect(within(balance).getByText(/fee is not returned/)).toBeVisible();
  });

  it('moves between pages of a list', async () => {
    const older = { ...order, id: '33333333-cccc', receipt: 'R-OLD' };
    fakeServer({
      ...LAYOUT,
      'GET /dashboard/orders': (r) =>
        r.path.includes('page=0')
          ? { body: { items: [order], hasNext: true } }
          : { body: { items: [older], hasNext: false } },
    });
    open('/orders');
    expect(await screen.findByText('R-1')).toBeVisible();
    await click('Older');
    expect(await screen.findByText('R-OLD')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled();
  });

  describe('creating an order', () => {
    it('sends paise and shows the checkout link', async () => {
      const server = fakeServer({
        ...LAYOUT,
        'GET /dashboard/orders': NOTHING,
        'POST /dashboard/orders': { status: 201, body: order },
      });
      open('/orders');
      await click('Create order');
      const dialog = await screen.findByRole('dialog');
      await userEvent.type(within(dialog).getByLabelText('Amount in rupees'), '100.50');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Create order' }));

      expect(await screen.findByText(`${window.location.origin}/pay/tok`)).toBeVisible();
      expect(server.sent('POST', '/dashboard/orders')[0]?.body).toEqual({ amount: 10_050, receipt: null });
      expect(server.sent('GET', '/dashboard/orders').length).toBeGreaterThan(1); // the list was refreshed
    });

    it('does not send an invalid amount, and retries with the same key', async () => {
      const server = fakeServer({
        ...LAYOUT,
        'GET /dashboard/orders': NOTHING,
        'POST /dashboard/orders': 'network error',
      });
      open('/orders');
      await click('Create order');
      const dialog = await screen.findByRole('dialog');
      const amount = within(dialog).getByLabelText('Amount in rupees');
      const send = () => userEvent.click(within(dialog).getByRole('button', { name: 'Create order' }));

      await userEvent.type(amount, '1.234');
      await send();
      expect(amount).toBeInvalid();
      expect(server.sent('POST', '/dashboard/orders')).toHaveLength(0);

      await userEvent.clear(amount);
      await userEvent.type(amount, '5');
      await send();
      expect(await within(dialog).findByRole('alert')).toHaveTextContent('Could not reach PayFlow');
      await send();
      await waitFor(() => expect(server.sent('POST', '/dashboard/orders')).toHaveLength(2));
      const [first, second] = server.sent('POST', '/dashboard/orders').map((r) => r.headers['Idempotency-Key']);
      expect(first).toBeTruthy();
      expect(second).toBe(first);
    });
  });

  describe('refunding', () => {
    const REFUNDS = `/dashboard/payments/${payment.id}/refunds`;

    it('counts pending refunds, refuses more than what is left and refreshes the balance', async () => {
      const server = fakeServer({
        ...LAYOUT,
        'GET /dashboard/payments': { body: { items: [payment], hasNext: false } },
        [`GET ${REFUNDS}`]: { body: [refundOf(3_000, 'SUCCEEDED'), refundOf(1_000, 'PENDING'), refundOf(500, 'FAILED')] },
        [`POST ${REFUNDS}`]: { status: 201, body: refundOf(6_000, 'SUCCEEDED') },
      });
      open('/payments');
      await click(/^Refund payment/);
      const amount = await screen.findByLabelText('Amount in rupees');
      expect(amount).toHaveValue('60.00');

      await userEvent.clear(amount);
      await userEvent.type(amount, '60.01');
      await click('Refund');
      expect(amount).toHaveAccessibleDescription('You can refund at most ₹60.00');
      expect(server.sent('POST', REFUNDS)).toHaveLength(0);

      await userEvent.clear(amount);
      await userEvent.type(amount, '60');
      const balanceLoads = server.sent('GET', '/dashboard/balance').length;
      await click('Refund');
      expect(await screen.findByRole('heading', { name: 'Refunded' })).toBeVisible();
      expect(server.sent('POST', REFUNDS)[0]?.body).toEqual({ amount: 6_000 });
      await waitFor(() => expect(server.sent('GET', '/dashboard/balance').length).toBe(balanceLoads + 1));
    });

    it('is offered only for succeeded payments', async () => {
      const items = [{ ...payment, status: 'FAILED' }, { ...payment, id: '4', status: 'PROCESSING' }];
      fakeServer({ ...LAYOUT, 'GET /dashboard/payments': { body: { items, hasNext: false } } });
      open('/payments');
      expect(await screen.findByText('Failed')).toBeVisible();
      expect(screen.queryByRole('button', { name: /^Refund payment/ })).toBeNull();
    });
  });

  describe('API keys', () => {
    const listed: ApiKey = { id: 'k1', name: 'Website', prefix: 'pf_test_abcdef', createdAt: TIME, revokedAt: null };

    it('shows a new key once and forgets it when the dialog closes', async () => {
      const server = fakeServer({
        ...LAYOUT,
        'GET /dashboard/api-keys': { body: [] },
        'POST /dashboard/api-keys': { status: 201, body: { id: 'k1', name: 'Website', key: 'the-full-secret' } },
      });
      open('/api-keys');
      await screen.findByText(/No API keys yet/);
      await click('Create key');
      const dialog = await screen.findByRole('dialog');
      await userEvent.type(within(dialog).getByLabelText('Name'), 'Website');
      server.routes['GET /dashboard/api-keys'] = { body: [listed] };
      await userEvent.click(within(dialog).getByRole('button', { name: 'Create key' }));

      expect(await screen.findByText('the-full-secret')).toBeVisible();
      await click('I have saved it');
      expect(screen.queryByText('the-full-secret')).toBeNull();
      expect(await screen.findByText('pf_test_abcdef…')).toBeVisible();
      expect(JSON.stringify({ ...sessionStorage, ...localStorage })).not.toContain('the-full-secret');
    });

    it('asks before revoking', async () => {
      const server = fakeServer({
        ...LAYOUT,
        'GET /dashboard/api-keys': { body: [listed] },
        'DELETE /dashboard/api-keys/k1': { status: 204 },
      });
      open('/api-keys');
      await click('Revoke Website');
      await click('Keep key');
      expect(server.sent('DELETE', '/dashboard/api-keys/k1')).toHaveLength(0);

      await click('Revoke Website');
      server.routes['GET /dashboard/api-keys'] = { body: [{ ...listed, revokedAt: TIME }] };
      await click('Revoke key');
      expect(await screen.findByText('Revoked')).toBeVisible();
      expect(screen.queryByRole('dialog')).toBeNull();
    });
  });
});
