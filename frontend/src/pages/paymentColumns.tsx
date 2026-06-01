import { Link } from 'react-router';
import type { Payment } from '@/api/types';
import { LINK, Money, Receipt, ShortId, shownStatus, StatusBadge, When } from '@/components/basics';
import type { Columns } from '@/components/DataTable';

export function PaymentLink({ id }: { id: string }) {
  return (
    <Link to={`/payments/${id}`} className={LINK}>
      <ShortId id={id} prefix="pay_" />
    </Link>
  );
}

const PAYMENT: Columns<Payment>[number] = {
  id: 'payment',
  header: 'Payment',
  cell: ({ row }) => <PaymentLink id={row.original.id} />,
};
const RECEIPT: Columns<Payment>[number] = {
  id: 'receipt',
  header: 'Receipt',
  cell: ({ row }) => <Receipt receipt={row.original.receipt} />,
};
const REST: Columns<Payment> = [
  {
    id: 'amount',
    header: 'Amount',
    meta: { alignRight: true },
    cell: ({ row }) => <Money paise={row.original.amount} className="font-semibold" />,
  },
  { id: 'status', header: 'Status', cell: ({ row }) => <StatusBadge status={shownStatus(row.original)} /> },
  { id: 'time', header: 'Time', cell: ({ row }) => <When time={row.original.createdAt} /> },
];

export const PAYMENT_COLUMNS: Columns<Payment> = [PAYMENT, ...REST];
export const PAYMENT_COLUMNS_WITH_RECEIPT: Columns<Payment> = [PAYMENT, RECEIPT, ...REST];
