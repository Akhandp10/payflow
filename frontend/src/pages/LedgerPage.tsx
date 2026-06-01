import { BookText } from 'lucide-react';
import { Link } from 'react-router';
import type { LedgerRow } from '@/api/types';
import { Money, PageHeader, ShortId, When } from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { useListFilters } from '@/lib/useListFilters';

const TYPES: Record<LedgerRow['type'], string> = {
  PAYMENT: 'Payment, after the 2% fee',
  REFUND: 'Refund',
  REVERSAL: 'Correction',
};

const COLUMNS: Columns<LedgerRow> = [
  { id: 'created', header: 'Date', cell: ({ row }) => <When time={row.original.createdAt} /> },
  { id: 'type', header: 'Entry', cell: ({ row }) => TYPES[row.original.type] },
  {
    id: 'payment',
    header: 'Payment',
    cell: ({ row: { original: e } }) =>
      e.paymentId ? (
        <Link to={`/payments/${e.paymentId}`} className="rounded-sm text-primary underline-offset-4 hover:underline">
          <ShortId id={e.paymentId} />
        </Link>
      ) : (
        '–'
      ),
  },
  {
    id: 'change',
    header: 'Change',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (
      <span className={e.change > 0 ? 'text-good' : undefined}>
        {e.change > 0 && '+'}
        <Money paise={e.change} />
      </span>
    ),
  },
  {
    id: 'balance',
    header: 'Balance after',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.balanceAfter} className="font-medium" />,
  },
];

export function LedgerPage() {
  const filters = useListFilters();
  return (
    <>
      <PageHeader title="Ledger" description="Every change of your balance. Entries are never edited or deleted." />
      <Filters filters={filters} />
      <PagedTable<LedgerRow>
        label="Ledger"
        path="/dashboard/ledger"
        filters={filters}
        columns={COLUMNS}
        empty={{ icon: BookText, title: 'No entries yet', text: 'The first successful payment creates the first entry.' }}
      />
    </>
  );
}
