CREATE TABLE merchants (
    id            UUID PRIMARY KEY,
    business_name TEXT        NOT NULL,
    email         TEXT        NOT NULL UNIQUE CHECK (email = lower(email)),
    password_hash TEXT        NOT NULL,
    created_at    TIMESTAMPTZ NOT NULL
);

CREATE TABLE api_keys (
    id          UUID PRIMARY KEY,
    merchant_id UUID        NOT NULL REFERENCES merchants (id),
    name        TEXT        NOT NULL,
    prefix      TEXT        NOT NULL, -- first characters, so a merchant can recognise the key
    key_hash    TEXT        NOT NULL UNIQUE, -- SHA-256; the key itself is never stored
    created_at  TIMESTAMPTZ NOT NULL,
    revoked_at  TIMESTAMPTZ
);

CREATE INDEX api_keys_merchant_idx ON api_keys (merchant_id, created_at DESC);
