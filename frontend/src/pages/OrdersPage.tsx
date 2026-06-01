import { ExternalLink, Plus, ReceiptText } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { Order } from '@/api/types';
import { BusyButton, CopyButton, Field, Money, Notice, PageHeader, ShortId, StatusBadge, When } from '@/components/basics';
import { PagedTable, type Columns } from '@/components/DataTable';
import { Filters } from '@/components/Filters';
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
import { useListFilters } from '@/lib/useListFilters';
import { useSubmit } from '@/lib/useSubmit';

const checkoutLink = (order: Order) => `${window.location.origin}/pay/${order.checkoutToken}`;

const COLUMNS: Columns<Order> = [
  { id: 'order', header: 'Order', cell: ({ row }) => <ShortId id={row.original.id} /> },
  { id: 'receipt', header: 'Receipt', cell: ({ row }) => <span className="break-words">{row.original.receipt ?? '–'}</span> },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={row.original.status} /> },
  { id: 'created', header: 'Created', cell: ({ row }) => <When time={row.original.createdAt} /> },
  {
    id: 'amount',
    header: 'Amount',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.amount} className="font-medium" />,
  },
  {
    id: 'actions',
    header: '',
    meta: { alignRight: true },
    cell: ({ row }) => (row.original.status === 'CREATED' ? <OpenCheckout order={row.original} /> : null),
  },
];

function OpenCheckout({ order }: { order: Order }) {
  return (
    <Button variant="link" className="h-7 px-0 has-[>svg]:px-0" asChild>
      <a href={checkoutLink(order)} target="_blank" rel="noreferrer">
        Open checkout
        <ExternalLink aria-hidden="true" />
        <span className="sr-only">(new tab)</span>
      </a>
    </Button>
  );
}

export function OrdersPage() {
  const filters = useListFilters();
  const [params] = useSearchParams();
  const [creating, setCreating] = useState(params.has('create'));
  return (
    <>
      <PageHeader title="Orders" description="What you want to be paid for. Each order has its own checkout link.">
        <Button onClick={() => setCreating(true)}>
          <Plus aria-hidden="true" />
          Create order
        </Button>
      </PageHeader>
      <Filters filters={filters} search="Search by receipt or ID" statuses={['CREATED', 'PAID', 'EXPIRED']} />
      <PagedTable<Order>
        label="Orders"
        path="/dashboard/orders"
        filters={filters}
        columns={COLUMNS}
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
            <DialogFooter className="sm:justify-between">
              <div className="flex flex-wrap items-center gap-4">
                <CopyButton text={checkoutLink(created)} label="Copy link" />
                <OpenCheckout order={created} />
              </div>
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
