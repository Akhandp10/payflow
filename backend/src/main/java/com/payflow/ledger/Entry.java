package com.payflow.ledger;

/** One side of a ledger transaction. The amount is in paise and always positive. */
public record Entry(Account account, Direction direction, long amount) {

    public Entry {
        if (amount <= 0) {
            throw new IllegalArgumentException("Entry amount must be positive");
        }
    }

    public static Entry debit(Account account, long amount) {
        return new Entry(account, Direction.DEBIT, amount);
    }

    public static Entry credit(Account account, long amount) {
        return new Entry(account, Direction.CREDIT, amount);
    }
}
