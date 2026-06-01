import { useParams } from 'react-router';
import type { OrderDetail } from '@/api/types';
import { LoadFailed, Loading, Panel, shownStatus } from '@/components/basics';
import { BackLink, DetailHeader } from '@/components/DetailHeader';
import { CopyCheckoutLink, OpenCheckout } from '@/components/OpenCheckout';
import { RefundButton } from '@/components/RefundButton';
import { LedgerEntries, Timeline, WhatYouReceive } from '@/components/story';
import { useRead } from '@/lib/query';
import { formatDateTime } from '@/lib/time';

const isWaiting = (d: OrderDetail) => d.payments.some((p) => p.status === 'PROCESSING');

export function OrderPage() {
  const { id = '' } = useParams();
  const { data, error, refetch } = useRead<OrderDetail>(`/dashboard/orders/${encodeURIComponent(id)}/detail`, {
    // The result of an unfinished payment or refund appears by itself
    pollEvery: (d) => (d && (isWaiting(d) || d.refunds.some((r) => r.status === 'PENDING')) ? 3000 : false),
  });

  if (!data || data.order.id !== id) {
    return (
      <>
        <BackLink to="/orders">Orders</BackLink>
        <Panel>{error ? <LoadFailed error={error} onRetry={refetch} /> : <Loading />}</Panel>
      </>
    );
  }
  const { order, payments, timeline, ledger, refunds } = data;
  const paid = payments.find((p) => p.status === 'SUCCEEDED');
  const waiting = isWaiting(data);

  return (
    <>
      <BackLink to="/orders">Orders</BackLink>
      <DetailHeader
        amount={order.amount}
        status={shownStatus(order)}
        description={`Order ${order.id.slice(0, 8)}, created ${formatDateTime(order.createdAt)}`}
      >
        {order.status === 'CREATED' && !waiting && (
          <>
            <CopyCheckoutLink order={order} />
            <OpenCheckout order={order} />
          </>
        )}
        {paid && <RefundButton payment={paid} refunds={refunds} />}
      </DetailHeader>
      <div className="grid gap-block xl:grid-cols-[1fr_25.625rem]">
        <Timeline rows={timeline} refunds={refunds} receipt={order.receipt} waiting={waiting} />
        <WhatYouReceive payment={paid} idName="Full order ID" id={order.id} />
      </div>
      <div className="mt-block">
        <LedgerEntries entries={ledger} waiting={waiting} />
      </div>
    </>
  );
}
