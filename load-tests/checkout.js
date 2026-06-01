// Each virtual user creates an order and pays it, again and again.
import exec from 'k6/execution';
import { Counter, Rate, Trend } from 'k6/metrics';
import { createOrder, newMerchant, pay, saveSummary } from './lib.js';

const VUS = Number(__ENV.VUS || 50);
const SECONDS = Number(__ENV.SECONDS || 20);
const WARMUP = 10; // Java gets faster in its first seconds, so those are not counted

const orderTime = new Trend('order_time', true);
const payTime = new Trend('pay_time', true);
const payments = new Counter('payments');
const failures = new Rate('failures');

export const options = {
  scenarios: {
    warmup: { executor: 'constant-vus', vus: VUS, duration: `${WARMUP}s`, gracefulStop: '5s' },
    measured: { executor: 'constant-vus', vus: VUS, duration: `${SECONDS}s`, startTime: `${WARMUP + 5}s` },
  },
  thresholds: { failures: ['rate==0'] },
  summaryTrendStats: ['med', 'p(95)', 'p(99)', 'max'],
};

export function setup() {
  return { apiKey: newMerchant() };
}

export default function ({ apiKey }) {
  const id = `${exec.scenario.name}-${exec.vu.idInTest}-${exec.vu.iterationInScenario}`;
  const order = createOrder(apiKey, `order-${id}`);
  const payment = order.status === 201 ? pay(order.json('checkoutToken'), `pay-${id}`) : null;
  const ok = payment !== null && payment.status === 201 && payment.json('status') === 'SUCCEEDED';
  failures.add(!ok);
  if (exec.scenario.name === 'measured' && ok) {
    orderTime.add(order.timings.duration);
    payTime.add(payment.timings.duration);
    payments.add(1);
  }
}

export function handleSummary({ metrics }) {
  const ms = (metric, stat) => Math.round(metrics[metric].values[stat] * 10) / 10;
  return saveSummary({
    users: VUS,
    seconds: SECONDS,
    paymentsPerSecond: Math.round(metrics.payments.values.count / SECONDS),
    order: { p50: ms('order_time', 'med'), p95: ms('order_time', 'p(95)'), p99: ms('order_time', 'p(99)') },
    pay: { p50: ms('pay_time', 'med'), p95: ms('pay_time', 'p(95)'), p99: ms('pay_time', 'p(99)') },
    failedPercent: metrics.failures.values.rate * 100,
  });
}
