# PayFlow

A simulated payment gateway: orders, payments, refunds and a double-entry ledger. **No real money and no real payment details.**

**Status:** Phase 4 of 5. The backend, checkout page and merchant dashboard work. Load tests, a security review and deployment come next.

## Run it

Needs Docker.

```bash
cp .env.example .env        # then fill in DB_PASSWORD and JWT_SECRET
docker compose --profile app up --build
```

Open http://localhost:8081, create an account and create an order. Open its checkout link to pay as a customer.

API docs: http://localhost:8080/swagger-ui.html

## Try the API

```bash
API=http://localhost:8080
JSON='Content-Type: application/json'

curl -s $API/auth/register -H "$JSON" \
  -d '{"businessName":"My Shop","email":"me@example.com","password":"a-long-password"}'

# Copy accessToken from the response
curl -s $API/auth/login -H "$JSON" -d '{"email":"me@example.com","password":"a-long-password"}'

# Copy key from the response. It is shown only once.
curl -s $API/dashboard/api-keys -H "Authorization: Bearer $TOKEN" -H "$JSON" -d '{"name":"server"}'

# 10000 paise = 100 rupees. Run it twice: the second call returns the same order.
curl -si $API/api/v1/orders -H "X-Api-Key: $KEY" -H 'Idempotency-Key: order-1' -H "$JSON" \
  -d '{"amount":10000,"receipt":"R-1"}'
```

Pay the order, then refund part of it:

```bash
# Copy checkoutToken from the order. outcome: SUCCESS, DECLINE or TIMEOUT
curl -s $API/checkout/$ORDER_TOKEN/payments -H 'Idempotency-Key: pay-1' -H "$JSON" -d '{"outcome":"SUCCESS"}'

# Copy id from the payment
curl -s $API/api/v1/payments/$PAYMENT_ID/refunds -H "X-Api-Key: $KEY" -H 'Idempotency-Key: refund-1' \
  -H "$JSON" -d '{"amount":4000}'

# 9800 after the 2% fee, minus the 4000 refund = 5800
curl -s $API/dashboard/balance -H "Authorization: Bearer $TOKEN"
```

## Background jobs

| Job | Runs every | What it does |
|---|---|---|
| Reconciliation | 30 seconds | Asks the bank for the real result of payments and refunds that timed out |
| Order expiry | 1 minute | Expires unpaid orders after 30 minutes, unless a payment is still in progress |
| Outbox | 2 seconds | Sends saved events to Hookline (off by default) |

Try it: pay an order with `{"outcome":"TIMEOUT"}`. It stays `PROCESSING`, and within about 90 seconds it becomes `SUCCEEDED`.

## Webhook events

`payment.succeeded`, `payment.failed` and `refund.succeeded` are saved in the same database transaction as the change itself, then sent to [Hookline](https://github.com/Akhandp10/hookline), which delivers them to merchants.

- **Off by default.** Events wait in the database until you set `HOOKLINE_ENABLED=true`, `HOOKLINE_URL` (including `/api/v1`) and `HOOKLINE_API_KEY`.
- The merchant ID is sent as Hookline's `tenantId`. Hookline must support `tenantId`: an older version ignores it and would send every merchant's events to all endpoints.
- A merchant's endpoint must be created in Hookline with the same `tenantId`. PayFlow does not manage endpoints.
- An event can be sent more than once, always with the same `Idempotency-Key`, and events can arrive out of order.
- After 20 failed attempts an event is marked `FAILED`. To send it again:

```sql
UPDATE outbox_events SET status = 'PENDING', attempts = 0, available_at = now() WHERE status = 'FAILED';
```

## Test it

Needs Docker and Java 21. Tests run against a real PostgreSQL.

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)   # macOS
cd backend && ./mvnw verify
```

The frontend needs Node 24:

```bash
cd frontend && npm ci && npm run check
```

## Frontend notes

- **Login token:** kept in `sessionStorage`, so it survives a refresh and is gone when the tab closes. Injected JavaScript could read it, so Nginx sends a Content Security Policy that allows only the app's own scripts. An `HttpOnly` cookie would be safer against that, but would need CSRF protection.
- **Safe retries:** if the network fails, trying again sends the same `Idempotency-Key`, so nobody pays or refunds twice.
- **Known limit:** the frontend tests use a fake server. No automated test runs the pages against the real backend.
