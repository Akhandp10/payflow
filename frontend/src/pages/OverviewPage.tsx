import { CreditCard } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Balance, Overview, Page, Payment } from '@/api/types';
import { AccountMenu } from '@/components/AppShell';
import { EmptyState, LINK, LoadFailed, Money, PageHeader, Panel } from '@/components/basics';
import { DataTable, TableSkeleton } from '@/components/DataTable';
import { NeedsAttention } from '@/components/NeedsAttention';
import { Segmented } from '@/components/Segmented';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useRead } from '@/lib/query';
import { lastDays, timeZone } from '@/lib/time';
import { PAYMENT_COLUMNS } from './paymentColumns';

// The chart library is large, so it loads only on this page
const VolumeChart = lazy(() => import('@/components/VolumeChart'));

const PERIODS = [
  { value: 7, name: '7 days' },
  { value: 30, name: '30 days' },
];

export function OverviewPage() {
  const [days, setDays] = useState(7);
  const range = new URLSearchParams({ ...lastDays(days), zone: timeZone() });
  const overview = useRead<Overview>(`/dashboard/overview?${range}`);
  const { data } = overview;

  return (
    <>
      <PageHeader title="Overview">
        <AccountMenu />
      </PageHeader>
      <Figures overview={data} failed={overview.isError && !data} days={days} />
      <div className="mt-block grid gap-block xl:grid-cols-[1fr_24.375rem]">
        <Panel className="p-5.5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg">Successful payments</h2>
            <Segmented label="Period" options={PERIODS} value={days} onChange={setDays} />
          </div>
          {!data && overview.error ? (
            <LoadFailed error={overview.error} onRetry={overview.refetch} />
          ) : (
            <Suspense fallback={<Skeleton className="h-72 w-full" />}>
              {data ? <VolumeChart days={data.days} /> : <Skeleton className="h-72 w-full" />}
            </Suspense>
          )}
        </Panel>
        <NeedsAttention />
      </div>
      <RecentPayments />
    </>
  );
}

function Figures({ overview, failed, days }: { overview: Overview | undefined; failed: boolean; days: number }) {
  const balance = useRead<Balance>('/dashboard/balance');
  const period = `Last ${days} days`;
  const finished = overview ? overview.succeeded + overview.failed : 0;
  return (
    <dl className="grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-2 xl:grid-cols-4">
      <Figure name="Payment volume" note={period} failed={failed}>
        {overview && <Money paise={overview.volume} />}
      </Figure>
      {/* Payments that are still processing are left out, because nobody knows yet how they will end */}
      <Figure
        name="Success rate"
        note={finished === 0 ? 'No finished payments' : `${overview?.succeeded} of ${finished} completed`}
        failed={failed}
      >
        {overview && (finished === 0 ? '–' : `${((overview.succeeded / finished) * 100).toFixed(1)}%`)}
      </Figure>
      <Figure name="Refunded" note={period} failed={failed}>
        {overview && <Money paise={overview.refunded} />}
      </Figure>
      <Figure
        name="Available balance"
        note={
          balance.data && balance.data.balance < 0
            ? 'Below zero because the 2% fee is not returned when a payment is refunded'
            : 'After fees and refunds'
        }
        failed={balance.isError && !balance.data}
        accent
      >
        {balance.data && <Money paise={balance.data.balance} />}
      </Figure>
    </dl>
  );
}

interface FigureProps {
  name: string;
  note: string;
  failed: boolean;
  accent?: boolean;
  children: ReactNode;
}

function Figure({ name, note, failed, accent = false, children }: FigureProps) {
  return (
    <div className="min-w-0 bg-card px-5.5 py-4.5">
      <dt className="text-[0.9375rem] text-muted-foreground">{name}</dt>
      <dd className="mt-0.5 text-figure font-bold tracking-tight">
        {children ? <span className={accent ? 'text-primary' : undefined}>{children}</span> : (failed ? <span className="text-base font-medium">Not available</span> : <Skeleton className="my-1.5 h-6 w-32" />)}
      </dd>
      <dd className="mt-0.5 text-sm text-muted-foreground">{note}</dd>
    </div>
  );
}

function RecentPayments() {
  const { data, error, refetch } = useRead<Page<Payment>>('/dashboard/payments?page=0&size=5');
  return (
    <Panel
      title="Recent payments"
      className="mt-block"
      action={
        <Link to="/orders" className={LINK}>
          View all orders
        </Link>
      }
    >
      {data ? (
        data.items.length > 0 ? (
          <DataTable label="Recent payments" rows={data.items} columns={PAYMENT_COLUMNS} />
        ) : (
          <EmptyState icon={CreditCard} title="No payments yet">
            <p className="mb-3">Create an order and open its checkout link to make the first one.</p>
            <Button asChild>
              <Link to="/orders?create=1">Create order</Link>
            </Button>
          </EmptyState>
        )
      ) : error ? (
        <LoadFailed error={error} onRetry={refetch} />
      ) : (
        <TableSkeleton rows={5} />
      )}
    </Panel>
  );
}
