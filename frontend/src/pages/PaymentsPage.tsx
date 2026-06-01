import { ArrowDownLeft, Download } from 'lucide-react';
import type { Payment } from '@/api/types';
import { BusyButton, Notice, PageHeader } from '@/components/basics';
import { PagedTable } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { download } from '@/lib/download';
import { timeZone } from '@/lib/time';
import { useListFilters } from '@/lib/useListFilters';
import { useSubmit } from '@/lib/useSubmit';
import { PAYMENT_COLUMNS } from './paymentColumns';

export function PaymentsPage() {
  const filters = useListFilters();
  const csv = useSubmit();
  const exportCsv = () => {
    const query = new URLSearchParams(filters.query);
    query.set('zone', timeZone());
    return csv.submit(() => download(`/dashboard/payments/export?${query}`, 'payflow-payments.csv'));
  };
  return (
    <>
      <PageHeader title="Payments" description="Every attempt to pay one of your orders.">
        <BusyButton variant="outline" busy={csv.busy} onClick={exportCsv}>
          {!csv.busy && <Download aria-hidden="true" />}
          Export CSV
        </BusyButton>
      </PageHeader>
      {csv.error && (
        <Notice kind="error" className="mb-3">
          {csv.error.message}
        </Notice>
      )}
      <Filters filters={filters} search="Search by receipt or ID" statuses={['SUCCEEDED', 'FAILED', 'PROCESSING']} />
      <PagedTable<Payment>
        label="Payments"
        path="/dashboard/payments"
        filters={filters}
        columns={PAYMENT_COLUMNS}
        empty={{ icon: ArrowDownLeft, title: 'No payments yet', text: 'They appear here when a customer pays an order.' }}
      />
    </>
  );
}
