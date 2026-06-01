package com.payflow.payment;

import java.time.Instant;
import java.util.UUID;

/** Sent to the merchant when a payment is finished. Amounts are in paise. */
record PaymentEvent(UUID paymentId, UUID orderId, long amount, long fee, String currency, PaymentStatus status,
        Instant completedAt) {

    static PaymentEvent of(Payment p) {
        return new PaymentEvent(p.getId(), p.getOrderId(), p.getAmount(), p.getFee(), "INR", p.getStatus(),
                p.getCompletedAt());
    }
}
