import { CircleCheck, CircleSlash, CircleX, Clock, Link2Off, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import type { ApiError } from '@/api/client';
import type { Checkout, CheckoutPayment, TestOutcome } from '@/api/types';
import { BusyButton, LoadFailed, Loading, Logo, Money, Notice, TestModeLabel } from '@/components/basics';
import { ThemeMenu } from '@/components/ThemeMenu';
import { IdempotencyKey } from '@/lib/idempotencyKey';
import { useRead } from '@/lib/query';
import { sendOnce } from '@/lib/sendOnce';

const POLL_MILLIS = 3000;

const OUTCOMES: { outcome: TestOutcome; label: string; hint: string; icon: LucideIcon }[] = [
  { outcome: 'SUCCESS', label: 'Pay successfully', hint: 'The bank approves the payment', icon: CircleCheck },
  { outcome: 'DECLINE', label: 'Get declined', hint: 'The bank refuses the payment', icon: CircleX },
  { outcome: 'TIMEOUT', label: 'Let the bank time out', hint: 'The answer gets lost and is found later', icon: Clock },
];

const isWaiting = (c: Checkout | undefined) => c?.status === 'CREATED' && c.payment?.status === 'PROCESSING';

/** The customer's page. The token in the address is the only thing needed to open it. */
export function CheckoutPage() {
  const { token = '' } = useParams();
  // The key starts a fresh page if the address changes to another order
  return <CheckoutForToken key={token} token={token} />;
}

function CheckoutForToken({ token }: { token: string }) {
  const path = `/checkout/${encodeURIComponent(token)}`;
  const { data: checkout, error, refetch } = useRead<Checkout>(path, {
    pollEvery: (c) => (isWaiting(c) ? POLL_MILLIS : false),
  });
  const [key] = useState(() => new IdempotencyKey(`payflow.pay.${token}`));
  const [sending, setSending] = useState<TestOutcome>();
  const [payError, setPayError] = useState<ApiError>();

  async function pay(outcome: TestOutcome) {
    setSending(outcome);
    setPayError(undefined);
    try {
      await sendOnce<CheckoutPayment>(key, `${path}/payments`, { outcome });
    } catch (e) {
      setPayError(e as ApiError);
    }
    await refetch(); // the server decides what the page shows next
    setSending(undefined);
  }

  if (!checkout) {
    return (
      <Frame>
        {error?.status === 404 ? (
          <Result icon={Link2Off} title="This payment link does not exist">
            Check the link, or ask the business for a new one.
          </Result>
        ) : error ? (
          <LoadFailed error={error} onRetry={refetch} />
        ) : (
          <Loading />
        )}
      </Frame>
    );
  }

  const { businessName, amount, status, payment } = checkout;
  return (
    <Frame>
      <section aria-label="Order summary" className="border-b p-5 sm:p-6">
        <p className="text-sm break-words text-muted-foreground">
          {status === 'PAID' ? 'Paid to' : 'Pay to'} <strong className="font-medium text-foreground">{businessName}</strong>
        </p>
        <h1 className="mt-1 text-[2.25rem] leading-tight">
          <Money paise={amount} />
        </h1>
      </section>

      {status === 'PAID' ? (
        <Result icon={CircleCheck} look="text-good" title="Payment successful" payment={payment}>
          You can close this page. No real money was moved.
        </Result>
      ) : status === 'EXPIRED' ? (
        <Result icon={CircleSlash} title="This payment link has expired">
          No money was taken. Ask {businessName} for a new link.
        </Result>
      ) : isWaiting(checkout) ? (
        <div role="status">
          <Result icon={Clock} look="text-caution" title="Waiting for the bank" payment={payment}>
            The bank has not answered yet. This page updates by itself, usually within 2 minutes. You do not need to pay
            again.
          </Result>
        </div>
      ) : (
        <div className="grid gap-4 p-5 sm:p-6">
          {payError ? (
            <Notice kind="error">{payError.message}</Notice>
          ) : (
            payment?.status === 'FAILED' && (
              <Notice kind="error">The bank declined the payment. No money was taken. You can try again.</Notice>
            )
          )}
          <div>
            <h2 className="text-base">Choose what the test bank should do</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">
              This is a simulation. Never enter real payment details anywhere on this page.
            </p>
          </div>
          <ul className="grid gap-2">
            {OUTCOMES.map(({ outcome, label, hint, icon: Icon }) => (
              <li key={outcome}>
                <BusyButton
                  variant={outcome === 'SUCCESS' ? 'default' : 'outline'}
                  className="h-auto min-h-14 w-full justify-start gap-3 px-4 text-left"
                  busy={sending === outcome}
                  disabled={sending !== undefined}
                  onClick={() => pay(outcome)}
                >
                  {sending !== outcome && <Icon className="size-5" aria-hidden="true" />}
                  <span>
                    <span className="block">{label}</span>
                    <span className="block text-xs font-normal">{hint}</span>
                  </span>
                </BusyButton>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Frame>
  );
}

interface ResultProps {
  icon: LucideIcon;
  look?: string;
  title: string;
  payment?: CheckoutPayment | null;
  children: ReactNode;
}

function Result({ icon: Icon, look = 'text-muted-foreground', title, payment, children }: ResultProps) {
  return (
    <div className="p-5 sm:p-6">
      <Icon className={`size-8 ${look}`} aria-hidden="true" />
      <h2 className="mt-3 text-title">{title}</h2>
      <p className="mt-1 text-muted-foreground">{children}</p>
      {payment && (
        <dl className="mt-4 border-t pt-3 text-sm">
          <dt className="text-muted-foreground">Payment ID</dt>
          <dd className="font-mono text-xs break-all">{payment.id}</dd>
        </dl>
      )}
    </div>
  );
}

function Frame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-14 items-center justify-between px-page sm:px-6">
        <Logo />
        <ThemeMenu />
      </header>
      <main className="mx-auto w-full max-w-md flex-1 px-page pt-[5vh] pb-10">
        <TestModeLabel className="mb-3" />
        <div className="rounded-lg border bg-card">{children}</div>
      </main>
    </div>
  );
}
