import { useState, type FormEvent } from 'react';
import type { Payment, Refund } from '../api/types';
import { PageHeader, ShortId, When } from '../components/details';
import { Dialog } from '../components/Dialog';
import { PagedTable, type Column } from '../components/Table';
import { Button, ErrorNote, Field, Loading, LoadFailed, StatusBadge } from '../components/ui';
import { IdempotencyKey } from '../lib/idempotencyKey';
import { formatPaise, paiseToInput, parseRupees } from '../lib/money';
import { sendOnce } from '../lib/sendOnce';
import { useApi } from '../lib/useApi';
import { useSubmit } from '../lib/useSubmit';
import { useDashboard } from './DashboardLayout';

export function PaymentsPage() {
  const { refreshBalance } = useDashboard();
  const [refunding, setRefunding] = useState<Payment>();
  const columns: Column<Payment>[] = [
    { label: 'Payment', cell: (p) => <ShortId id={p.id} /> },
    { label: 'Order', cell: (p) => <ShortId id={p.orderId} /> },
    { label: 'Amount', alignRight: true, cell: (p) => <span className="tabular-nums">{formatPaise(p.amount)}</span> },
    {
      label: 'Fee',
      alignRight: true,
      // A payment that failed or is unfinished has not cost anything
      cell: (p) => <span className="tabular-nums">{p.status === 'SUCCEEDED' ? formatPaise(p.fee) : '–'}</span>,
    },
    { label: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
    { label: 'Created', cell: (p) => <When time={p.createdAt} /> },
    {
      label: '',
      alignRight: true,
      cell: (p) =>
        p.status === 'SUCCEEDED' && (
          <Button look="link" aria-label={`Refund payment ${p.id.slice(0, 8)}`} onClick={() => setRefunding(p)}>
            Refund
          </Button>
        ),
    },
  ];
  return (
    <>
      <PageHeader title="Payments" />
      <PagedTable
        path="/dashboard/payments"
        columns={columns}
        empty="No payments yet. They appear here when a customer pays an order."
      />
      {refunding && (
        <RefundDialog payment={refunding} onRefunded={refreshBalance} onClose={() => setRefunding(undefined)} />
      )}
    </>
  );
}

interface RefundDialogProps {
  payment: Payment;
  onRefunded: () => void;
  onClose: () => void;
}

function RefundDialog({ payment, onRefunded, onClose }: RefundDialogProps) {
  const path = `/dashboard/payments/${payment.id}/refunds`;
  const { data: refunds, error, reload } = useApi<Refund[]>(path);
  const [done, setDone] = useState<Refund>();

  if (done) {
    return (
      <Dialog title={REFUND_TITLES[done.status]} onClose={onClose}>
        <p>{done.status === 'FAILED' ? 'No money was moved. You can try again.' : formatPaise(done.amount)}</p>
        {done.status === 'PENDING' && <p className="mt-2 text-sm">The bank has not answered yet. No need to repeat it.</p>}
        <div className="mt-4 text-right">
          <Button onClick={onClose}>Done</Button>
        </div>
      </Dialog>
    );
  }
  if (!refunds) {
    return (
      <Dialog title="Refund payment" onClose={onClose}>
        {error ? <LoadFailed message={error.message} onRetry={reload} /> : <Loading />}
        <Button look="secondary" onClick={onClose}>
          Close
        </Button>
      </Dialog>
    );
  }
  // Pending refunds count too, because the bank may still complete them. The backend checks again.
  const reserved = refunds.filter((r) => r.status !== 'FAILED').reduce((sum, r) => sum + r.amount, 0);
  return (
    <RefundForm
      path={path}
      left={payment.amount - reserved}
      onDone={(refund) => {
        setDone(refund);
        onRefunded();
      }}
      onClose={onClose}
    />
  );
}

const REFUND_TITLES = { SUCCEEDED: 'Refunded', PENDING: 'Refund in progress', FAILED: 'The bank declined the refund' };

interface RefundFormProps {
  path: string;
  /** What can still be refunded, in paise. */
  left: number;
  onDone: (refund: Refund) => void;
  onClose: () => void;
}

function RefundForm({ path, left, onDone, onClose }: RefundFormProps) {
  const [key] = useState(() => new IdempotencyKey());
  const [amountError, setAmountError] = useState<string>();
  const { busy, error, submit } = useSubmit();

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = parseRupees(String(new FormData(event.currentTarget).get('amount')));
    const tooMuch = amount.paise !== undefined && amount.paise > left;
    setAmountError(tooMuch ? `You can refund at most ${formatPaise(left)}` : amount.error);
    if (amount.paise === undefined || tooMuch) return;
    void submit(async () => onDone(await sendOnce<Refund>(key, path, { amount: amount.paise })));
  }

  if (left === 0) {
    return (
      <Dialog title="Refund payment" onClose={onClose}>
        <p>This payment is already fully refunded.</p>
        <div className="mt-4 text-right">
          <Button onClick={onClose}>Close</Button>
        </div>
      </Dialog>
    );
  }
  return (
    <Dialog title="Refund payment" onClose={onClose}>
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {error && <ErrorNote>{error.message}</ErrorNote>}
        <Field
          label="Amount in rupees"
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          defaultValue={paiseToInput(left)}
          hint={`Up to ${formatPaise(left)}. The 2% fee is not returned to you.`}
          error={amountError}
        />
        <div className="flex justify-end gap-3">
          <Button look="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" busy={busy}>
            Refund
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
