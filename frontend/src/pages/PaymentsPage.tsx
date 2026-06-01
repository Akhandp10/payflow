import { CreditCard, Download } from 'lucide-react';
import type { Payment } from '@/api/types';
import { BusyButton, Notice, PageHeader } from '@/components/basics';
import { PagedTable } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { download } from '@/lib/download';
import { timeZone } from '@/lib/time';
import { useListFilters, type StatusOption } from '@/lib/useListFilters';
import { useSubmit } from '@/lib/useSubmit';
import { PAYMENT_COLUMNS_WITH_RECEIPT } from './paymentColumns';

const STATUSES: StatusOption[] = [
  { value: 'SUCCEEDED', name: 'Succeeded' },
  { value: 'FAILED', name: 'Declined' },
  { value: 'PROCESSING', name: 'Processing' },
];

export function PaymentsPage() {
  const filters = useListFilters(STATUSES);
  const csv = useSubmit();
  const exportCsv = () => {
    const query = new URLSearchParams(filters.query);
    query.set('zone', timeZone());
    return csv.submit(() => download(`/dashboard/payments/export?${query}`, 'payflow-payments.csv'));
  };
  return (
    <>
      <PageHeader title="Payments">
        <BusyButton variant="outline" size="lg" busy={csv.busy} onClick={exportCsv}>
          {!csv.busy && <Download aria-hidden="true" />}
          Export CSV
        </BusyButton>
      </PageHeader>
      {csv.error && (
        <Notice kind="error" className="mb-3">
          {csv.error.message}
        </Notice>
      )}
      <PagedTable<Payment>
        label="Payments"
        path="/dashboard/payments"
        filters={filters}
        columns={PAYMENT_COLUMNS_WITH_RECEIPT}
        toolbar={<Filters filters={filters} search="Search payment ID or receipt" />}
        empty={{ icon: CreditCard, title: 'No payments yet', text: 'They appear here when a customer pays an order.' }}
      />
    </>
  );
}
