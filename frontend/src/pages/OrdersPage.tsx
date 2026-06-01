import { ReceiptText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Order } from '@/api/types';
import {
  BusyButton,
  Field,
  LINK,
  Money,
  Notice,
  PageHeader,
  Receipt,
  ShortId,
  shownStatus,
  StatusBadge,
  When,
} from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
import { checkoutLink, CopyCheckoutLink, OpenCheckout } from '@/components/OpenCheckout';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { IdempotencyKey } from '@/lib/idempotencyKey';
import { parseRupees } from '@/lib/money';
import { refreshDashboard } from '@/lib/query';
import { sendOnce } from '@/lib/sendOnce';
import { useListFilters, type StatusOption } from '@/lib/useListFilters';
import { useSubmit } from '@/lib/useSubmit';

/** "Paid" and "Refunded" do not overlap, so every filter matches the badges in its list. */
const STATUSES: StatusOption[] = [
  { value: 'PAID', name: 'Paid', query: { status: 'PAID', refunded: 'false' } },
  { value: 'REFUNDED', name: 'Refunded', query: { refunded: 'true' } },
  { value: 'CREATED', name: 'Created' },
  { value: 'EXPIRED', name: 'Expired' },
];

const COLUMNS: Columns<Order> = [
  {
    id: 'order',
    header: 'Order',
    cell: ({ row }) => (
      <Link to={`/orders/${row.original.id}`} className={LINK}>
        <ShortId id={row.original.id} />
      </Link>
    ),
  },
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
    cell: ({ row: { original: o } }) => <StatusBadge status={shownStatus({ ...o, refunded: o.refunded ?? 0 })} />,
  },
  { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
];

export function OrdersPage() {
  const filters = useListFilters(STATUSES);
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.has('create'));
  return (
    <>
      <PageHeader title="Orders">
        <Button size="lg" onClick={() => setCreating(true)}>
          Create order
        </Button>
      </PageHeader>
      <PagedTable<Order>
        label="Orders"
        path="/dashboard/orders"
        filters={filters}
        columns={COLUMNS}
        toolbar={<Filters filters={filters} search="Search order ID or receipt" />}
        empty={{ icon: ReceiptText, title: 'No orders yet', text: 'Create one to get a checkout link.' }}
      />
      {creating && <CreateOrder onClose={() => setCreating(false)} />}
    </>
  );
}

function CreateOrder({ onClose }: { onClose: () => void }) {
  const [key] = useState(() => new IdempotencyKey());
  const [amountError, setAmountError] = useState<string>();
  const [created, setCreated] = useState<Order>();
  const { busy, error, submit } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const amount = parseRupees(String(form.get('amount')));
    setAmountError(amount.error);
    if (amount.paise === undefined) return;
    const receipt = String(form.get('receipt')).trim() || null;
    void submit(async () => {
      setCreated(await sendOnce<Order>(key, '/dashboard/orders', { amount: amount.paise, receipt }));
      void refreshDashboard();
    });
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>Order created</DialogTitle>
              <DialogDescription>Send this link to your customer. It works for 30 minutes.</DialogDescription>
            </DialogHeader>
            <p className="rounded-md bg-muted p-3 font-mono text-xs break-all">{checkoutLink(created)}</p>
            <div className="flex flex-wrap items-center gap-3">
              <CopyCheckoutLink order={created} />
              <OpenCheckout order={created} />
            </div>
            <DialogFooter>
              <Button onClick={onClose}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Create order</DialogTitle>
              <DialogDescription>You get a checkout link for your customer.</DialogDescription>
            </DialogHeader>
            {error && <Notice kind="error">{error.message}</Notice>}
            <Field label="Amount in rupees" name="amount" inputMode="decimal" autoComplete="off" error={amountError} />
            <Field
              label="Receipt (optional)"
              name="receipt"
              autoComplete="off"
              maxLength={100}
              hint="Your own reference, such as an invoice number"
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <BusyButton type="submit" busy={busy}>
                Create order
              </BusyButton>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
