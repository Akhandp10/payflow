package com.payflow.refund;

import java.time.Instant;
import java.util.UUID;

/** A refund as the merchant sees it. The amount is in paise. */
public record RefundView(
        UUID id,
        UUID paymentId,
        long amount,
        String currency,
        RefundStatus status,
        Instant createdAt,
        Instant completedAt) {

    static RefundView of(Refund r) {
        return new RefundView(r.getId(), r.getPaymentId(), r.getAmount(), "INR", r.getStatus(),
                r.getCreatedAt(), r.getCompletedAt());
    }
}
