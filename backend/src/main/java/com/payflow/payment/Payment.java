package com.payflow.payment;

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
@Table(name = "payments")
class Payment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID orderId;
    private UUID merchantId;
    private long amount;
    private long fee;
    @Enumerated(EnumType.STRING)
    private PaymentStatus status;
    private Instant createdAt;
    private Instant completedAt;

    protected Payment() {
    }

    Payment(UUID orderId, UUID merchantId, long amount, long fee, Instant createdAt) {
        this.orderId = orderId;
        this.merchantId = merchantId;
        this.amount = amount;
        this.fee = fee;
        this.status = PaymentStatus.PROCESSING;
        this.createdAt = createdAt;
    }

    void succeed(Instant now) {
        complete(PaymentStatus.SUCCEEDED, now);
    }

    void fail(Instant now) {
        complete(PaymentStatus.FAILED, now);
    }

    /** The only place where the status changes. */
    private void complete(PaymentStatus next, Instant now) {
        if (!status.canBecome(next)) {
            throw new IllegalStateException("Payment is " + status + " and cannot become " + next);
        }
        status = next;
        completedAt = now;
    }

    UUID getId() {
        return id;
    }

    UUID getOrderId() {
        return orderId;
    }

    UUID getMerchantId() {
        return merchantId;
    }

    long getAmount() {
        return amount;
    }

    long getFee() {
        return fee;
    }

    PaymentStatus getStatus() {
        return status;
    }

    Instant getCreatedAt() {
        return createdAt;
    }

    Instant getCompletedAt() {
        return completedAt;
    }
}
