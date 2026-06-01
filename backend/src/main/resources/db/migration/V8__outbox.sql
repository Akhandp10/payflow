CREATE TABLE outbox_events (
    id           UUID PRIMARY KEY, -- also the Idempotency-Key sent to Hookline
    merchant_id  UUID        NOT NULL REFERENCES merchants (id),
    type         TEXT        NOT NULL,
    payload      JSONB       NOT NULL,
    status       TEXT        NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'PUBLISHED', 'FAILED')),
    attempts     INT         NOT NULL DEFAULT 0,
    -- When a worker may next take the event. A worker that takes it moves this ahead (the lease),
    -- so nobody else touches it, and it becomes due again by itself if that worker crashes.
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_error   TEXT,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    published_at TIMESTAMPTZ,
    CHECK ((status = 'PUBLISHED') = (published_at IS NOT NULL))
);

CREATE INDEX outbox_events_due_idx ON outbox_events (available_at) WHERE status = 'PENDING';
