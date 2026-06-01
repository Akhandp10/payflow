-- Stands in for the bank's own system. Only the bank module may use this schema:
-- a real gateway could never read or join these rows.
CREATE SCHEMA fake_bank;

CREATE TABLE fake_bank.operations (
    reference  UUID PRIMARY KEY, -- our payment or refund ID
    type       TEXT        NOT NULL CHECK (type IN ('CHARGE', 'REFUND')),
    amount     BIGINT      NOT NULL CHECK (amount > 0), -- paise
    result     TEXT        NOT NULL CHECK (result IN ('APPROVED', 'DECLINED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
