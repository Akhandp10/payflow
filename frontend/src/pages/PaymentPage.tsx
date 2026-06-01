import { Link, useParams } from 'react-router';
import type { PaymentDetail } from '@/api/types';
import { LINK, LoadFailed, Loading, Panel, shownStatus, StatusBadge } from '@/components/basics';
import { BackLink, DetailHeader } from '@/components/DetailHeader';
import { RefundButton } from '@/components/RefundButton';
import { LedgerEntries, Timeline, WhatYouReceive } from '@/components/story';
import { useRead } from '@/lib/query';
import { formatDateTime } from '@/lib/time';

export function PaymentPage() {
  const { id = '' } = useParams();
  const { data, error, refetch } = useRead<PaymentDetail>(`/dashboard/payments/${encodeURIComponent(id)}/detail`, {
    // The result of an unfinished payment or refund appears by itself
    pollEvery: (d) =>
      d && (d.payment.status === 'PROCESSING' || d.refunds.some((r) => r.status === 'PENDING')) ? 3000 : false,
  });

  if (!data || data.payment.id !== id) {
    return (
      <>
        <BackLink to="/payments">Payments</BackLink>
        <Panel>{error ? <LoadFailed error={error} onRetry={refetch} /> : <Loading />}</Panel>
      </>
    );
  }
  const { payment, timeline, ledger, refunds, webhooks } = data;
  const waiting = payment.status === 'PROCESSING';
  const succeeded = payment.status === 'SUCCEEDED';

  return (
    <>
      <BackLink to="/payments">Payments</BackLink>
      <DetailHeader
        amount={payment.amount}
        status={shownStatus(payment)}
        description={
          <>
            Payment pay_{payment.id.slice(0, 8)} for{' '}
            <Link to={`/orders/${payment.orderId}`} className={LINK}>
              order {payment.orderId.slice(0, 8)}
            </Link>
            , started {formatDateTime(payment.createdAt)}
          </>
        }
      >
        {succeeded && <RefundButton payment={payment} refunds={refunds} />}
      </DetailHeader>
      <div className="grid gap-block xl:grid-cols-[1fr_25.625rem]">
        <Timeline rows={timeline} refunds={refunds} receipt={payment.receipt} waiting={waiting} />
        <WhatYouReceive payment={succeeded ? payment : undefined} idName="Full payment ID" id={payment.id} />
      </div>
      <div className="mt-block grid gap-block">
        <LedgerEntries entries={ledger} waiting={waiting} />
        <Panel title="Webhook events">
          {webhooks.length > 0 ? (
            <ul className="divide-y divide-row-border text-[0.9375rem]">
              {webhooks.map((w) => (
                <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  {w.type}
                  <StatusBadge status={w.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-[0.9375rem] text-muted-foreground">Events are created when the payment is finished.</p>
          )}
          <p className="border-t bg-surface-head px-5 py-3 text-sm text-muted-foreground">
            “Sent” means the webhook service accepted the event. It does not mean your server has received it.
          </p>
        </Panel>
      </div>
    </>
  );
}
