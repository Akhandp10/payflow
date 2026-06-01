// Every order is paid 20 times with the same Idempotency-Key, by many users at once.
// verify.sql then checks that each order has exactly one payment.
import exec from 'k6/execution';
import { Counter, Rate } from 'k6/metrics';
import { createOrder, newMerchant, pay, saveSummary } from './lib.js';

const ORDERS = 500;
const COPIES = 20;

const originals = new Counter('originals');
const failures = new Rate('failures');

export const options = {
  scenarios: {
    duplicates: { executor: 'shared-iterations', vus: 100, iterations: ORDERS * COPIES, maxDuration: '2m' },
  },
  thresholds: { failures: ['rate==0'], originals: [`count==${ORDERS}`] },
};

export function setup() {
  const apiKey = newMerchant();
  const tokens = [];
  for (let i = 0; i < ORDERS; i++) tokens.push(createOrder(apiKey, `order-${i}`).json('checkoutToken'));
  return { tokens };
}

export default function ({ tokens }) {
  const order = Math.floor(exec.scenario.iterationInTest / COPIES); // neighbours in time share an order
  const response = pay(tokens[order], `pay-${order}`);
  // 201: finished. 202: the first copy is still talking to the bank.
  failures.add(response.status !== 201 && response.status !== 202);
  if (response.status === 201 && !response.headers['Idempotent-Replayed']) originals.add(1);
}

export function handleSummary({ metrics }) {
  return saveSummary({
    requests: ORDERS * COPIES,
    orders: ORDERS,
    paymentsMade: metrics.originals.values.count,
    failedPercent: metrics.failures.values.rate * 100,
  });
}
