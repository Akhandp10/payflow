package com.payflow.ledger;

public enum LedgerTransactionType {
    PAYMENT,
    REFUND,
    /** Created only by {@link LedgerService#reverse}. */
    REVERSAL
}
