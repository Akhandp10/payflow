package com.payflow.order;

import com.payflow.common.error.ApiException;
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
@Table(name = "orders")
class Order {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;
    private UUID merchantId;
    private long amount;
    private String currency;
    private String receipt;
    @Enumerated(EnumType.STRING)
    private OrderStatus status;
    private String publicToken;
    private Instant createdAt;
    private Instant expiresAt;

    protected Order() {
    }

    Order(UUID merchantId, long amount, String receipt, String publicToken, Instant createdAt, Instant expiresAt) {
        this.merchantId = merchantId;
        this.amount = amount;
        this.currency = "INR";
        this.receipt = receipt;
        this.status = OrderStatus.CREATED;
        this.publicToken = publicToken;
        this.createdAt = createdAt;
        this.expiresAt = expiresAt;
    }

    void markPaid() {
        moveTo(OrderStatus.PAID);
    }

    void markExpired() {
        moveTo(OrderStatus.EXPIRED);
    }

    /** The only place where the status changes. */
    private void moveTo(OrderStatus next) {
        if (!status.canBecome(next)) {
            throw ApiException.conflict("Order is " + status + " and cannot become " + next);
        }
        status = next;
    }

    UUID getId() {
        return id;
    }

    UUID getMerchantId() {
        return merchantId;
    }

    long getAmount() {
        return amount;
    }

    String getCurrency() {
        return currency;
    }

    String getReceipt() {
        return receipt;
    }

    OrderStatus getStatus() {
        return status;
    }

    String getPublicToken() {
        return publicToken;
    }

    Instant getCreatedAt() {
        return createdAt;
    }

    Instant getExpiresAt() {
        return expiresAt;
    }
}
