# PayFlow

A simulated payment gateway, like a small Razorpay. Merchants create orders, customers pay them on a checkout page, and merchants can refund them. **No real money and no real payment details.**

The project is about the hard part of payments: staying correct when requests repeat, overlap, time out or crash halfway.

[![CI](https://github.com/Akhandp10/payflow/actions/workflows/ci.yml/badge.svg)](https://github.com/Akhandp10/payflow/actions/workflows/ci.yml)

| Merchant dashboard | Customer checkout |
|---|---|
| ![Dashboard with key figures, a chart of the last 7 days and recent payments](docs/images/dashboard.png) | ![Checkout page with three test outcomes](docs/images/checkout.png) |

**Built with** Java 21, Spring Boot 4, PostgreSQL 17, React 19, TypeScript, Tailwind and shadcn/ui. Tested with JUnit, Testcontainers, Vitest, Playwright and k6.

## What it guarantees

| Problem | What PayFlow does |
|---|---|
| The customer clicks Pay twice, or the browser retries | An `Idempotency-Key` returns the first result instead of paying again |
| Two payments for one order at the same moment | A row lock lets one through, and a partial unique index in PostgreSQL backs it up |
| The bank does not answer | The payment stays `PROCESSING`, and a job asks the bank for the real result |
| Many refunds at once | They queue on the payment, so together they never exceed it |
| The server crashes after a payment | The webhook event was saved in the same transaction, so it is still sent |
| A bug tries to record money that does not add up | PostgreSQL refuses to commit a ledger transaction whose debits and credits differ |

## The dashboard

- **Overview:** payment volume, success rate, refunds and balance, a chart of the last 7 or 30 days, and a list of what needs attention, such as unfinished payments and webhooks that are being retried
- **Orders:** search and filters. Each order has a page with its timeline, the fee and refunds, and its ledger entries with matching totals
- **Payments, refunds and ledger:** filters, partial and full refunds, and CSV export of payments
- **Developers:** API keys and webhook events
- Light and dark mode, and a layout that works from 360px wide

An order shows as refunded or partially refunded, but its stored status stays `PAID`. The label is worked out from the successful refunds, so the two can never disagree.

## Run it

You need Docker.

```bash
git clone https://github.com/Akhandp10/payflow.git && cd payflow
echo "DB_PASSWORD=$(openssl rand -hex 16)" > .env
docker compose --profile app up --build
```

Open http://localhost:8081, create an account and create an order. Its checkout link opens the customer's page.

To see the dashboard with 90 days of payments, add demo data while PayFlow is running. Then log in as `demo@payflow.example` with the password `demo-password`:

```bash
scripts/demo-data.sh
```

The command works only in development: it uses the Spring profile `dev`, and refuses to run without it.

The API docs are at http://localhost:8080/swagger-ui.html. `.env.example` lists all settings. To add login with Google, follow [docs/google-login.md](docs/google-login.md).

## Use the API

Create an API key in the dashboard under **Developers**. The commands need [`jq`](https://jqlang.org).

```bash
API=http://localhost:8080
JSON='Content-Type: application/json'
KEY=pf_test_...   # your API key

# Create an order of 10000 paise = 100 rupees. Repeat the command: you get the same order.
ORDER=$(curl -s $API/api/v1/orders -H "X-Api-Key: $KEY" -H 'Idempotency-Key: order-1' -H "$JSON" \
  -d '{"amount":10000,"receipt":"R-1"}')

# Pay it as the customer. The outcome can be SUCCESS, DECLINE or TIMEOUT.
PAYMENT=$(curl -s $API/checkout/$(echo "$ORDER" | jq -r .checkoutToken)/payments \
  -H 'Idempotency-Key: pay-1' -H "$JSON" -d '{"outcome":"SUCCESS"}')

# Refund part of it
curl -s $API/api/v1/payments/$(echo "$PAYMENT" | jq -r .id)/refunds -H "X-Api-Key: $KEY" \
  -H 'Idempotency-Key: refund-1' -H "$JSON" -d '{"amount":4000}'
```

The dashboard now shows a balance of ₹58.00: the payment of ₹100, minus the 2% fee, minus the refund.

## Architecture

```mermaid
flowchart LR
    Merchant["Merchant's browser"] --> Web
    Customer["Customer's browser"] --> Web
    Web["Nginx<br/>React app"] -- "login cookie or<br/>order token" --> App
    Google["Google"] <-. "login, optional" .-> App
    Server["Merchant's server"] -- "API key" --> App

    subgraph App["PayFlow backend (one Spring Boot app)"]
        direction TB
        Modules["merchant · order · payment · refund<br/>ledger · idempotency · outbox · bank"]
        Jobs["Background jobs<br/>reconciliation · order expiry · outbox"]
    end

    App --> DB[(PostgreSQL)]
    Jobs -. "events, off by default" .-> Hookline["Hookline<br/>webhook service"]
    Hookline -.-> Server
```

It is one application with separate modules. Each module offers a small public service and keeps its tables to itself. The one exception is the read-only `reporting` module: the dashboard's lists and statistics combine several tables, so it reads them directly and never writes.

### A payment, step by step

```mermaid
sequenceDiagram
    participant C as Customer
    participant P as PayFlow
    participant D as PostgreSQL
    participant B as Fake bank

    C->>P: Pay (Idempotency-Key)
    rect rgb(225, 240, 236)
    Note over P,D: Transaction 1
    P->>D: save key, lock order, insert payment PROCESSING
    end
    P->>B: charge (reference = payment ID)
    Note over P,B: no transaction is open here
    alt the bank answers
        B-->>P: approved or declined
        rect rgb(225, 240, 236)
        Note over P,D: Transaction 2
        P->>D: payment result, order status, ledger entries,<br/>webhook event and saved response
        end
        P-->>C: 201 with the result
    else the bank times out
        P-->>C: 202, still PROCESSING
        P->>B: later: what happened to this reference?
        B-->>P: the real result
        P->>D: Transaction 2, exactly as above
    end
```

## Design decisions

**Two transactions around the bank call.** One transaction for everything would hold a database connection and row locks while a slow bank answers. The load test below shows the difference. The cost is a payment that can be left `PROCESSING`, which is why the reconciliation job exists.

**A timeout is not a failure.** The bank may have taken the money. If it never saw the request, PayFlow first cancels the reference at the bank and only then marks the payment failed. Otherwise a late request could still charge the customer.

**The database enforces the rules too.** Unique indexes, checks and triggers protect the data even if the Java code has a bug: one active payment per order, balanced and append-only ledger, one ledger transaction per payment.

**Balances are calculated, not stored.** A balance is the sum of its ledger entries, so it can never disagree with them. For a very busy merchant this would need saved snapshots.

**Webhook events use an outbox.** The event is a row saved with the payment. A worker claims events with `FOR UPDATE SKIP LOCKED` and a two-minute lease, so workers never wait for each other and a crashed worker's events are picked up again. Events are sent at least once, always with the same `Idempotency-Key`.

**Money is always whole paise.** `BIGINT` in PostgreSQL and `long` in Java. The API rejects `100.5`, and the browser converts rupees by joining digits, never by multiplying decimals.

**Passwords use BCrypt, API keys use SHA-256.** Passwords can be guessed, so checking one must be slow. An API key is 256 random bits, so a fast hash is safe, and it can be looked up directly.

**Another merchant's record is a 404.** The merchant ID always comes from the login or API key, never from the request.

**Logins are sessions in PostgreSQL.** The browser gets only a random ID in an `HttpOnly` cookie, which scripts cannot read. Logging out deletes the session, so a copied cookie stops working. A JWT would avoid the database lookup, but could not be ended early.

**Google users are recognised by Google's permanent ID, never by email.** If a Google email already has a password account, PayFlow does not link them by itself, because whoever created that account may not own the address. The merchant logs in with the password first and links Google in Settings. The last remaining way to log in cannot be removed.

## Background jobs

| Job | Runs every | What it does |
|---|---|---|
| Reconciliation | 30 seconds | Finds the real result of payments and refunds that timed out |
| Order expiry | 1 minute | Expires unpaid orders after 30 minutes, unless a payment is in progress |
| Outbox | 2 seconds | Sends events to Hookline, if it is enabled |

Try it: choose **Timeout** at checkout and pay. The page updates by itself in about 90 seconds.

## Webhook events

`payment.succeeded`, `payment.failed` and `refund.succeeded` go to [Hookline](https://github.com/Akhandp10/hookline), my webhook delivery service. The merchant ID is sent as Hookline's `tenantId`, so one merchant's events never reach another.

This is **off by default**, and events wait in the database until it is turned on. It has been tested against a mock server, not yet against a running Hookline. [docs/deployment.md](docs/deployment.md#turning-on-hookline) explains how to turn it on.

Events can arrive twice or out of order. After 20 failed attempts an event is marked `FAILED`. To send those again:

```sql
UPDATE outbox_events SET status = 'PENDING', attempts = 0, available_at = now() WHERE status = 'FAILED';
```

## Tests

240 backend tests, most of them against a real PostgreSQL, 104 frontend tests, and 15 browser tests that use the complete app. The most important ones:

- 100 simultaneous requests with the same key create one payment and one bank call
- 50 simultaneous payments with different keys pay an order once
- 50 parallel refunds never exceed the payment
- PostgreSQL itself rejects an unbalanced ledger transaction, even from raw SQL
- An event is still sent after a crash between saving and publishing
- A payment that timed out gets the bank's real result
- Every endpoint needs a login unless it is on a short list of public ones
- The complete Google login runs against a fake Google that signs real tokens, including forged ones that must fail
- In a real browser: login with a fake Google, checkout, refunds, order details, a webhook that is retried, CSV export, and automatic accessibility checks (WCAG A and AA) of every page in light and dark mode

For the concurrency tests, I removed the locks in a copy of the project to make sure the tests then fail.

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)   # macOS. Needs Java 21 and Docker
(cd backend && ./mvnw verify)

(cd frontend && npm ci && npm run check)           # needs Node 24

# Browser tests, against the real app on separate ports
cd frontend && npx playwright install chromium
e2e/stack.sh up && npm run e2e && e2e/stack.sh down
```

## Load tests

Measured with k6 on one MacBook with an Apple M2, where k6, PayFlow and PostgreSQL shared Docker's 8 CPUs and 8 GB of memory. The numbers are useful for comparing designs. They do not predict speed in production.

Each test ran 3 times on a fresh database, for 20 seconds after a 10-second warm-up. The table shows the middle run.

| Test | Users | Payments per second | Pay p50 | Pay p95 | Pay p99 | Failed |
|---|---|---|---|---|---|---|
| Create an order and pay it, instant bank | 50 | 1,564 | 16.5 ms | 40.9 ms | 58.4 ms | 0% |
| The same, bank takes 200 ms | 100 | 474 | 205.9 ms | 220.4 ms | 240.7 ms | 0% |

**What the second row shows:** the app has 10 database connections. If each payment held one during the 200 ms bank call, 50 payments per second would be the maximum. PayFlow reached 474, and what limited it was the number of test users, who each wait for the bank.

**Duplicates:** 500 orders were each paid 20 times with the same key by 100 users at once. All 10,000 requests got a valid answer, and exactly 500 payments were made.

After every run, [`verify.sql`](load-tests/verify.sql) checked the data in 8 ways, such as balanced ledger, no order paid twice, and agreement with the bank. It found 0 problems in all 9 runs.

Run them yourself with `load-tests/run.sh`. It needs only Docker and takes about 12 minutes.

## Security

- API keys and passwords are stored only as hashes. API keys can be revoked.
- Login with Google uses Spring Security's authorization code flow with PKCE. Google's tokens are not stored.
- Dashboard changes need a CSRF token. Sessions end after 2 hours without activity and after 24 hours in any case.
- After a login, only a fixed list of pages can be opened, so a link cannot redirect to another site.
- Failed logins are limited per email, and logins and sign-ups per network address.
- Request bodies over 64 KB are refused.
- Nginx sends a Content Security Policy that allows only the app's own scripts, and only styles that carry a random value made for that visit.
- CSV exports turn text that starts like a formula into plain text, so a spreadsheet cannot run it.
- Containers do not run as root, and security updates are installed when the images are built.

## Trade-offs and known limits

- **Login limits are kept in memory.** Several servers would count separately. Someone could also lock another person's email out for 15 minutes by entering wrong passwords.
- **Emails of password accounts are not verified**, and sign-up reveals whether an email is already registered.
- **The app's database user owns the tables**, so it could disable the ledger triggers. A real system would use a separate user for migrations.
- **Old events and idempotency keys are never deleted.** A real system would clean them up.
- **Webhook status ends at Hookline.** PayFlow knows that Hookline accepted an event, but not whether the merchant's server received it.
- **CSV exports are limited to 10,000 payments** per file.
- **Automatic checks find only some accessibility problems.** I also tested the keyboard, but not every screen reader.
- **One login per merchant**, INR only, and no disputes or settlements.

## Deployment

`render.yaml` sets everything up on Render. It has not been deployed yet. See [docs/deployment.md](docs/deployment.md).
