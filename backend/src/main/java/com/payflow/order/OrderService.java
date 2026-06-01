package com.payflow.order;

import com.payflow.common.Secrets;
import com.payflow.common.error.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Limit;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderService {

    record OrderPage(List<OrderView> items, boolean hasNext) {
    }

    private final OrderRepository orders;
    private final OrderProperties properties;
    private final Clock clock;

    OrderService(OrderRepository orders, OrderProperties properties, Clock clock) {
        this.orders = orders;
        this.properties = properties;
        this.clock = clock;
    }

    @Transactional
    OrderView create(UUID merchantId, long amount, String receipt) {
        Instant now = clock.instant();
        Order order = new Order(
                merchantId, amount, receipt, Secrets.randomToken(), now, now.plus(properties.expiresAfter()));
        return OrderView.of(orders.save(order));
    }

    /** Another merchant's order is "not found", so its existence is not revealed. */
    @Transactional(readOnly = true)
    OrderView get(UUID merchantId, UUID orderId) {
        return orders.findByIdAndMerchantId(orderId, merchantId)
                .map(OrderView::of)
                .orElseThrow(() -> ApiException.notFound("Order not found"));
    }

    /** For the checkout: whoever has the token may see and pay this one order. */
    @Transactional(readOnly = true)
    public CheckoutOrder getByToken(String token) {
        return orders.findByPublicToken(token)
                .map(CheckoutOrder::of)
                .orElseThrow(() -> ApiException.notFound("Order not found"));
    }

    /** Locks the order until the caller's transaction ends and checks that it can still be paid. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockForPayment(UUID orderId) {
        Order order = lock(orderId);
        if (order.getStatus() != OrderStatus.CREATED) {
            throw ApiException.conflict("Order is already " + order.getStatus());
        }
        if (isOverdue(order)) {
            throw ApiException.conflict("Order has expired");
        }
    }

    /** Locks the order until the caller's transaction ends. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void lockForUpdate(UUID orderId) {
        lock(orderId);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void markPaid(UUID orderId) {
        lock(orderId).markPaid();
    }

    /** Unpaid orders past their expiry time, in batches: the ones after the given ID. */
    @Transactional(readOnly = true)
    public List<UUID> findOverdue(UUID after) {
        return orders.findOverdueIds(clock.instant(), after, Limit.of(100));
    }

    /** Locks the order and returns whether it is still unpaid and past its expiry time. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lockIfOverdue(UUID orderId) {
        Order order = lock(orderId);
        return order.getStatus() == OrderStatus.CREATED && isOverdue(order);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void markExpired(UUID orderId) {
        lock(orderId).markExpired();
    }

    private boolean isOverdue(Order order) {
        return !clock.instant().isBefore(order.getExpiresAt());
    }

    private Order lock(UUID orderId) {
        return orders.lockById(orderId)
                .orElseThrow(() -> new IllegalStateException("Order does not exist: " + orderId));
    }

    @Transactional(readOnly = true)
    OrderPage list(UUID merchantId, int page, int size) {
        Slice<Order> slice = orders.findByMerchantIdOrderByCreatedAtDescId(merchantId, PageRequest.of(page, size));
        return new OrderPage(slice.map(OrderView::of).getContent(), slice.hasNext());
    }
}
