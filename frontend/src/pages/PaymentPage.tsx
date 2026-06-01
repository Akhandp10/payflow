import {
  ArrowDownLeft,
  ChevronLeft,
  CircleCheck,
  CircleX,
  Clock,
  ReceiptText,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router';
import type { EntryRow, PaymentDetail, TimelineEvent } from '@/api/types';
import {
  CopyButton,
  LoadFailed,
  Loading,
  Money,
  Panel,
  StatusBadge,
  TestModeLabel,
  When,
} from '@/components/basics';
import { DataTable, type Columns } from '@/components/DataTable';
import { RefundDialog } from '@/components/RefundDialog';
import { Button } from '@/components/ui/button';
import { useRead } from '@/lib/query';

const EVENTS: Record<TimelineEvent, { text: string; icon: LucideIcon; look?: string }> = {
  ORDER_CREATED: { text: 'Order created', icon: ReceiptText },
  PAYMENT_STARTED: { text: 'Payment started', icon: ArrowDownLeft },
  PAYMENT_SUCCEEDED: { text: 'Payment succeeded', icon: CircleCheck, look: 'text-good' },
  PAYMENT_FAILED: { text: 'Declined by the bank', icon: CircleX, look: 'text-bad' },
  REFUND_STARTED: { text: 'Refund started', icon: Undo2 },
  REFUND_SUCCEEDED: { text: 'Refund succeeded', icon: CircleCheck, look: 'text-good' },
  REFUND_FAILED: { text: 'Refund declined by the bank', icon: CircleX, look: 'text-bad' },
};

const ACCOUNTS: Record<EntryRow['account'], string> = {
  BANK_CLEARING: 'Bank clearing',
  MERCHANT_PAYABLE: 'Your balance',
  FEE_REVENUE: 'PayFlow fee',
};

const LEDGER_COLUMNS: Columns<EntryRow> = [
  { id: 'type', header: 'For', cell: ({ row }) => (row.original.type === 'REFUND' ? 'Refund' : 'Payment') },
  { id: 'account', header: 'Account', cell: ({ row }) => ACCOUNTS[row.original.account] },
  {
    id: 'debit',
    header: 'Debit',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (e.direction === 'DEBIT' ? <Money paise={e.amount} /> : '–'),
  },
  {
    id: 'credit',
    header: 'Credit',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (e.direction === 'CREDIT' ? <Money paise={e.amount} /> : '–'),
  },
];

export function PaymentPage() {
  const { id = '' } = useParams();
  const [refunding, setRefunding] = useState(false);
  const { data, error, refetch } = useRead<PaymentDetail>(`/dashboard/payments/${encodeURIComponent(id)}/detail`, {
    // The result of an unfinished payment or refund appears by itself
    pollEvery: (d) =>
      d && (d.payment.status === 'PROCESSING' || d.refunds.some((r) => r.status === 'PENDING')) ? 3000 : false,
  });

  if (!data || data.payment.id !== id) {
    return (
      <>
        <BackLink />
        <Panel>{error ? <LoadFailed error={error} onRetry={refetch} /> : <Loading />}</Panel>
      </>
    );
  }
  const { payment, timeline, ledger, refunds, webhooks } = data;
  const pending = refunds.filter((r) => r.status === 'PENDING').reduce((sum, r) => sum + r.amount, 0);
  const left = payment.amount - payment.refunded - pending;

  return (
    <>
      <BackLink />
      <div className="mb-block flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="money text-figure">
            <Money paise={payment.amount} />
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge status={payment.status} />
            <TestModeLabel />
          </div>
        </div>
        {payment.status === 'SUCCEEDED' && (
          <Button variant="outline" disabled={left === 0} onClick={() => setRefunding(true)}>
            <Undo2 aria-hidden="true" />
            {left === 0 ? 'Fully refunded' : 'Refund'}
          </Button>
        )}
      </div>

      <div className="grid items-start gap-block lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 gap-block">
          <Panel title="Details">
            <dl className="divide-y text-sm">
              <Detail name="Payment ID">
                <span className="font-mono text-xs break-all">{payment.id}</span>
              </Detail>
              <Detail name="Order ID">
                <Link
                  to={`/orders?q=${payment.orderId}`}
                  className="font-mono text-xs break-all text-primary underline-offset-4 hover:underline"
                >
                  {payment.orderId}
                </Link>
              </Detail>
              <Detail name="Receipt">{payment.receipt ?? '–'}</Detail>
              {payment.status === 'SUCCEEDED' && (
                <>
                  <Detail name="Fee (2%)">
                    <Money paise={payment.fee} />
                  </Detail>
                  <Detail name="Refunded">
                    <Money paise={payment.refunded} />
                  </Detail>
                  <Detail name="Added to your balance">
                    <Money paise={payment.amount - payment.fee - payment.refunded} className="font-medium" />
                  </Detail>
                </>
              )}
            </dl>
          </Panel>
          <Panel title="Ledger entries">
            {ledger.length > 0 ? (
              <DataTable label="Ledger entries" rows={ledger} columns={LEDGER_COLUMNS} />
            ) : (
              <p className="px-4 py-6 text-sm text-muted-foreground">
                {payment.status === 'PROCESSING'
                  ? 'Entries are written when the bank has answered.'
                  : 'No money was moved, so there are no entries.'}
              </p>
            )}
          </Panel>
          <Panel title="Webhook events">
            {webhooks.length > 0 ? (
              <ul className="divide-y text-sm">
                {webhooks.map((w) => (
                  <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                    <span className="font-mono text-xs">{w.type}</span>
                    <StatusBadge status={w.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-4 py-6 text-sm text-muted-foreground">Events are created when the payment is finished.</p>
            )}
            <p className="border-t px-4 py-2.5 text-xs text-muted-foreground">
              “Sent” means the webhook service accepted the event. It does not mean your server has received it.
            </p>
          </Panel>
        </div>
        <Panel title="Timeline">
          <ol className="p-4">
            {timeline.map(({ event, at, amount }, i) => {
              const { text, icon: Icon, look } = EVENTS[event];
              return (
                <li key={i} className="relative flex gap-3 pb-5 last:pb-0">
                  {i < timeline.length - 1 && <span className="absolute top-6 bottom-1 left-2 w-px bg-border" />}
                  <Icon className={`mt-0.5 size-4 shrink-0 ${look ?? 'text-muted-foreground'}`} aria-hidden="true" />
                  <div className="text-sm">
                    <p className="font-medium">
                      {text}
                      {event.startsWith('REFUND') && (
                        <>
                          , <Money paise={amount} />
                        </>
                      )}
                    </p>
                    <p className="text-muted-foreground">
                      <When time={at} />
                    </p>
                  </div>
                </li>
              );
            })}
            {payment.status === 'PROCESSING' && (
              <li className="mt-5 flex gap-3 text-sm" role="status">
                <Clock className="mt-0.5 size-4 shrink-0 text-caution" aria-hidden="true" />
                <div>
                  <p className="font-medium">Waiting for the bank</p>
                  <p className="text-muted-foreground">This page updates by itself.</p>
                </div>
              </li>
            )}
          </ol>
        </Panel>
      </div>
      <div className="mt-3">
        <CopyButton text={payment.id} label="Copy payment ID" variant="ghost" className="text-muted-foreground" />
      </div>
      {refunding && <RefundDialog payment={payment} left={left} onClose={() => setRefunding(false)} />}
    </>
  );
}

function BackLink() {
  return (
    <Link
      to="/payments"
      className="mb-3 inline-flex min-h-8 items-center gap-1 rounded-sm text-sm text-muted-foreground hover:text-foreground"
    >
      <ChevronLeft className="size-4" aria-hidden="true" />
      Payments
    </Link>
  );
}

function Detail({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 px-4 py-2.5">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  );
}
