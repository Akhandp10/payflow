import { Undo2 } from 'lucide-react';
import { Link } from 'react-router';
import type { Refund } from '@/api/types';
import { Money, PageHeader, ShortId, StatusBadge, When } from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { useListFilters } from '@/lib/useListFilters';

const COLUMNS: Columns<Refund> = [
  { id: 'refund', header: 'Refund', cell: ({ row }) => <ShortId id={row.original.id} /> },
  {
    id: 'payment',
    header: 'Payment',
    cell: ({ row: { original: r } }) => (
      <Link to={`/payments/${r.paymentId}`} className="rounded-sm text-primary underline-offset-4 hover:underline">
        <ShortId id={r.paymentId} />
      </Link>
    ),
  },
  { id: 'receipt', header: 'Receipt', cell: ({ row }) => <span className="break-words">{row.original.receipt ?? '–'}</span> },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
  {
    id: 'amount',
    header: 'Amount',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.amount} className="font-medium" />,
  },
];

export function RefundsPage() {
  const filters = useListFilters();
  return (
    <>
      <PageHeader title="Refunds" description="Money returned to customers. Start a refund from a payment's page." />
      <Filters filters={filters} search="Search by receipt or ID" statuses={['SUCCEEDED', 'PENDING', 'FAILED']} />
      <PagedTable<Refund>
        label="Refunds"
        path="/dashboard/refunds"
        filters={filters}
        columns={COLUMNS}
        empty={{
          icon: Undo2,
          title: 'No refunds yet',
          text: (
            <>
              Open one of your{' '}
              <Link to="/payments" className="text-primary underline underline-offset-4">
                payments
              </Link>{' '}
              to refund it.
            </>
          ),
        }}
      />
    </>
  );
}
