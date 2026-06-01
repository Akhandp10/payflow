package com.payflow.refund;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Slice;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Merchant requests must use the lookups that include the merchant ID. */
interface RefundRepository extends Repository<Refund, UUID> {

    Refund save(Refund refund);

    /** For internal steps only. */
    Optional<Refund> findById(UUID id);

    Slice<Refund> findByMerchantIdOrderByCreatedAtDescId(UUID merchantId, Pageable page);

    /** For the reconciliation job: the next batch after the given ID. */
    List<Refund> findTop100ByStatusAndCreatedAtBeforeAndIdGreaterThanOrderById(
            RefundStatus status, Instant createdBefore, UUID after);

    List<Refund> findByPaymentIdAndMerchantIdOrderByCreatedAtDesc(UUID paymentId, UUID merchantId);

    /** Everything already refunded or possibly about to be. FAILED refunds free their amount. */
    @Query("""
            select coalesce(sum(r.amount), 0) from Refund r
            where r.paymentId = :paymentId
              and r.status in (com.payflow.refund.RefundStatus.PENDING, com.payflow.refund.RefundStatus.SUCCEEDED)
            """)
    long sumReserved(UUID paymentId);

    /** SELECT ... FOR UPDATE. For internal steps that already know which refund they work on. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from Refund r where r.id = :id")
    Optional<Refund> lockById(UUID id);
}
