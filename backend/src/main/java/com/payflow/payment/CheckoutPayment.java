package com.payflow.payment;

import java.util.UUID;

/** A payment as the customer sees it. The fee is between us and the merchant, so it is left out. */
record CheckoutPayment(UUID id, long amount, String currency, PaymentStatus status) {

    static CheckoutPayment of(Payment p) {
        return new CheckoutPayment(p.getId(), p.getAmount(), "INR", p.getStatus());
    }
}
