import { useState, type FormEvent } from 'react';
import type { Order } from '../api/types';
import { PageHeader, ShortId, When } from '../components/details';
import { Dialog } from '../components/Dialog';
import { PagedTable, type Column } from '../components/Table';
import { Button, CopyButton, ErrorNote, Field, StatusBadge } from '../components/ui';
import { IdempotencyKey } from '../lib/idempotencyKey';
import { formatPaise, parseRupees } from '../lib/money';
import { sendOnce } from '../lib/sendOnce';
import { useSubmit } from '../lib/useSubmit';

const checkoutLink = (order: Order) => `${window.location.origin}/pay/${order.checkoutToken}`;

const COLUMNS: Column<Order>[] = [
  { label: 'Order', cell: (o) => <ShortId id={o.id} /> },
  { label: 'Receipt', cell: (o) => <span className="break-words">{o.receipt ?? '–'}</span> },
  { label: 'Amount', alignRight: true, cell: (o) => <span className="tabular-nums">{formatPaise(o.amount)}</span> },
  { label: 'Status', cell: (o) => <StatusBadge status={o.status} /> },
  { label: 'Created', cell: (o) => <When time={o.createdAt} /> },
  { label: '', alignRight: true, cell: (o) => o.status === 'CREATED' && <OpenCheckout order={o} /> },
];

function OpenCheckout({ order }: { order: Order }) {
  return (
    <a
      href={checkoutLink(order)}
      target="_blank"
      rel="noreferrer"
      className="font-medium whitespace-nowrap text-brand-700 underline-offset-4 hover:underline"
    >
      Open checkout
    </a>
  );
}

export function OrdersPage() {
  const [creating, setCreating] = useState(false);
  const [version, setVersion] = useState(0);
  return (
    <>
      <PageHeader title="Orders">
        <Button onClick={() => setCreating(true)}>Create order</Button>
      </PageHeader>
      <PagedTable
        path="/dashboard/orders"
        columns={COLUMNS}
        version={version}
        empty="No orders yet. Create one to get a checkout link."
      />
      {creating && (
        <CreateOrder onCreated={() => setVersion((v) => v + 1)} onClose={() => setCreating(false)} />
      )}
    </>
  );
}

function CreateOrder({ onCreated, onClose }: { onCreated: () => void; onClose: () => void }) {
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
      onCreated();
    });
  }

  if (created) {
    return (
      <Dialog title="Order created" onClose={onClose}>
        <p className="text-sm">Send this link to your customer. It works for 30 minutes.</p>
        <p className="my-3 rounded-md bg-stone-100 p-3 font-mono text-xs break-all">{checkoutLink(created)}</p>
        <div className="flex flex-wrap items-center gap-3">
          <CopyButton text={checkoutLink(created)} label="Copy link" />
          <OpenCheckout order={created} />
          <Button look="secondary" className="ml-auto" onClick={onClose}>
            Done
          </Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Create order" onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
        <Field label="Amount in rupees" name="amount" inputMode="decimal" autoComplete="off" error={amountError} />
        <Field
          label="Receipt (optional)"
          name="receipt"
          autoComplete="off"
          maxLength={100}
          hint="Your own reference, such as an invoice number"
        />
        <div className="flex justify-end gap-3">
          <Button look="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Create order
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
