package com.payflow.payment;

public enum PaymentStatus {
    PROCESSING,
    SUCCEEDED,
    FAILED;

    /** SUCCEEDED and FAILED are final. */
    boolean canBecome(PaymentStatus next) {
        return this == PROCESSING && next != PROCESSING;
    }
}
