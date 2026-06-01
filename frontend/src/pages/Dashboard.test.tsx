import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { ApiKey, Order, Overview, Payment, PaymentDetail, Refund } from '../api/types';
import { fakeServer } from '../test/fakeServer';
import { click, openApp as open } from '../test/openApp';

const TIME = '2026-06-01T10:00:00Z';
const LAYOUT = {
  'GET /dashboard/me': { body: { id: 'm1', businessName: 'Chai Shop', email: 'chai@example.com' } },
  'GET /dashboard/balance': { body: { balance: 9_800, currency: 'INR' } },
};
const NOTHING = { body: { items: [], total: 0, hasNext: false } };
const some = <T,>(...items: T[]) => ({ body: { items, total: items.length, hasNext: false } });

const order: Order = {
  id: '11111111-aaaa', amount: 10_050, receipt: 'R-1', status: 'CREATED', checkoutToken: 'tok', createdAt: TIME, expiresAt: TIME,
};
const payment: Payment = {
  id: '22222222-bbbb', orderId: order.id, receipt: 'R-1', amount: 10_000, fee: 200, refunded: 0, status: 'SUCCEEDED',
  createdAt: TIME, completedAt: TIME,
};
const refundOf = (amount: number, status: Refund['status']): Refund => ({
  id: `r-${amount}-${status}`, paymentId: payment.id, amount, status, createdAt: TIME,
});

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
    await submitLogin();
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
    expect(google).toHaveAttribute('href', expect.stringContaining('next=%2Foverview')); // not back to refunds
  });

  it('forgets everything about the previous merchant after a logout', async () => {
    const server = fakeServer({
      ...LAYOUT,
      'GET /dashboard/orders': some(order),
      'POST /auth/logout': { status: 204 },
      'POST /auth/login': { body: { id: 'm2' } },
      'GET /dashboard/payments': NOTHING,
      'GET /dashboard/overview': { status: 500 },
    });
    open('/orders');
    expect(await screen.findByText('Chai Shop')).toBeVisible();
    await click('Log out');
    server.routes['GET /dashboard/me'] = 'network error';
    server.routes['GET /dashboard/balance'] = 'network error';
    await submitLogin();
    expect(await screen.findByRole('heading', { name: 'Overview' })).toBeVisible();
    expect(screen.queryByText('Chai Shop')).toBeNull();
    expect(screen.queryByText('₹98.00')).toBeNull();
  });

  it.each([
    ['/orders', 'No orders yet'],
    ['/payments', 'No payments yet'],
    ['/refunds', 'No refunds yet'],
    ['/ledger', 'No entries yet'],
  ])('%s has loading, error and empty states', async (path, empty) => {
    const route = `GET /dashboard${path}`;
    const server = fakeServer({ ...LAYOUT, [route]: { status: 500 } });
    open(path);
    expect(screen.getByRole('status')).toHaveTextContent('Loading');
    expect(await screen.findByRole('alert')).toHaveTextContent('Something went wrong');
    server.routes[route] = NOTHING;
    await click('Try again');
    expect(await screen.findByText(empty)).toBeVisible();
  });

  it('moves between pages of a list', async () => {
    const older = { ...order, id: '33333333-cccc', receipt: 'R-OLD' };
    fakeServer({
      ...LAYOUT,
      'GET /dashboard/orders': (r) =>
        r.path.includes('page=0')
          ? { body: { items: [order], total: 21, hasNext: true } }
          : { body: { items: [older], total: 21, hasNext: false } },
    });
    open('/orders');
    expect(await screen.findByText('R-1')).toBeVisible();
    expect(screen.getByText('1–1 of 21')).toBeVisible();
    await click('Older');
    expect(await screen.findByText('R-OLD')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Older' })).toBeDisabled();
  });
});

describe('overview', () => {
  const overview: Overview = {
    volume: 12_500_000, succeeded: 3, failed: 1, refunded: 5_000, refunds: 1,
    days: [{ date: '2026-06-01', volume: 12_500_000, succeeded: 3, failed: 1, refunded: 5_000, refunds: 1 }],
  };

  it('shows the figures in Indian format and the same numbers as a table', async () => {
    const server = fakeServer({
      ...LAYOUT, 'GET /dashboard/overview': { body: overview }, 'GET /dashboard/payments': some(payment),
    });
    open('/overview');
    expect((await screen.findAllByText('₹1,25,000.00'))[0]).toBeVisible();
    expect(screen.getByText('75.0%')).toBeVisible();
    await userEvent.click(await screen.findByText('Show as table'));
    expect(within(screen.getByRole('region', { name: 'Volume per day' })).getByText('₹1,25,000.00')).toBeVisible();
    const query = new URLSearchParams(server.sent('GET', '/dashboard/overview')[0]?.path.split('?')[1]);
    expect(query.get('zone')).toBeTruthy();
    expect(query.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('explains a negative balance', async () => {
    fakeServer({
      ...LAYOUT, 'GET /dashboard/balance': { body: { balance: -200 } },
      'GET /dashboard/overview': { body: overview }, 'GET /dashboard/payments': NOTHING,
    });
    open('/overview');
    expect((await screen.findAllByText('-₹2.00')).length).toBeGreaterThan(0);
    expect(await screen.findByText(/fee is not returned/)).toBeVisible();
  });
});

describe('filters', () => {
  const lastQuery = (server: ReturnType<typeof fakeServer>, path: string) =>
    new URLSearchParams(server.sent('GET', path).at(-1)?.path.split('?')[1]);

  it('sends the search, status and dates to the server and can be cleared', async () => {
    const server = fakeServer({ ...LAYOUT, 'GET /dashboard/payments': some(payment) });
    open('/payments?page=3');
    const search = await screen.findByRole('searchbox', { name: 'Search by receipt or ID' });
    await userEvent.type(search, 'INV-7');
    await waitFor(() => expect(lastQuery(server, '/dashboard/payments').get('q')).toBe('INV-7'));
    expect(lastQuery(server, '/dashboard/payments').get('page')).toBe('0');
    expect(search).toHaveFocus();

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Failed');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Date' }), 'Last 7 days');
    server.routes['GET /dashboard/payments'] = NOTHING;
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Status' }), 'Processing');
    expect(await screen.findByText('Nothing found')).toBeVisible();
    const query = lastQuery(server, '/dashboard/payments');
    expect(query.get('status')).toBe('PROCESSING');
    expect(query.get('from')).toBeTruthy();
    expect(query.get('zone')).toBeTruthy();

    await click('Clear filters');
    await waitFor(() => expect(search).toHaveValue(''));
  });

  it('exports with the same filters and shows why an export failed', async () => {
    const server = fakeServer({
      ...LAYOUT, 'GET /dashboard/payments': some(payment),
      'GET /dashboard/payments/export': { status: 400, body: { detail: 'That is 12000 payments. Choose fewer days' } },
    });
    const create = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    open('/payments?status=FAILED');
    await click('Export CSV');
    expect(await screen.findByRole('alert')).toHaveTextContent('12000 payments');
    expect(create).not.toHaveBeenCalled();
    expect(lastQuery(server, '/dashboard/payments/export').get('status')).toBe('FAILED');

    server.routes['GET /dashboard/payments/export'] = { body: 'csv' };
    await click('Export CSV');
    await waitFor(() => expect(create).toHaveBeenCalledOnce());
  });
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
    await waitFor(() => expect(server.sent('GET', '/dashboard/orders').length).toBeGreaterThan(1)); // the list was refreshed
  });

  it('does not send an invalid amount, and retries with the same key', async () => {
    const server = fakeServer({
      ...LAYOUT,
      'GET /dashboard/orders': NOTHING,
      'POST /dashboard/orders': 'network error',
    });
    open('/orders?create=1');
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

describe('one payment', () => {
  const DETAIL = `GET /dashboard/payments/${payment.id}/detail`;
  const REFUNDS = `/dashboard/payments/${payment.id}/refunds`;
  const detail = (changes: Partial<PaymentDetail> = {}): { body: PaymentDetail } => ({
    body: {
      payment,
      timeline: [{ event: 'PAYMENT_SUCCEEDED', at: TIME, amount: 10_000 }],
      ledger: [
        { id: 1, type: 'PAYMENT', account: 'BANK_CLEARING', direction: 'DEBIT', amount: 10_000 },
        { id: 2, type: 'PAYMENT', account: 'MERCHANT_PAYABLE', direction: 'CREDIT', amount: 9_800 },
        { id: 3, type: 'PAYMENT', account: 'FEE_REVENUE', direction: 'CREDIT', amount: 200 },
      ],
      refunds: [],
      webhooks: [{ id: 'w1', type: 'payment.succeeded', paymentId: payment.id, status: 'PENDING', attempts: 0, createdAt: TIME }],
      ...changes,
    },
  });

  it('shows the timeline, the ledger entries and the webhook status', async () => {
    fakeServer({ ...LAYOUT, [DETAIL]: detail() });
    open(`/payments/${payment.id}`);
    expect(await screen.findByText('Payment succeeded')).toBeVisible();
    const ledger = screen.getByRole('table', { name: 'Ledger entries' });
    expect(within(ledger).getByText('₹98.00')).toBeVisible();
    expect(within(ledger).getByText('PayFlow fee')).toBeVisible();
    expect(screen.getByText('payment.succeeded')).toBeVisible();
    expect(screen.getByText(/does not mean your server has received it/)).toBeVisible();
  });

  it('counts pending refunds, refuses too much, confirms the exact amount and refreshes', async () => {
    const server = fakeServer({
      ...LAYOUT,
      [DETAIL]: detail({
        payment: { ...payment, refunded: 3_000 },
        refunds: [refundOf(3_000, 'SUCCEEDED'), refundOf(1_000, 'PENDING'), refundOf(500, 'FAILED')],
      }),
      [`POST ${REFUNDS}`]: { status: 201, body: refundOf(6_000, 'SUCCEEDED') },
    });
    open(`/payments/${payment.id}`);
    await click('Refund');
    const amount = await screen.findByLabelText('Amount in rupees');
    expect(amount).toHaveValue('60.00');

    await userEvent.clear(amount);
    await userEvent.type(amount, '60.01');
    await click('Continue');
    expect(amount).toHaveAccessibleDescription('You can refund at most ₹60.00');

    await userEvent.clear(amount);
    await userEvent.type(amount, '60');
    await click('Continue');
    expect(await screen.findByRole('heading', { name: 'Refund ₹60.00?' })).toBeVisible();
    expect(server.sent('POST', REFUNDS)).toHaveLength(0);

    const balanceLoads = server.sent('GET', '/dashboard/balance').length;
    await click('Refund ₹60.00');
    expect(await screen.findByRole('heading', { name: '₹60.00 refunded' })).toBeVisible();
    expect(server.sent('POST', REFUNDS)[0]?.body).toEqual({ amount: 6_000 });
    await waitFor(() => expect(server.sent('GET', '/dashboard/balance').length).toBeGreaterThan(balanceLoads));
  });

  it.each(['FAILED', 'PROCESSING'] as const)('offers no refund for a payment that is %s', async (status) => {
    fakeServer({ ...LAYOUT, [DETAIL]: detail({ payment: { ...payment, status }, ledger: [], webhooks: [] }) });
    open(`/payments/${payment.id}`);
    expect(await screen.findByRole('heading', { name: '₹100.00' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Refund' })).toBeNull();
  });

  it('explains an unknown payment', async () => {
    fakeServer({ ...LAYOUT, 'GET /dashboard/payments/x/detail': { status: 404, body: { detail: 'Payment not found' } } });
    open('/payments/x');
    expect(await screen.findByRole('alert')).toHaveTextContent('Payment not found');
  });
});

describe('developers', () => {
  const listed: ApiKey = { id: 'k1', name: 'Website', prefix: 'pf_test_abcdef', createdAt: TIME, revokedAt: null };
  const WEBHOOKS = {
    'GET /dashboard/webhooks': { body: { publishing: false, tenantId: 'm1', eventTypes: ['payment.succeeded'], recent: [] } },
  };

  it('shows a new key once and forgets it when the dialog closes', async () => {
    const server = fakeServer({
      ...LAYOUT, ...WEBHOOKS,
      'GET /dashboard/api-keys': { body: [] },
      'POST /dashboard/api-keys': { status: 201, body: { id: 'k1', name: 'Website', key: 'the-full-secret' } },
    });
    open('/api-keys'); // the old address still works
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

  it('asks before revoking and names the key', async () => {
    const server = fakeServer({
      ...LAYOUT, ...WEBHOOKS,
      'GET /dashboard/api-keys': { body: [listed] },
      'DELETE /dashboard/api-keys/k1': { status: 204 },
    });
    open('/developers');
    await click('Revoke Website');
    expect(await screen.findByRole('alertdialog', { name: 'Revoke “Website”?' })).toHaveTextContent('pf_test_abcdef…');
    await click('Keep key');
    expect(server.sent('DELETE', '/dashboard/api-keys/k1')).toHaveLength(0);

    await click('Revoke Website');
    server.routes['GET /dashboard/api-keys'] = { body: [{ ...listed, revokedAt: TIME }] };
    await click('Revoke key');
    expect(await screen.findByText('Revoked')).toBeVisible();
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });
});

describe('settings', () => {
  const METHODS = { 'GET /dashboard/login-methods': { body: { password: true, google: false, googleAvailable: false } } };

  it('saves the business name', async () => {
    const server = fakeServer({ ...LAYOUT, ...METHODS, 'PATCH /dashboard/me': { body: {} } });
    open('/settings');
    const name = await screen.findByLabelText('Business name');
    await userEvent.clear(name);
    await userEvent.type(name, 'Chai Palace');
    await click('Save');
    expect(await screen.findByText('Your business name is saved.')).toBeVisible();
    expect(server.sent('PATCH', '/dashboard/me')[0]?.body).toEqual({ businessName: 'Chai Palace' });
  });

  it('switches the theme and remembers it', async () => {
    fakeServer({ ...LAYOUT, ...METHODS });
    open('/settings');
    await userEvent.click(await screen.findByRole('radio', { name: 'Dark' }));
    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('payflow.theme')).toBe('dark');
    await userEvent.click(screen.getByRole('radio', { name: 'Light' }));
    expect(document.documentElement).not.toHaveClass('dark');
  });
});

describe('public pages', () => {
  it('shows the landing page even if the server cannot be reached', async () => {
    fakeServer({ 'GET /auth/session': 'network error' });
    open('/');
    expect(await screen.findByRole('heading', { level: 1 })).toHaveTextContent('Payments that stay correct');
    expect(screen.getByRole('link', { name: /Create a test account/ })).toHaveAttribute('href', '/register');
    expect(screen.getByText('Test mode, no real money')).toBeVisible();
  });

  it('has a page for unknown addresses', async () => {
    fakeServer({});
    open('/nothing-here');
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeVisible();
  });
});
