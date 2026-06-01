package com.payflow.refund;

import com.payflow.bank.BankReconciler;
import com.payflow.common.Batches;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Finishes refunds that are stuck in PENDING after a bank timeout or a crash. */
@Component
class RefundReconciliationJob {

    private final RefundRepository refunds;
    private final RefundTransactions transactions;
    private final BankReconciler reconciler;

    RefundReconciliationJob(RefundRepository refunds, RefundTransactions transactions, BankReconciler reconciler) {
        this.refunds = refunds;
        this.transactions = transactions;
        this.reconciler = reconciler;
    }

    /** Not transactional: the bank is asked first, and complete() then opens its own transaction. */
    @Scheduled(fixedDelayString = "${payflow.reconciliation.interval}")
    void reconcile() {
        Instant createdBefore = reconciler.createdBefore();
        Batches.forEach(
                after -> refunds.findTop100ByStatusAndCreatedAtBeforeAndIdGreaterThanOrderById(
                        RefundStatus.PENDING, createdBefore, after),
                Refund::getId,
                refund -> reconciler.resolve(refund.getId(), refund.getCreatedAt())
                        .ifPresent(result -> transactions.complete(refund.getId(), result)));
    }
}
