import { Link } from 'react-router';
import type { Payment } from '@/api/types';
import { Money, ShortId, StatusBadge, When } from '@/components/basics';
import type { Columns } from '@/components/DataTable';

export const PAYMENT_COLUMNS: Columns<Payment> = [
  {
    id: 'payment',
    header: 'Payment',
    cell: ({ row: { original: p } }) => (
      <Link to={`/payments/${p.id}`} className="rounded-sm text-primary underline-offset-4 hover:underline">
        <ShortId id={p.id} />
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
    cell: ({ row: { original: p } }) => (
      <>
        <Money paise={p.amount} className="font-medium" />
        {p.refunded > 0 && (
          <p className="text-xs text-muted-foreground">
            <Money paise={p.refunded} /> refunded
          </p>
        )}
      </>
    ),
  },
];
