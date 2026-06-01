CREATE TABLE refunds (
    id           UUID PRIMARY KEY,
    payment_id   UUID        NOT NULL REFERENCES payments (id),
    merchant_id  UUID        NOT NULL REFERENCES merchants (id),
    amount       BIGINT      NOT NULL CHECK (amount > 0), -- paise
    status       TEXT        NOT NULL CHECK (status IN ('PENDING', 'SUCCEEDED', 'FAILED')),
    created_at   TIMESTAMPTZ NOT NULL,
    completed_at TIMESTAMPTZ,
    CHECK ((status = 'PENDING') = (completed_at IS NULL))
);

CREATE INDEX refunds_payment_idx ON refunds (payment_id, created_at DESC);
