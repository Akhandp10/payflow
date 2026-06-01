package com.payflow.order;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Merchant requests must use the lookups that include the merchant ID. */
interface OrderRepository extends Repository<Order, UUID> {

    Order save(Order order);

    Optional<Order> findByIdAndMerchantId(UUID id, UUID merchantId);

    Optional<Order> findByPublicToken(String publicToken);

    /** SELECT ... FOR UPDATE. For internal steps that already know which order they work on. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from Order o where o.id = :id")
    Optional<Order> lockById(UUID id);

    Slice<Order> findByMerchantIdOrderByCreatedAtDescId(UUID merchantId, Pageable page);
}
