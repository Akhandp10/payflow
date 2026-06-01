CREATE TABLE orders (
    id           UUID PRIMARY KEY,
    merchant_id  UUID        NOT NULL REFERENCES merchants (id),
    amount       BIGINT      NOT NULL CHECK (amount > 0), -- paise
    currency     TEXT        NOT NULL CHECK (currency = 'INR'),
    receipt      TEXT, -- the merchant's own reference
    status       TEXT        NOT NULL CHECK (status IN ('CREATED', 'PAID', 'EXPIRED')),
    public_token TEXT        NOT NULL UNIQUE, -- opens the checkout page; random, so it cannot be guessed
    created_at   TIMESTAMPTZ NOT NULL,
    expires_at   TIMESTAMPTZ NOT NULL CHECK (expires_at > created_at)
);

CREATE INDEX orders_merchant_idx ON orders (merchant_id, created_at DESC, id);
