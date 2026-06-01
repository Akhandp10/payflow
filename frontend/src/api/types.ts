/** What the backend sends. Every amount is in paise. */

export interface Page<T> {
  items: T[];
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
  receipt: string | null;
  status: OrderStatus;
  checkoutToken: string;
  createdAt: string;
  expiresAt: string;
}

export interface Payment {
  id: string;
  orderId: string;
  amount: number;
  fee: number;
  status: PaymentStatus;
  createdAt: string;
}

export interface Refund {
  id: string;
  paymentId: string;
  amount: number;
  status: RefundStatus;
  createdAt: string;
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
  businessName: string;
  amount: number;
  status: OrderStatus;
  expiresAt: string;
  payment: CheckoutPayment | null;
}
