import { ArrowDownLeft } from 'lucide-react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import type { Balance, Overview, Page, Payment } from '@/api/types';
import { EmptyState, LoadFailed, Money, PageHeader, Panel } from '@/components/basics';
import { DataTable, TableSkeleton } from '@/components/DataTable';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { useRead } from '@/lib/query';
import { lastDays, timeZone } from '@/lib/time';
import { PAYMENT_COLUMNS } from './paymentColumns';

// The chart library is large, so it loads only on this page
const VolumeChart = lazy(() => import('@/components/VolumeChart'));

const DAYS = [7, 30, 90];

export function OverviewPage() {
  const [days, setDays] = useState(30);
  const range = new URLSearchParams({ ...lastDays(days), zone: timeZone() });
  const overview = useRead<Overview>(`/dashboard/overview?${range}`);
  const balance = useRead<Balance>('/dashboard/balance');
  const { data } = overview;

  return (
    <>
      <PageHeader title="Overview">
        <NativeSelect aria-label="Period" className="bg-card" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {DAYS.map((n) => (
            <NativeSelectOption key={n} value={n}>
              Last {n} days
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </PageHeader>

      {!data && overview.error ? (
        <Panel>
          <LoadFailed error={overview.error} onRetry={overview.refetch} />
        </Panel>
      ) : (
        <Panel title="Payment volume">
          <dl className="grid grid-cols-2 gap-px border-b bg-border lg:grid-cols-4">
            <Figure name="Volume" note={data && `${count(data.succeeded, 'payment')}, before fees`}>
              {data && <Money paise={data.volume} />}
            </Figure>
            <Figure name="Success rate" note={data && `${count(data.failed, 'payment')} failed`}>
              {data && successRate(data)}
            </Figure>
            <Figure name="Refunds" note={data && count(data.refunds, 'refund')}>
              {data && <Money paise={data.refunded} />}
            </Figure>
            <Figure
              name="Balance now"
              note={
                balance.data &&
                (balance.data.balance < 0
                  ? 'Below zero because the 2% fee is not returned when a payment is refunded'
                  : 'After fees and refunds')
              }
            >
              {balance.data ? <Money paise={balance.data.balance} /> : balance.error && 'Not available'}
            </Figure>
          </dl>
          <div className="p-4">
            <Suspense fallback={<Skeleton className="h-64 w-full" />}>
              {data ? <VolumeChart days={data.days} /> : <Skeleton className="h-64 w-full" />}
            </Suspense>
          </div>
        </Panel>
      )}
      <RecentPayments />
    </>
  );
}

function Figure({ name, note, children }: { name: string; note?: string; children: ReactNode }) {
  return (
    <div className="min-w-0 bg-card px-4 py-3">
      <dt className="text-sm text-muted-foreground">{name}</dt>
      <dd className="mt-0.5 text-lg font-semibold tracking-tight sm:text-figure">
        {children || <Skeleton className="my-1 h-6 w-24" />}
      </dd>
      <dd className="text-xs text-muted-foreground">{note ?? '\u00a0'}</dd>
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
        <Button variant="link" className="px-0" asChild>
          <Link to="/payments">View all</Link>
        </Button>
      }
    >
      {data ? (
        data.items.length > 0 ? (
          <DataTable label="Recent payments" rows={data.items} columns={PAYMENT_COLUMNS} />
        ) : (
          <EmptyState icon={ArrowDownLeft} title="No payments yet">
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

const count = (n: number, word: string) => `${n.toLocaleString('en-IN')} ${word}${n === 1 ? '' : 's'}`;

/** Payments that are still processing are not counted, because nobody knows yet how they will end. */
function successRate({ succeeded, failed }: Overview): string {
  const finished = succeeded + failed;
  return finished === 0 ? '–' : `${((succeeded / finished) * 100).toFixed(1)}%`;
}
