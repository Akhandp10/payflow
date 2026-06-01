import http from 'k6/http';

export const API = __ENV.API || 'http://localhost:8080';
const JSON_BODY = { 'Content-Type': 'application/json' };

function must(response, status) {
  if (response.status !== status) throw new Error(`${response.request.url}: ${response.status} ${response.body}`);
  return response.json();
}

/** Creates a merchant with an API key. */
export function newMerchant() {
  const login = { email: `load-${Date.now()}@example.com`, password: 'load-test-password' };
  // k6 keeps the cookies. Like the web page, we copy the CSRF cookie into a header.
  const send = (path, body) => {
    http.get(`${API}/auth/session`);
    const csrf = http.cookieJar().cookiesForURL(API)['XSRF-TOKEN'][0];
    return http.post(API + path, JSON.stringify(body), { headers: { ...JSON_BODY, 'X-XSRF-TOKEN': csrf } });
  };
  must(send('/auth/register', { businessName: 'Load Test', ...login }), 201);
  must(send('/auth/login', login), 200);
  return must(send('/dashboard/api-keys', { name: 'k6' }), 201).key;
}

export function createOrder(apiKey, idempotencyKey) {
  return http.post(`${API}/api/v1/orders`, JSON.stringify({ amount: 10000 }), {
    headers: { ...JSON_BODY, 'X-Api-Key': apiKey, 'Idempotency-Key': idempotencyKey },
  });
}

export function pay(checkoutToken, idempotencyKey) {
  return http.post(`${API}/checkout/${checkoutToken}/payments`, JSON.stringify({ outcome: 'SUCCESS' }), {
    headers: { ...JSON_BODY, 'Idempotency-Key': idempotencyKey },
    tags: { name: '/checkout/{token}/payments' }, // one metric for all links, not one per link
  });
}

/** Writes the numbers that run.sh and the README use. */
export function saveSummary(numbers) {
  return {
    [`/results/${__ENV.RESULT}.json`]: JSON.stringify(numbers, null, 2) + '\n',
    stdout: JSON.stringify(numbers) + '\n',
  };
}
