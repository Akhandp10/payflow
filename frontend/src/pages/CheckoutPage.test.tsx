import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Checkout, PaymentStatus } from '../api/types';
import { queryClient } from '../lib/query';
import { fakeServer } from '../test/fakeServer';
import { openApp } from '../test/openApp';

const VIEW = 'GET /checkout/tok';
const PAY = 'POST /checkout/tok/payments';

function checkout(changes: Partial<Checkout> = {}): { body: Checkout } {
  return {
    body: {
      orderId: 'c07b91f4-1111',
      receipt: 'INV-1048',
      businessName: 'Chai Shop',
      amount: 10_050,
      status: 'CREATED',
      expiresAt: '2030-01-01T00:00:00Z',
      payment: null,
      ...changes,
    },
  };
}

const attempt = (status: PaymentStatus) => ({ id: 'p1', amount: 10_050, status });

const open = () => openApp('/pay/tok');

const button = (name: RegExp) => screen.findByRole('button', { name });

async function pay(outcome: 'Success' | 'Decline' | 'Timeout') {
  await userEvent.click(await screen.findByRole('radio', { name: new RegExp(outcome) }));
  await userEvent.click(await button(/^Pay ₹100\.50$/));
}

beforeEach(() => queryClient.clear());
afterEach(() => vi.useRealTimers());

describe('what the customer sees', () => {
  it('shows the business, the amount and that this is a simulation, without any input field', async () => {
    fakeServer({ [VIEW]: checkout() });
    open();
    expect(await screen.findByText('Chai Shop')).toBeVisible();
    expect(screen.getByRole('heading', { name: '₹100.50' })).toBeVisible();
    expect(screen.getByText('Test mode')).toBeVisible();
    expect(screen.getByText(/No real money moves/)).toBeVisible();
    expect(screen.getByText('Order c07b91f4, receipt INV-1048')).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each([
    ['PAID', 'Payment successful'],
    ['EXPIRED', 'This payment link has expired'],
  ] as const)('an order that is %s cannot be paid', async (status, title) => {
    fakeServer({ [VIEW]: checkout({ status }) });
    open();
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.queryByRole('button', { name: /pay/i })).toBeNull();
  });

  it('explains an unknown link', async () => {
    fakeServer({ [VIEW]: { status: 404, body: { detail: 'Order not found' } } });
    open();
    expect(await screen.findByText('This payment link does not exist')).toBeVisible();
  });

  it('offers another try when loading fails', async () => {
    const server = fakeServer({ [VIEW]: 'network error' });
    open();
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach PayFlow');
    server.routes[VIEW] = checkout();
    await userEvent.click(await button(/try again/i));
    expect(await screen.findByText('Chai Shop')).toBeVisible();
  });
});

describe('paying', () => {
  it('pays and never sends a merchant login', async () => {
    const server = fakeServer({ [VIEW]: checkout() });
    server.routes[PAY] = () => {
      server.routes[VIEW] = checkout({ status: 'PAID', payment: attempt('SUCCEEDED') });
      return { status: 201, body: attempt('SUCCEEDED') };
    };
    open();
    await pay('Success');
    expect(await screen.findByText('Payment successful')).toBeVisible();
    expect(server.sent('POST', '/checkout/tok/payments')[0]?.body).toEqual({ outcome: 'SUCCESS' });
    expect(server.requests.every((r) => r.credentials === 'omit')).toBe(true);
  });

  it('uses the same key again after a network failure, even after a reload', async () => {
    const server = fakeServer({ [VIEW]: checkout(), [PAY]: 'network error' });
    const page = open();
    await pay('Success');
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach PayFlow');
    await pay('Success');
    page.unmount();
    open();
    await pay('Success');

    const keys = server.sent('POST', '/checkout/tok/payments').map((r) => r.headers['Idempotency-Key']);
    expect(keys).toHaveLength(3);
    expect(new Set(keys).size).toBe(1);
  });

  it('uses a new key after a decline', async () => {
    const server = fakeServer({ [VIEW]: checkout() });
    server.routes[PAY] = () => {
      server.routes[VIEW] = checkout({ payment: attempt('FAILED') });
      return { status: 201, body: attempt('FAILED') };
    };
    open();
    await pay('Decline');
    expect(await screen.findByRole('alert')).toHaveTextContent('No money was taken');
    await pay('Decline');

    const keys = server.sent('POST', '/checkout/tok/payments').map((r) => r.headers['Idempotency-Key']);
    expect(new Set(keys).size).toBe(2);
  });

  it('shows the reason when the server refuses', async () => {
    fakeServer({ [VIEW]: checkout(), [PAY]: { status: 409, body: { detail: 'Order has expired' } } });
    open();
    await pay('Success');
    expect(await screen.findByRole('alert')).toHaveTextContent('Order has expired');
  });
});

describe('waiting for the bank', () => {
  it('keeps asking, survives a failed request and stops once there is a result', async () => {
    vi.useFakeTimers();
    const server = fakeServer({ [VIEW]: checkout({ payment: attempt('PROCESSING') }) });
    const requests = () => server.sent('GET', '/checkout/tok').length;
    open();
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(screen.getByText('Waiting for the bank')).toBeVisible();
    expect(screen.queryByRole('button', { name: /pay/i })).toBeNull();

    server.routes[VIEW] = 'network error';
    await act(() => vi.advanceTimersByTimeAsync(3050));
    expect(requests()).toBe(2);
    expect(screen.getByText('Waiting for the bank')).toBeVisible();

    server.routes[VIEW] = checkout({ status: 'PAID', payment: attempt('SUCCEEDED') });
    await act(() => vi.advanceTimersByTimeAsync(3050));
    expect(screen.getByText('Payment successful')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(requests()).toBe(3);
  });
});
