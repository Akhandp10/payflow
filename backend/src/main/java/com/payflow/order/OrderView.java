package com.payflow.order;

import java.time.Instant;
import java.util.UUID;

/** An order as the merchant sees it. The amount is in paise. */
public record OrderView(
        UUID id,
        long amount,
        String currency,
        String receipt,
        OrderStatus status,
        String checkoutToken,
        Instant createdAt,
        Instant expiresAt) {

    static OrderView of(Order o) {
        return new OrderView(o.getId(), o.getAmount(), o.getCurrency(), o.getReceipt(), o.getStatus(),
                o.getPublicToken(), o.getCreatedAt(), o.getExpiresAt());
    }
}
