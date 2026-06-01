import { CircleCheck, CircleSlash, Clock, Link2Off, type LucideIcon } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { cn } from 'cn';
import type { ApiError } from '@/api/client';
import type { Checkout, CheckoutPayment, TestOutcome } from '@/api/types';
import { BusyButton, LoadFailed, Loading, Logo, Money, Notice, TestModeLabel } from '@/components/basics';
import { ThemeMenu } from '@/components/ThemeMenu';
import { IdempotencyKey } from '@/lib/idempotencyKey';
import { formatPaise } from '@/lib/money';
import { useRead } from '@/lib/query';
import { sendOnce } from '@/lib/sendOnce';

const POLL_MILLIS = 3000;

const OUTCOMES: { outcome: TestOutcome; name: string; text: string }[] = [
  { outcome: 'SUCCESS', name: 'Success', text: 'The bank approves the payment' },
  { outcome: 'DECLINE', name: 'Decline', text: 'The bank rejects the payment' },
  { outcome: 'TIMEOUT', name: 'Timeout', text: 'The bank takes too long to reply' },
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
  const [outcome, setOutcome] = useState<TestOutcome>('SUCCESS');
  const [sending, setSending] = useState(false);
  const [payError, setPayError] = useState<ApiError>();

  async function pay(event: FormEvent) {
    event.preventDefault();
    setSending(true);
    setPayError(undefined);
    try {
      await sendOnce<CheckoutPayment>(key, `${path}/payments`, { outcome });
    } catch (e) {
      setPayError(e as ApiError);
    }
    await refetch(); // the server decides what the page shows next
    setSending(false);
  }

  if (!checkout) {
    return (
      <Frame header={<Logo onDark />}>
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

  const { businessName, amount, status, payment, orderId, receipt } = checkout;
  return (
    <Frame
      header={<p className="min-w-0 text-base font-semibold break-words">{businessName}</p>}
      summary={
        <section aria-label="Order summary" className="mt-6">
          <p className="text-[0.9375rem] text-sidebar-text">{status === 'PAID' ? 'Amount paid' : 'Amount to pay'}</p>
          <h1 className="text-[2.625rem] leading-13 tracking-tighter">
            <Money paise={amount} />
          </h1>
          <p className="mt-0.5 text-[0.9375rem] break-words text-sidebar-text">
            Order {orderId.slice(0, 8)}
            {receipt && `, receipt ${receipt}`}
          </p>
        </section>
      }
    >
      {status === 'PAID' ? (
        <Result icon={CircleCheck} look="text-success" title="Payment successful" payment={payment}>
          You can close this page.
        </Result>
      ) : status === 'EXPIRED' ? (
        <Result icon={CircleSlash} title="This payment link has expired">
          No money was taken. Ask {businessName} for a new link.
        </Result>
      ) : isWaiting(checkout) ? (
        <div role="status">
          <Result icon={Clock} look="text-warning" title="Waiting for the bank" payment={payment}>
            The bank has not answered yet. This page updates by itself, usually within 2 minutes. You do not need to pay
            again.
          </Result>
        </div>
      ) : (
        <form onSubmit={pay} className="flex flex-1 flex-col">
          {payError ? (
            <Notice kind="error" className="mb-5">
              {payError.message}
            </Notice>
          ) : (
            payment?.status === 'FAILED' && (
              <Notice kind="error" className="mb-5">
                The bank declined the payment. No money was taken. You can try again.
              </Notice>
            )
          )}
          <fieldset disabled={sending}>
            <legend className="text-xl font-semibold tracking-tight">Choose a test result</legend>
            <p className="mt-1 mb-5 text-[0.9375rem] text-muted-foreground">No card or bank details are needed.</p>
            <div className="grid gap-3">
              {OUTCOMES.map((o) => (
                <Outcome key={o.outcome} {...o} chosen={outcome === o.outcome} onChoose={() => setOutcome(o.outcome)} />
              ))}
            </div>
          </fieldset>
          <div className="mt-auto pt-8">
            <BusyButton type="submit" busy={sending} className="h-13.5 w-full text-[1.0625rem]">
              Pay {formatPaise(amount)}
            </BusyButton>
          </div>
        </form>
      )}
    </Frame>
  );
}

interface OutcomeProps {
  name: string;
  text: string;
  outcome: TestOutcome;
  chosen: boolean;
  onChoose: () => void;
}

function Outcome({ name, text, outcome, chosen, onChoose }: OutcomeProps) {
  return (
    <label
      className={cn(
        'flex min-h-18 cursor-pointer items-center gap-3.5 rounded-md border-2 px-3.5 py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
        chosen ? 'border-primary bg-success-bg' : 'hover:bg-neutral',
      )}
    >
      <input type="radio" name="outcome" value={outcome} checked={chosen} onChange={onChoose} className="peer sr-only" />
      <span
        aria-hidden="true"
        className={cn('size-5 shrink-0 rounded-full', chosen ? 'border-6 border-primary' : 'border-2 border-input')}
      />
      <span>
        <span className="block font-semibold">{name}</span>
        <span className="block text-[0.9375rem] text-muted-foreground">{text}</span>
      </span>
    </label>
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
    <div>
      <Icon className={cn('size-10', look)} strokeWidth={1.8} aria-hidden="true" />
      <h2 className="mt-3 text-xl">{title}</h2>
      <p className="mt-1 text-muted-foreground">{children}</p>
      {payment && (
        <dl className="mt-5 border-t pt-4 text-[0.9375rem]">
          <dt className="text-muted-foreground">Payment ID</dt>
          <dd className="font-mono text-[0.8125rem] break-all">{payment.id}</dd>
        </dl>
      )}
    </div>
  );
}

/** Fills the whole screen on phones. On larger screens it is a card of the same shape in the middle. */
function Frame({ header, summary, children }: { header: ReactNode; summary?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid min-h-dvh sm:place-items-center sm:py-8">
      <main className="flex w-full flex-col bg-card sm:min-h-[46rem] sm:w-[26rem] sm:overflow-hidden sm:rounded-[1.25rem] sm:border">
        <header className="bg-sidebar px-6 pt-6 pb-7.5 text-sidebar-strong">
          <div className="flex min-h-7 items-center justify-between gap-3">
            {header}
            <TestModeLabel />
          </div>
          {summary}
        </header>
        <div className="flex flex-1 flex-col px-6 pt-7">{children}</div>
        <footer className="flex items-center justify-center gap-1 px-3 py-3 text-[0.8125rem] sm:text-sm text-muted-foreground">
          Simulated by PayFlow. No real money moves.
          <ThemeMenu className="size-8" />
        </footer>
      </main>
    </div>
  );
}
