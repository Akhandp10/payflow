-- Merchants who sign up with Google have no password
ALTER TABLE merchants ALTER COLUMN password_hash DROP NOT NULL;

CREATE TABLE auth_identities (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    merchant_id      UUID        NOT NULL REFERENCES merchants (id),
    provider         TEXT        NOT NULL CHECK (provider IN ('GOOGLE')),
    -- Google's "sub". It never changes, unlike an email address, which can even move to another person.
    provider_subject TEXT        NOT NULL,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (provider, provider_subject),
    UNIQUE (merchant_id, provider)
);
