package com.payflow.payment;

import com.payflow.bank.BankReconciler;
import com.payflow.common.Batches;
import java.time.Instant;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/** Finishes payments that are stuck in PROCESSING after a bank timeout or a crash. */
@Component
class PaymentReconciliationJob {

    private final PaymentRepository payments;
    private final PaymentTransactions transactions;
    private final BankReconciler reconciler;

    PaymentReconciliationJob(
            PaymentRepository payments, PaymentTransactions transactions, BankReconciler reconciler) {
        this.payments = payments;
        this.transactions = transactions;
        this.reconciler = reconciler;
    }

    /** Not transactional: the bank is asked first, and complete() then opens its own transaction. */
    @Scheduled(fixedDelayString = "${payflow.reconciliation.interval}")
    void reconcile() {
        Instant createdBefore = reconciler.createdBefore();
        Batches.forEach(
                after -> payments.findTop100ByStatusAndCreatedAtBeforeAndIdGreaterThanOrderById(
                        PaymentStatus.PROCESSING, createdBefore, after),
                Payment::getId,
                payment -> reconciler.resolve(payment.getId(), payment.getCreatedAt())
                        .ifPresent(result -> transactions.complete(payment.getId(), result)));
    }
}
