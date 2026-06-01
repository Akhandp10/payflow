import type { Refund } from '../api/types';
import { PageHeader, ShortId, When } from '../components/details';
import { PagedTable, type Column } from '../components/Table';
import { StatusBadge } from '../components/ui';
import { formatPaise } from '../lib/money';

const COLUMNS: Column<Refund>[] = [
  { label: 'Refund', cell: (r) => <ShortId id={r.id} /> },
  { label: 'Payment', cell: (r) => <ShortId id={r.paymentId} /> },
  { label: 'Amount', alignRight: true, cell: (r) => <span className="tabular-nums">{formatPaise(r.amount)}</span> },
  { label: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  { label: 'Created', cell: (r) => <When time={r.createdAt} /> },
];

export function RefundsPage() {
  return (
    <>
      <PageHeader title="Refunds" />
      <PagedTable
        path="/dashboard/refunds"
        columns={COLUMNS}
        empty="No refunds yet. You can refund a payment from the Payments page."
      />
    </>
  );
}
