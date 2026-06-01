import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { api, ApiError } from '../api/client';
import type { Checkout, CheckoutPayment, TestOutcome } from '../api/types';
import { Button, ErrorNote, Loading, LoadFailed, Logo } from '../components/ui';
import { IdempotencyKey } from '../lib/idempotencyKey';
import { formatPaise } from '../lib/money';
import { useApi } from '../lib/useApi';

const POLL_MILLIS = 3000;

const OUTCOMES: { outcome: TestOutcome; label: string; hint: string }[] = [
  { outcome: 'SUCCESS', label: 'Pay successfully', hint: 'The bank approves the payment' },
  { outcome: 'DECLINE', label: 'Get declined', hint: 'The bank refuses the payment' },
  { outcome: 'TIMEOUT', label: 'Let the bank time out', hint: 'The answer gets lost and is found later' },
];

/** The customer's page. The token in the address is the only thing needed to open it. */
export function CheckoutPage() {
  const { token = '' } = useParams();
  // The key starts a fresh page if the address changes to another order
  return <CheckoutForToken key={token} token={token} />;
}

function CheckoutForToken({ token }: { token: string }) {
  const path = `/checkout/${encodeURIComponent(token)}`;
  const { data: checkout, error, loading, reload } = useApi<Checkout>(path);
  const [key] = useState(() => new IdempotencyKey(`payflow.pay.${token}`));
  const [sending, setSending] = useState<TestOutcome>();
  const [payError, setPayError] = useState<ApiError>();

  // While the bank's answer is unknown, ask again 3 seconds after each reply
  const waiting = checkout?.status === 'CREATED' && checkout.payment?.status === 'PROCESSING';
  useEffect(() => {
    if (!waiting || loading) return;
    const timer = setTimeout(reload, POLL_MILLIS);
    return () => clearTimeout(timer);
  }, [waiting, loading, reload]);

  async function pay(outcome: TestOutcome) {
    setSending(outcome);
    setPayError(undefined);
    try {
      await api<CheckoutPayment>(`${path}/payments`, {
        method: 'POST',
        body: { outcome },
        idempotencyKey: key.keyFor(outcome),
      });
      key.finish();
    } catch (e) {
      const failure = e as ApiError;
      setPayError(failure);
      if (!failure.outcomeUnknown) key.finish();
    }
    reload(); // the server decides what the page shows next
    setSending(undefined);
  }

  if (!checkout) {
    if (error?.status === 404) {
      return (
        <Card>
          <Message title="This payment link does not exist">Check the link, or ask the business for a new one.</Message>
        </Card>
      );
    }
    return <Card>{error ? <LoadFailed message={error.message} onRetry={reload} /> : <Loading />}</Card>;
  }

  return (
    <Card>
      <p className="text-stone-600">{checkout.businessName}</p>
      <h1 className="mt-1 text-4xl font-semibold tracking-tight tabular-nums">{formatPaise(checkout.amount)}</h1>
      <div className="mt-6 border-t border-stone-200 pt-6">
        {checkout.status === 'PAID' && (
          <Message title="Payment successful">You can close this page. No real money was moved.</Message>
        )}
        {checkout.status === 'EXPIRED' && (
          <Message title="This payment link has expired">Ask {checkout.businessName} for a new one.</Message>
        )}
        {waiting && (
          <div role="status">
            <Message title="Waiting for the bank">
              The bank has not answered yet. This page updates by itself, usually within 2 minutes. You do not need to
              pay again.
            </Message>
          </div>
        )}
        {checkout.status === 'CREATED' && !waiting && (
          <div className="space-y-4">
            {payError ? (
              <ErrorNote>{payError.message}</ErrorNote>
            ) : (
              checkout.payment?.status === 'FAILED' && (
                <ErrorNote>The bank declined the payment. No money was taken. You can try again.</ErrorNote>
              )
            )}
            <p className="text-sm">
              <strong>This is a simulation.</strong> Choose what the test bank should do. Never enter real payment
              details here.
            </p>
            {OUTCOMES.map(({ outcome, label, hint }) => (
              <div key={outcome}>
                <Button
                  look={outcome === 'SUCCESS' ? 'primary' : 'secondary'}
                  className="w-full"
                  busy={sending === outcome}
                  disabled={sending !== undefined || loading}
                  aria-describedby={`hint-${outcome}`}
                  onClick={() => pay(outcome)}
                >
                  {label}
                </Button>
                <p id={`hint-${outcome}`} className="mt-1 text-center text-xs text-stone-600">
                  {hint}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </Card>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      <div className="rounded-lg border border-stone-200 bg-white p-6 sm:p-8">{children}</div>
      <p className="mt-4 text-center text-sm text-stone-600">
        <Logo /> · test payments only
      </p>
    </main>
  );
}

function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="mt-1 text-stone-700">{children}</p>
    </>
  );
}
