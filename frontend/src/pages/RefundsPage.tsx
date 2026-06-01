import { Undo2 } from 'lucide-react';
import { Link } from 'react-router';
import type { Refund } from '@/api/types';
import { LINK, Money, PageHeader, Receipt, ShortId, StatusBadge, When } from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { useListFilters, type StatusOption } from '@/lib/useListFilters';
import { PaymentLink } from './paymentColumns';

const STATUSES: StatusOption[] = [
  { value: 'SUCCEEDED', name: 'Succeeded' },
  { value: 'PENDING', name: 'Pending' },
  { value: 'FAILED', name: 'Declined' },
];

const COLUMNS: Columns<Refund> = [
  { id: 'refund', header: 'Refund', cell: ({ row }) => <ShortId id={row.original.id} /> },
  { id: 'payment', header: 'Payment', cell: ({ row }) => <PaymentLink id={row.original.paymentId} /> },
  { id: 'receipt', header: 'Receipt', cell: ({ row }) => <Receipt receipt={row.original.receipt} /> },
  {
    id: 'amount',
    header: 'Amount',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.amount} className="font-semibold" />,
  },
  {
    id: 'status',
    header: 'Status',
    cell: ({ row: { original: r } }) => <StatusBadge status={r.status === 'FAILED' ? 'DECLINED' : r.status} />,
  },
  { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
];

export function RefundsPage() {
  const filters = useListFilters(STATUSES);
  return (
    <>
      <PageHeader title="Refunds" />
      <PagedTable<Refund>
        label="Refunds"
        path="/dashboard/refunds"
        filters={filters}
        columns={COLUMNS}
        toolbar={<Filters filters={filters} search="Search refund ID, payment ID or receipt" />}
        empty={{
          icon: Undo2,
          title: 'No refunds yet',
          text: (
            <>
              Open one of your{' '}
              <Link to="/payments" className={LINK}>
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
