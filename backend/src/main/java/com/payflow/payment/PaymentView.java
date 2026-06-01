package com.payflow.payment;

import java.time.Instant;
import java.util.UUID;

/** A payment as the merchant sees it. Amounts are in paise. */
public record PaymentView(
        UUID id,
        UUID orderId,
        long amount,
        long fee,
        String currency,
        PaymentStatus status,
        Instant createdAt,
        Instant completedAt) {

    static PaymentView of(Payment p) {
        return new PaymentView(p.getId(), p.getOrderId(), p.getAmount(), p.getFee(), "INR", p.getStatus(),
                p.getCreatedAt(), p.getCompletedAt());
    }
}
