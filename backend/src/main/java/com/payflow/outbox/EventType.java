package com.payflow.outbox;

public enum EventType {
    PAYMENT_SUCCEEDED("payment.succeeded"),
    PAYMENT_FAILED("payment.failed"),
    REFUND_SUCCEEDED("refund.succeeded");

    private final String wireName;

    EventType(String wireName) {
        this.wireName = wireName;
    }

    /** The name receivers see. */
    public String wireName() {
        return wireName;
    }
}
