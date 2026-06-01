package com.payflow.order;

import java.time.Instant;
import java.util.UUID;

/** What the payment module needs to know about an order opened with its checkout token. */
public record CheckoutOrder(
        UUID id, UUID merchantId, long amount, String currency, String receipt, OrderStatus status, Instant expiresAt) {

    static CheckoutOrder of(Order o) {
        return new CheckoutOrder(
                o.getId(), o.getMerchantId(), o.getAmount(), o.getCurrency(), o.getReceipt(), o.getStatus(), o.getExpiresAt());
    }
}
