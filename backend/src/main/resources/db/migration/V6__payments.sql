CREATE TABLE payments (
    id           UUID PRIMARY KEY,
    order_id     UUID        NOT NULL REFERENCES orders (id),
    merchant_id  UUID        NOT NULL REFERENCES merchants (id),
    amount       BIGINT      NOT NULL CHECK (amount > 0), -- paise
    fee          BIGINT      NOT NULL CHECK (fee >= 0 AND fee < amount), -- paise, fixed when the payment starts
    status       TEXT        NOT NULL CHECK (status IN ('PROCESSING', 'SUCCEEDED', 'FAILED')),
    created_at   TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ,
    CHECK ((status = 'PROCESSING') = (completed_at IS NULL))
);

-- Any number of FAILED attempts, but only one payment that has taken or may still take the money
CREATE UNIQUE INDEX payments_one_active_per_order ON payments (order_id)
    WHERE status IN ('PROCESSING', 'SUCCEEDED');

CREATE INDEX payments_merchant_idx ON payments (merchant_id, created_at DESC, id);

-- Finds the key of a payment or refund when its final response is saved
CREATE UNIQUE INDEX idempotency_keys_resource_idx ON idempotency_keys (resource_id);
