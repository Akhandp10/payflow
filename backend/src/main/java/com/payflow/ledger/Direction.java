package com.payflow.ledger;

public enum Direction {
    DEBIT,
    CREDIT;

    Direction opposite() {
        return this == DEBIT ? CREDIT : DEBIT;
    }
}
