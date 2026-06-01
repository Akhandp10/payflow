# PayFlow

A simulated payment gateway: orders, payments, refunds and a double-entry ledger. **No real money and no real payment details.**

**Status:** Phase 2 of 5. Merchants can create orders, customers can pay them through a fake bank, and merchants can refund them. Webhook events and automatic handling of timed-out payments come next.

## Run it

Needs Docker.

```bash
cp .env.example .env        # then fill in DB_PASSWORD and JWT_SECRET
docker compose --profile app up --build
```

API docs: http://localhost:8080/swagger-ui.html

## Try it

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

## Test it

Needs Docker and Java 21. Tests run against a real PostgreSQL.

```bash
export JAVA_HOME=$(/usr/libexec/java_home -v 21)   # macOS
cd backend && ./mvnw verify
```
