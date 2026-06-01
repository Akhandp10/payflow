/** What happened to an order or a payment: used on both detail pages. */
import { Check, CircleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from 'cn';
import type { EntryRow, Payment, Refund, TimelineEvent, TimelineRow } from '@/api/types';
import { formatPaise } from '@/lib/money';
import { formatDateTime, formatTime, toDay } from '@/lib/time';
import { CopyButton, Money, Panel } from './basics';
import { DataTable, type Columns } from './DataTable';

const QUIET = 'bg-input';
const GOOD = 'bg-primary';
const BAD = 'bg-error';

const EVENTS: Record<TimelineEvent, { title: string; dot: string; text: (row: TimelineRow, receipt: string | null) => string }> = {
  ORDER_CREATED: { title: 'Order created', dot: QUIET, text: (_, receipt) => (receipt ? `Receipt ${receipt}` : 'No receipt was added') },
  ORDER_EXPIRED: { title: 'Order expired', dot: BAD, text: () => 'Nobody paid it in time' },
  PAYMENT_STARTED: { title: 'Payment started', dot: QUIET, text: () => 'Sent to the test bank' },
  PAYMENT_SUCCEEDED: { title: 'Payment succeeded', dot: GOOD, text: () => 'Confirmed by the test bank' },
  PAYMENT_FAILED: { title: 'Payment declined', dot: BAD, text: () => 'Rejected by the test bank' },
  REFUND_STARTED: { title: 'Refund started', dot: QUIET, text: (r) => `${formatPaise(r.amount)}, the bank has not answered yet` },
  REFUND_SUCCEEDED: { title: 'Refund completed', dot: 'bg-refund', text: (r) => `${formatPaise(r.amount)} returned to the customer` },
  REFUND_FAILED: { title: 'Refund declined', dot: BAD, text: (r) => `${formatPaise(r.amount)}, no money was moved` },
  WEBHOOK_SENT: { title: 'Webhook sent', dot: GOOD, text: (r) => `${r.detail}, accepted by Hookline` },
};

interface TimelineProps {
  rows: TimelineRow[];
  refunds: Refund[];
  receipt: string | null;
  /** The payment's result is not known yet. */
  waiting: boolean;
}

/** Newest first. */
export function Timeline({ rows, refunds, receipt, waiting }: TimelineProps) {
  const pending = refunds.some((r) => r.status === 'PENDING');
  // The start of a refund is only interesting while its result is missing
  const shown = rows.filter((r) => pending || r.event !== 'REFUND_STARTED').toReversed();
  const oneDay = new Set(shown.map((r) => toDay(new Date(r.at)))).size === 1;
  return (
    <Panel className="p-5.5 sm:p-6">
      <h2 className="text-lg">Timeline</h2>
      <ol className="mt-4">
        {waiting && (
          <Step dot="bg-warning" title="Waiting for the bank" text="This page updates by itself" time="" status />
        )}
        {shown.map((row, i) => {
          const { title, dot, text } = EVENTS[row.event];
          return (
            <Step
              key={i}
              dot={dot}
              title={title}
              text={text(row, receipt)}
              time={oneDay ? formatTime(row.at) : formatDateTime(row.at)}
              iso={row.at}
            />
          );
        })}
      </ol>
    </Panel>
  );
}

interface StepProps {
  dot: string;
  title: string;
  text: string;
  time: string;
  iso?: string;
  status?: boolean;
}

function Step({ dot, title, text, time, iso, status = false }: StepProps) {
  return (
    <li role={status ? 'status' : undefined} className="group relative flex gap-4 pb-5 last:pb-0">
      <span className="absolute top-4 bottom-0 left-[5px] w-0.5 bg-border group-last:hidden" />
      <span className={cn('relative mt-1.5 size-3 shrink-0 rounded-full', dot)} />
      <div className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
        <div className="min-w-0">
          <p className="font-semibold">{title}</p>
          <p className="text-[0.9375rem] break-words text-muted-foreground">{text}</p>
        </div>
        {iso && (
          <time dateTime={iso} className="text-[0.9375rem] whitespace-nowrap text-muted-foreground">
            {time}
          </time>
        )}
      </div>
    </li>
  );
}

interface WhatYouReceiveProps {
  /** The successful payment, if there is one. */
  payment: Payment | undefined;
  idName: string;
  id: string;
}

export function WhatYouReceive({ payment, idName, id }: WhatYouReceiveProps) {
  const net = payment ? payment.amount - payment.fee - payment.refunded : 0;
  return (
    <Panel className="flex flex-col p-5.5 sm:p-6">
      <h2 className="text-lg">What you receive</h2>
      {payment ? (
        <>
          <dl className="mt-3 grid gap-2 text-[0.9375rem]">
            <Line name="Customer paid">
              <Money paise={payment.amount} />
            </Line>
            <Line name="PayFlow fee (2%)">
              <Money paise={-payment.fee} />
            </Line>
            {payment.refunded > 0 && (
              <Line name="Refunded">
                <Money paise={-payment.refunded} />
              </Line>
            )}
            <div className="mt-1 flex justify-between gap-4 border-t pt-3.5 text-lg font-semibold">
              <dt>Net</dt>
              <dd>
                <Money paise={net} className={net < 0 ? 'text-error' : undefined} />
              </dd>
            </div>
          </dl>
          {payment.refunded > 0 && (
            <p className="mt-3 text-[0.9375rem] text-muted-foreground">The 2% fee isn’t returned when a payment is refunded.</p>
          )}
        </>
      ) : (
        <p className="mt-3 text-[0.9375rem] text-muted-foreground">Nothing yet. The amounts appear after a successful payment.</p>
      )}
      <div className="mt-auto pt-6">
        <div className="border-t pt-4">
          <p className="text-[0.9375rem] text-muted-foreground">{idName}</p>
          <div className="mt-1 flex items-center justify-between gap-4">
            <p className="font-mono text-[0.8125rem] leading-5 break-all">{id}</p>
            <CopyButton text={id} label="Copy" icon={false} size="lg" />
          </div>
        </div>
      </div>
    </Panel>
  );
}

function Line({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="flex justify-between gap-4">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

const ACCOUNTS: Record<EntryRow['account'], string> = {
  BANK_CLEARING: 'Bank clearing',
  MERCHANT_PAYABLE: 'Merchant payable',
  FEE_REVENUE: 'Fee revenue',
};

function reason({ type, account }: EntryRow): string {
  if (type === 'REFUND') return 'Refund';
  return account === 'FEE_REVENUE' ? 'Payment fee' : 'Payment';
}

const LEDGER_COLUMNS: Columns<EntryRow> = [
  { id: 'account', header: 'Account', cell: ({ row }) => <span className="font-medium">{ACCOUNTS[row.original.account]}</span> },
  { id: 'reason', header: 'Reason', cell: ({ row }) => reason(row.original) },
  {
    id: 'debit',
    header: 'Debit',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (e.direction === 'DEBIT' ? <Money paise={e.amount} /> : null),
  },
  {
    id: 'credit',
    header: 'Credit',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (e.direction === 'CREDIT' ? <Money paise={e.amount} /> : null),
  },
];

export function LedgerEntries({ entries, waiting }: { entries: EntryRow[]; waiting: boolean }) {
  const total = (direction: EntryRow['direction']) =>
    entries.filter((e) => e.direction === direction).reduce((sum, e) => sum + e.amount, 0);
  const debit = total('DEBIT');
  const credit = total('CREDIT');
  const balanced = debit === credit;
  return (
    <Panel title="Ledger entries">
      {entries.length > 0 ? (
        <DataTable
          label="Ledger entries"
          rows={entries}
          columns={LEDGER_COLUMNS}
          totals={[
            'Total',
            <span key="check" className={cn('inline-flex items-center gap-1.5', !balanced && 'text-error')}>
              {balanced ? <Check className="size-4" aria-hidden="true" /> : <CircleAlert className="size-4" aria-hidden="true" />}
              {balanced ? 'Balanced' : 'Not balanced'}
            </span>,
            <Money key="debit" paise={debit} />,
            <Money key="credit" paise={credit} />,
          ]}
        />
      ) : (
        <p className="px-5 py-6 text-[0.9375rem] text-muted-foreground">
          {waiting ? 'Entries are written when the bank has answered.' : 'No money was moved, so there are no entries.'}
        </p>
      )}
    </Panel>
  );
}
