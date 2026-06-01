package com.payflow.order;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.repository.Repository;

/** Extends the bare Repository on purpose: there is no findById that ignores the merchant. */
interface OrderRepository extends Repository<Order, UUID> {

    Order save(Order order);

    Optional<Order> findByIdAndMerchantId(UUID id, UUID merchantId);

    Slice<Order> findByMerchantIdOrderByCreatedAtDescId(UUID merchantId, Pageable page);
}
