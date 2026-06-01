package com.payflow.order;

import com.payflow.common.Secrets;
import com.payflow.common.error.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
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

    @Transactional(readOnly = true)
    OrderPage list(UUID merchantId, int page, int size) {
        Slice<Order> slice = orders.findByMerchantIdOrderByCreatedAtDescId(merchantId, PageRequest.of(page, size));
        return new OrderPage(slice.map(OrderView::of).getContent(), slice.hasNext());
    }
}
