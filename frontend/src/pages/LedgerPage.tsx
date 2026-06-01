import { BookText } from 'lucide-react';
import type { LedgerRow } from '@/api/types';
import { Money, PageHeader, When } from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { useListFilters } from '@/lib/useListFilters';
import { PaymentLink } from './paymentColumns';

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
      e.paymentId ? <PaymentLink id={e.paymentId} /> : '–',
  },
  {
    id: 'change',
    header: 'Change',
    meta: { alignRight: true },
    cell: ({ row: { original: e } }) => (
      <span className={e.change > 0 ? 'text-success' : undefined}>
        {e.change > 0 && '+'}
        <Money paise={e.change} />
      </span>
    ),
  },
  {
    id: 'balance',
    header: 'Balance after',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.balanceAfter} className="font-semibold" />,
  },
];

export function LedgerPage() {
  const filters = useListFilters();
  return (
    <>
      <PageHeader title="Ledger" />
      <PagedTable<LedgerRow>
        label="Ledger"
        path="/dashboard/ledger"
        filters={filters}
        columns={COLUMNS}
        toolbar={
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[0.9375rem] text-muted-foreground">
              Every change of your balance. Entries are never edited or deleted.
            </p>
            <Filters filters={filters} />
          </div>
        }
        empty={{ icon: BookText, title: 'No entries yet', text: 'The first successful payment creates the first entry.' }}
      />
    </>
  );
}
