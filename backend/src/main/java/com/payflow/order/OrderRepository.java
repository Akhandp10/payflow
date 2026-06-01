package com.payflow.order;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Limit;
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

    /** For the expiry job: the next batch after the given ID. */
    @Query("""
            select o.id from Order o
            where o.status = com.payflow.order.OrderStatus.CREATED and o.expiresAt <= :now and o.id > :after
            order by o.id
            """)
    List<UUID> findOverdueIds(Instant now, UUID after, Limit limit);

    /** SELECT ... FOR UPDATE. For internal steps that already know which order they work on. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select o from Order o where o.id = :id")
    Optional<Order> lockById(UUID id);

    Slice<Order> findByMerchantIdOrderByCreatedAtDescId(UUID merchantId, Pageable page);
}
