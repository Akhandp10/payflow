import { useState, type FormEvent } from 'react';
import type { Payment, Refund } from '@/api/types';
import { IdempotencyKey } from '@/lib/idempotencyKey';
import { formatPaise, paiseToInput, parseRupees } from '@/lib/money';
import { refreshDashboard } from '@/lib/query';
import { sendOnce } from '@/lib/sendOnce';
import { useSubmit } from '@/lib/useSubmit';
import { BusyButton, Field, Notice } from './basics';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/dialog';

interface RefundDialogProps {
  payment: Payment;
  /** What can still be refunded, in paise. The server checks this again. */
  left: number;
  onClose: () => void;
}

/** Three steps: enter the amount, confirm exactly that amount, see the result. */
export function RefundDialog({ payment, left: leftNow, onClose }: RefundDialogProps) {
  const [left] = useState(leftNow); // the page behind updates after the refund, this dialog should not
  const [key] = useState(() => new IdempotencyKey());
  const [input, setInput] = useState(paiseToInput(left));
  const [amountError, setAmountError] = useState<string>();
  const [amount, setAmount] = useState<number>();
  const [done, setDone] = useState<Refund>();
  const { busy, error, submit } = useSubmit();

  function check(event: FormEvent) {
    event.preventDefault();
    const parsed = parseRupees(input);
    const tooMuch = parsed.paise !== undefined && parsed.paise > left;
    setAmountError(tooMuch ? `You can refund at most ${formatPaise(left)}` : parsed.error);
    if (parsed.paise !== undefined && !tooMuch) setAmount(parsed.paise);
  }

  const refund = () =>
    submit(async () => {
      setDone(await sendOnce<Refund>(key, `/dashboard/payments/${payment.id}/refunds`, { amount }));
      void refreshDashboard();
    });

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent>
        {done ? (
          <Result refund={done} onClose={onClose} />
        ) : amount !== undefined ? (
          <>
            <DialogHeader>
              <DialogTitle>Refund {formatPaise(amount)}?</DialogTitle>
              <DialogDescription>
                The customer gets {formatPaise(amount)} back, and your balance goes down by the same amount. The 2% fee is
                not returned to you. A refund cannot be undone.
              </DialogDescription>
            </DialogHeader>
            {error && <Notice kind="error">{error.message}</Notice>}
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setAmount(undefined)}>
                Change amount
              </Button>
              <BusyButton variant="destructive" busy={busy} onClick={refund}>
                Refund {formatPaise(amount)}
              </BusyButton>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={check} noValidate className="grid gap-4">
            <DialogHeader>
              <DialogTitle>Refund payment</DialogTitle>
              <DialogDescription>Refund all of it, or only a part.</DialogDescription>
            </DialogHeader>
            <Field
              label="Amount in rupees"
              name="amount"
              inputMode="decimal"
              autoComplete="off"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              hint={`Up to ${formatPaise(left)}`}
              error={amountError}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit">Continue</Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Result({ refund, onClose }: { refund: Refund; onClose: () => void }) {
  const amount = formatPaise(refund.amount);
  const texts = {
    SUCCEEDED: { title: `${amount} refunded`, text: 'The customer has the money back.' },
    PENDING: { title: 'Refund in progress', text: `The bank has not answered yet. Do not repeat the refund of ${amount}.` },
    FAILED: { title: 'The bank declined the refund', text: 'No money was moved. You can try again.' },
  };
  const { title, text } = texts[refund.status];
  return (
    <>
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{text}</DialogDescription>
      </DialogHeader>
      <DialogFooter>
        <Button onClick={onClose}>Done</Button>
      </DialogFooter>
    </>
  );
}
