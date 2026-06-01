package com.payflow.order;

public enum OrderStatus {
    CREATED,
    PAID,
    EXPIRED;

    /** PAID and EXPIRED are final. */
    boolean canBecome(OrderStatus next) {
        return this == CREATED && next != CREATED;
    }
}
