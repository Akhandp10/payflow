CREATE TABLE accounts (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    type        TEXT        NOT NULL CHECK (type IN ('BANK_CLEARING', 'FEE_REVENUE', 'MERCHANT_PAYABLE')),
    merchant_id UUID REFERENCES merchants (id),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Only payable accounts belong to a merchant; the other two belong to the platform
    CHECK ((type = 'MERCHANT_PAYABLE') = (merchant_id IS NOT NULL)),
    -- NULLS NOT DISTINCT allows only one of each platform account
    UNIQUE NULLS NOT DISTINCT (type, merchant_id)
);

INSERT INTO accounts (type) VALUES ('BANK_CLEARING'), ('FEE_REVENUE');

-- Merchants created before this migration also need an account
INSERT INTO accounts (type, merchant_id) SELECT 'MERCHANT_PAYABLE', id FROM merchants;

CREATE TABLE ledger_transactions (
    id           UUID PRIMARY KEY,
    type         TEXT        NOT NULL CHECK (type IN ('PAYMENT', 'REFUND', 'REVERSAL')),
    -- The payment, the refund, or (for REVERSAL) the ledger transaction being reversed
    reference_id UUID        NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- The same payment, refund or reversal can never be posted twice
    UNIQUE (type, reference_id)
);

CREATE TABLE ledger_entries (
    id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transaction_id UUID   NOT NULL REFERENCES ledger_transactions (id),
    account_id     UUID   NOT NULL REFERENCES accounts (id),
    direction      TEXT   NOT NULL CHECK (direction IN ('DEBIT', 'CREDIT')),
    amount         BIGINT NOT NULL CHECK (amount > 0) -- paise
);

CREATE INDEX ledger_entries_account_idx ON ledger_entries (account_id);
CREATE INDEX ledger_entries_transaction_idx ON ledger_entries (transaction_id);

-- Rule 1: debits equal credits.
-- Deferred to commit, because halfway through inserting the entries they cannot balance yet.
CREATE FUNCTION check_ledger_transaction_balances() RETURNS trigger AS $$
DECLARE
    tx_id       UUID;
    entry_count BIGINT;
    difference  NUMERIC;
BEGIN
    IF TG_TABLE_NAME = 'ledger_transactions' THEN
        tx_id := NEW.id;
    ELSE
        tx_id := NEW.transaction_id;
    END IF;

    SELECT count(*), coalesce(sum(CASE direction WHEN 'DEBIT' THEN amount ELSE -amount END), 0)
    INTO entry_count, difference
    FROM ledger_entries
    WHERE transaction_id = tx_id;

    IF entry_count < 2 OR difference <> 0 THEN
        RAISE EXCEPTION 'ledger transaction % is unbalanced: % entries, difference %',
            tx_id, entry_count, difference USING ERRCODE = 'check_violation';
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER ledger_entries_balance
    AFTER INSERT ON ledger_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_ledger_transaction_balances();

-- Also catches a transaction that was saved with no entries at all
CREATE CONSTRAINT TRIGGER ledger_transactions_balance
    AFTER INSERT ON ledger_transactions
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION check_ledger_transaction_balances();

-- Rule 2: append-only. Mistakes are corrected with a reversing transaction.
CREATE FUNCTION reject_ledger_change() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION '% is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
        USING ERRCODE = 'restrict_violation';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER ledger_transactions_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_transactions
    FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_change();

CREATE TRIGGER ledger_entries_append_only
    BEFORE UPDATE OR DELETE OR TRUNCATE ON ledger_entries
    FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_change();
