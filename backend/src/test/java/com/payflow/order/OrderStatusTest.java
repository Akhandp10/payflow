package com.payflow.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.payflow.common.error.ApiException;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class OrderStatusTest {

    private static Order newOrder() {
        Instant now = Instant.now();
        return new Order(UUID.randomUUID(), 10_000, null, "token", now, now.plusSeconds(60));
    }

    @ParameterizedTest
    @CsvSource({
            "CREATED, CREATED, false", "CREATED, PAID, true", "CREATED, EXPIRED, true",
            "PAID, CREATED, false", "PAID, PAID, false", "PAID, EXPIRED, false",
            "EXPIRED, CREATED, false", "EXPIRED, PAID, false", "EXPIRED, EXPIRED, false"})
    void onlyCreatedOrdersCanChange(OrderStatus from, OrderStatus to, boolean allowed) {
        assertThat(from.canBecome(to)).isEqualTo(allowed);
    }

    @Test
    void paidOrderCannotExpire() {
        Order order = newOrder();
        order.markPaid();
        assertThatThrownBy(order::markExpired)
                .isInstanceOf(ApiException.class)
                .hasMessage("Order is PAID and cannot become EXPIRED");
        assertThat(order.getStatus()).isEqualTo(OrderStatus.PAID);
    }

    @Test
    void expiredOrderCannotBePaid() {
        Order order = newOrder();
        order.markExpired();
        assertThatThrownBy(order::markPaid).isInstanceOf(ApiException.class);
        assertThat(order.getStatus()).isEqualTo(OrderStatus.EXPIRED);
    }
}
