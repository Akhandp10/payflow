CREATE TABLE idempotency_keys (
    merchant_id     UUID        NOT NULL REFERENCES merchants (id),
    operation       TEXT        NOT NULL,
    idempotency_key TEXT        NOT NULL,
    request_hash    TEXT        NOT NULL,
    resource_id     UUID, -- what the request created
    response_status INT,
    response_body   TEXT, -- TEXT, not JSONB, so a repeat gets exactly the same characters
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (merchant_id, operation, idempotency_key),
    CHECK ((response_status IS NULL) = (response_body IS NULL))
);
