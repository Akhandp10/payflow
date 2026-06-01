package com.payflow.ledger;

import java.util.Objects;
import java.util.UUID;

/** Names an account without needing its database ID. */
public record Account(Type type, UUID merchantId) {

    public enum Type {
        /** Money we hold at the bank: an asset, so debits increase it. */
        BANK_CLEARING(Direction.DEBIT),
        /** Fees we earned: income, so credits increase it. */
        FEE_REVENUE(Direction.CREDIT),
        /** Money we owe a merchant: a liability, so credits increase it. */
        MERCHANT_PAYABLE(Direction.CREDIT);

        private final Direction increasedBy;

        Type(Direction increasedBy) {
            this.increasedBy = increasedBy;
        }

        Direction increasedBy() {
            return increasedBy;
        }
    }

    public Account {
        if ((type == Type.MERCHANT_PAYABLE) != (merchantId != null)) {
            throw new IllegalArgumentException("Only MERCHANT_PAYABLE belongs to a merchant");
        }
    }

    public static Account bankClearing() {
        return new Account(Type.BANK_CLEARING, null);
    }

    public static Account feeRevenue() {
        return new Account(Type.FEE_REVENUE, null);
    }

    public static Account merchantPayable(UUID merchantId) {
        return new Account(Type.MERCHANT_PAYABLE, Objects.requireNonNull(merchantId));
    }
}
