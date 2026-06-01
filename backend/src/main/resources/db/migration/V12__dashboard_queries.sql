-- Shows the webhook status on a payment's page
ALTER TABLE outbox_events ADD COLUMN payment_id UUID REFERENCES payments (id);
UPDATE outbox_events SET payment_id = CAST(payload ->> 'paymentId' AS uuid);
CREATE INDEX outbox_events_payment_idx ON outbox_events (payment_id);
CREATE INDEX outbox_events_merchant_idx ON outbox_events (merchant_id, created_at DESC);

-- Filters and statistics of the dashboard
CREATE INDEX refunds_merchant_idx ON refunds (merchant_id, created_at DESC, id);
CREATE INDEX payments_merchant_status_idx ON payments (merchant_id, status, created_at DESC);
