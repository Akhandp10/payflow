import { Undo2 } from 'lucide-react';
import { useState } from 'react';
import type { Payment, Refund } from '@/api/types';
import { RefundDialog } from './RefundDialog';
import { Button } from './ui/button';

/** Pending refunds count too, because the bank may still complete them. The server checks again. */
export function RefundButton({ payment, refunds }: { payment: Payment; refunds: Refund[] }) {
  const [open, setOpen] = useState(false);
  const pending = refunds.filter((r) => r.status === 'PENDING').reduce((sum, r) => sum + r.amount, 0);
  const left = payment.amount - payment.refunded - pending;
  return (
    <>
      <Button variant="outline" disabled={left === 0} onClick={() => setOpen(true)}>
        <Undo2 aria-hidden="true" />
        {left === 0 ? 'Fully refunded' : 'Refund'}
      </Button>
      {open && <RefundDialog payment={payment} left={left} onClose={() => setOpen(false)} />}
    </>
  );
}
