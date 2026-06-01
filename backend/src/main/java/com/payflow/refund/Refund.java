package com.payflow.refund;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "refunds")
class Refund {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID paymentId;
    private UUID merchantId;
    private long amount;
    @Enumerated(EnumType.STRING)
    private RefundStatus status;
    private Instant createdAt;
    private Instant completedAt;

    protected Refund() {
    }

    Refund(UUID paymentId, UUID merchantId, long amount, Instant createdAt) {
        this.paymentId = paymentId;
        this.merchantId = merchantId;
        this.amount = amount;
        this.status = RefundStatus.PENDING;
        this.createdAt = createdAt;
    }

    void succeed(Instant now) {
        complete(RefundStatus.SUCCEEDED, now);
    }

    void fail(Instant now) {
        complete(RefundStatus.FAILED, now);
    }

    /** The only place where the status changes. */
    private void complete(RefundStatus next, Instant now) {
        if (!status.canBecome(next)) {
            throw new IllegalStateException("Refund is " + status + " and cannot become " + next);
        }
        status = next;
        completedAt = now;
    }

    UUID getId() {
        return id;
    }

    UUID getPaymentId() {
        return paymentId;
    }

    UUID getMerchantId() {
        return merchantId;
    }

    long getAmount() {
        return amount;
    }

    RefundStatus getStatus() {
        return status;
    }

    Instant getCreatedAt() {
        return createdAt;
    }

    Instant getCompletedAt() {
        return completedAt;
    }
}
