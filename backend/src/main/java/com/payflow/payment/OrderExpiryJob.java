package com.payflow.payment;

import com.payflow.common.Batches;
import com.payflow.order.OrderService;
import java.util.UUID;
import java.util.function.Function;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

/** Expires unpaid orders. It is in this module because the decision also depends on payments. */
@Component
class OrderExpiryJob {

    private final OrderService orders;
    private final PaymentRepository payments;
    private final TransactionTemplate transaction;

    OrderExpiryJob(OrderService orders, PaymentRepository payments, TransactionTemplate transaction) {
        this.orders = orders;
        this.payments = payments;
        this.transaction = transaction;
    }

    @Scheduled(fixedDelayString = "${payflow.order.expiry-interval}")
    void expireOrders() {
        Batches.forEach(orders::findOverdue, Function.identity(),
                orderId -> transaction.executeWithoutResult(s -> expire(orderId)));
    }

    /**
     * The order of these steps matters. Starting a payment also locks the order, so once we have
     * the lock, any payment that got in first is committed and visible to the check. Checking
     * before locking, or doing it all in one UPDATE, could miss it.
     */
    private void expire(UUID orderId) {
        if (orders.lockIfOverdue(orderId)
                && !payments.existsByOrderIdAndStatusIn(orderId, PaymentTransactions.ACTIVE)) {
            orders.markExpired(orderId);
        }
    }
}
