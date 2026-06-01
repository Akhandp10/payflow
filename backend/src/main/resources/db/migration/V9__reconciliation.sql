-- Lets us tell the bank "never process this reference". A cancelled reference has no amount.
ALTER TABLE fake_bank.operations DROP CONSTRAINT operations_type_check;
ALTER TABLE fake_bank.operations ADD CONSTRAINT operations_type_check
    CHECK (type IN ('CHARGE', 'REFUND', 'CANCEL'));
ALTER TABLE fake_bank.operations ALTER COLUMN amount DROP NOT NULL;
ALTER TABLE fake_bank.operations ADD CONSTRAINT operations_cancel_check
    CHECK ((type = 'CANCEL') = (amount IS NULL) AND (type <> 'CANCEL' OR result = 'DECLINED'));

-- Small indexes with only the unfinished rows that the background jobs look for
CREATE INDEX payments_processing_idx ON payments (id) WHERE status = 'PROCESSING';
CREATE INDEX refunds_pending_idx ON refunds (id) WHERE status = 'PENDING';
CREATE INDEX orders_open_idx ON orders (id) WHERE status = 'CREATED';
