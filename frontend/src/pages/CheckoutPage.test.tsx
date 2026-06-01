import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../App';
import { session } from '../api/session';
import type { Checkout, PaymentStatus } from '../api/types';
import { fakeServer } from '../test/fakeServer';

const VIEW = 'GET /checkout/tok';
const PAY = 'POST /checkout/tok/payments';

function checkout(changes: Partial<Checkout> = {}): { body: Checkout } {
  return {
    body: {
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

function open() {
  return render(
    <MemoryRouter initialEntries={['/pay/tok']}>
      <App />
    </MemoryRouter>,
  );
}

const button = (name: RegExp) => screen.findByRole('button', { name });

afterEach(() => vi.useRealTimers());

describe('what the customer sees', () => {
  it('shows the business, the amount and that this is a simulation, without any input field', async () => {
    fakeServer({ [VIEW]: checkout() });
    open();
    expect(await screen.findByText('Chai Shop')).toBeVisible();
    expect(screen.getByRole('heading', { name: '₹100.50' })).toBeVisible();
    expect(screen.getByText('This is a simulation.')).toBeVisible();
    expect(screen.queryByRole('textbox')).toBeNull();
  });

  it.each([
    ['PAID', 'Payment successful'],
    ['EXPIRED', 'This payment link has expired'],
  ] as const)('an order that is %s cannot be paid', async (status, title) => {
    fakeServer({ [VIEW]: checkout({ status }) });
    open();
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.queryByRole('button')).toBeNull();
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
    session.set('merchant-token');
    const server = fakeServer({ [VIEW]: checkout() });
    server.routes[PAY] = () => {
      server.routes[VIEW] = checkout({ status: 'PAID', payment: attempt('SUCCEEDED') });
      return { status: 201, body: attempt('SUCCEEDED') };
    };
    open();
    await userEvent.click(await button(/pay successfully/i));
    expect(await screen.findByText('Payment successful')).toBeVisible();
    expect(server.sent('POST', '/checkout/tok/payments')[0]?.body).toEqual({ outcome: 'SUCCESS' });
    expect(server.requests.every((r) => r.headers['Authorization'] === undefined)).toBe(true);
  });

  it('uses the same key again after a network failure, even after a reload', async () => {
    const server = fakeServer({ [VIEW]: checkout(), [PAY]: 'network error' });
    const page = open();
    await userEvent.click(await button(/pay successfully/i));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach PayFlow');
    await userEvent.click(await button(/pay successfully/i));
    page.unmount();
    open();
    await userEvent.click(await button(/pay successfully/i));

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
    await userEvent.click(await button(/get declined/i));
    expect(await screen.findByRole('alert')).toHaveTextContent('No money was taken');
    await userEvent.click(await button(/get declined/i));

    const keys = server.sent('POST', '/checkout/tok/payments').map((r) => r.headers['Idempotency-Key']);
    expect(new Set(keys).size).toBe(2);
  });

  it('shows the reason when the server refuses', async () => {
    fakeServer({ [VIEW]: checkout(), [PAY]: { status: 409, body: { detail: 'Order has expired' } } });
    open();
    await userEvent.click(await button(/pay successfully/i));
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
    expect(screen.queryByRole('button')).toBeNull();

    server.routes[VIEW] = 'network error';
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(requests()).toBe(2);
    expect(screen.getByText('Waiting for the bank')).toBeVisible();

    server.routes[VIEW] = checkout({ status: 'PAID', payment: attempt('SUCCEEDED') });
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(screen.getByText('Payment successful')).toBeVisible();

    await act(() => vi.advanceTimersByTimeAsync(30_000));
    expect(requests()).toBe(3);
  });
});
