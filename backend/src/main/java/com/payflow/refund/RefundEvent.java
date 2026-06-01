package com.payflow.refund;

import java.time.Instant;
import java.util.UUID;

/** Sent to the merchant when a refund succeeds. The amount is in paise. */
record RefundEvent(UUID refundId, UUID paymentId, long amount, String currency, RefundStatus status,
        Instant completedAt) {

    static RefundEvent of(Refund r) {
        return new RefundEvent(r.getId(), r.getPaymentId(), r.getAmount(), "INR", r.getStatus(), r.getCompletedAt());
    }
}
