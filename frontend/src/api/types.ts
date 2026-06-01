/** What the backend sends. Every amount is in paise. */

export interface Page<T> {
  items: T[];
  total: number;
  hasNext: boolean;
}

export interface Merchant {
  id: string;
  businessName: string;
  email: string;
}

export interface LoginMethods {
  password: boolean;
  google: boolean;
  googleAvailable: boolean;
}

export interface Balance {
  balance: number;
}

export type OrderStatus = 'CREATED' | 'PAID' | 'EXPIRED';
export type PaymentStatus = 'PROCESSING' | 'SUCCEEDED' | 'FAILED';
export type RefundStatus = 'PENDING' | 'SUCCEEDED' | 'FAILED';
export type TestOutcome = 'SUCCESS' | 'DECLINE' | 'TIMEOUT';

export interface Order {
  id: string;
  amount: number;
  /** Successful refunds only. Missing in the answer to a new order. */
  refunded?: number;
  receipt: string | null;
  status: OrderStatus;
  checkoutToken: string;
  createdAt: string;
  expiresAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  receipt: string | null;
  amount: number;
  fee: number;
  refunded: number;
  status: PaymentStatus;
  createdAt: string;
  completedAt: string | null;
}

export interface Refund {
  id: string;
  paymentId: string;
  receipt?: string | null;
  amount: number;
  status: RefundStatus;
  createdAt: string;
}

export interface LedgerRow {
  id: number;
  type: 'PAYMENT' | 'REFUND' | 'REVERSAL';
  paymentId: string | null;
  /** Positive if the balance went up. */
  change: number;
  balanceAfter: number;
  createdAt: string;
}

export interface EntryRow {
  id: number;
  type: LedgerRow['type'];
  account: 'BANK_CLEARING' | 'FEE_REVENUE' | 'MERCHANT_PAYABLE';
  direction: 'DEBIT' | 'CREDIT';
  amount: number;
}

export interface Webhook {
  id: string;
  type: string;
  paymentId: string | null;
  status: 'PENDING' | 'PUBLISHED' | 'FAILED';
  attempts: number;
  createdAt: string;
}

export interface WebhookInfo {
  publishing: boolean;
  tenantId: string;
  eventTypes: string[];
  recent: Webhook[];
}

export type TimelineEvent =
  | 'ORDER_CREATED'
  | 'ORDER_EXPIRED'
  | 'PAYMENT_STARTED'
  | 'PAYMENT_SUCCEEDED'
  | 'PAYMENT_FAILED'
  | 'REFUND_STARTED'
  | 'REFUND_SUCCEEDED'
  | 'REFUND_FAILED'
  | 'WEBHOOK_SENT';

export interface TimelineRow {
  event: TimelineEvent;
  at: string;
  amount: number;
  /** The event type of a webhook. */
  detail: string | null;
}

export interface OrderDetail {
  order: Order & { refunded: number };
  /** Every attempt, newest first. */
  payments: Payment[];
  timeline: TimelineRow[];
  ledger: EntryRow[];
  refunds: Refund[];
  webhooks: Webhook[];
}

export interface PaymentDetail {
  payment: Payment;
  timeline: TimelineRow[];
  ledger: EntryRow[];
  refunds: Refund[];
  webhooks: Webhook[];
}

export interface Day {
  date: string;
  volume: number;
  succeeded: number;
  failed: number;
  refunded: number;
  refunds: number;
}

export interface Attention {
  processingPayments: number;
  pendingRefunds: number;
  retryingWebhooks: number;
  nextAttemptAt: string | null;
  failedWebhooks: number;
  ledgerBalanced: boolean;
}

export interface Overview extends Omit<Day, 'date'> {
  days: Day[];
}

export interface ApiKey {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  revokedAt: string | null;
}

/** The only response that contains the full key. */
export interface CreatedApiKey {
  id: string;
  name: string;
  key: string;
}

export interface CheckoutPayment {
  id: string;
  amount: number;
  status: PaymentStatus;
}

export interface Checkout {
  orderId: string;
  receipt: string | null;
  businessName: string;
  amount: number;
  status: OrderStatus;
  expiresAt: string;
  payment: CheckoutPayment | null;
}
