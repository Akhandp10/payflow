package com.payflow.refund;

public enum RefundStatus {
    PENDING,
    SUCCEEDED,
    FAILED;

    /** SUCCEEDED and FAILED are final. */
    boolean canBecome(RefundStatus next) {
        return this == PENDING && next != PENDING;
    }
}
