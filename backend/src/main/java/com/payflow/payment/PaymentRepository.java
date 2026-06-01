package com.payflow.payment;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Merchant requests must use the lookups that include the merchant ID. */
interface PaymentRepository extends Repository<Payment, UUID> {

    Payment save(Payment payment);

    Optional<Payment> findByIdAndMerchantId(UUID id, UUID merchantId);

    Slice<Payment> findByMerchantIdOrderByCreatedAtDescId(UUID merchantId, Pageable page);

    /** For internal steps only. */
    Optional<Payment> findById(UUID id);

    Optional<Payment> findFirstByOrderIdOrderByCreatedAtDesc(UUID orderId);

    boolean existsByOrderIdAndStatusIn(UUID orderId, Collection<PaymentStatus> statuses);

    /** For the reconciliation job: the next batch after the given ID. */
    List<Payment> findTop100ByStatusAndCreatedAtBeforeAndIdGreaterThanOrderById(
            PaymentStatus status, Instant createdBefore, UUID after);

    @Query("select p.orderId from Payment p where p.id = :id")
    Optional<UUID> findOrderId(UUID id);

    /** SELECT ... FOR UPDATE. For internal steps that already know which payment they work on. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.id = :id")
    Optional<Payment> lockById(UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select p from Payment p where p.id = :id and p.merchantId = :merchantId")
    Optional<Payment> lockByIdAndMerchantId(UUID id, UUID merchantId);
}
