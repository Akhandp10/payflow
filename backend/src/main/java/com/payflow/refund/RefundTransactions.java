package com.payflow.refund;

import com.payflow.bank.Bank;
import com.payflow.common.error.ApiException;
import com.payflow.idempotency.IdempotencyService;
import com.payflow.idempotency.SavedResponse;
import com.payflow.ledger.Account;
import com.payflow.ledger.Entry;
import com.payflow.ledger.LedgerService;
import com.payflow.ledger.LedgerTransactionType;
import com.payflow.outbox.EventType;
import com.payflow.outbox.OutboxService;
import com.payflow.payment.PaymentService;
import com.payflow.payment.PaymentView;
import java.time.Clock;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** The two database transactions around the bank call, like PaymentTransactions. */
@Component
class RefundTransactions {

    /** Everything that makes two refund requests "the same". */
    private record Fingerprint(UUID paymentId, long amount) {
    }

    private final RefundRepository refunds;
    private final PaymentService payments;
    private final LedgerService ledger;
    private final IdempotencyService idempotency;
    private final OutboxService outbox;
    private final Clock clock;

    RefundTransactions(RefundRepository refunds, PaymentService payments, LedgerService ledger,
            IdempotencyService idempotency, OutboxService outbox, Clock clock) {
        this.refunds = refunds;
        this.payments = payments;
        this.ledger = ledger;
        this.idempotency = idempotency;
        this.outbox = outbox;
        this.clock = clock;
    }

    /** Transaction 1: reserves the amount as a PENDING refund before any money can move. */
    @Transactional
    IdempotencyService.Started begin(UUID merchantId, UUID paymentId, String key, long amount) {
        Fingerprint request = new Fingerprint(paymentId, amount);
        return idempotency.begin(merchantId, "refunds.create", key, request, () -> {
            // Parallel refunds of one payment queue here, so each sum includes the refunds before it
            PaymentView payment = payments.lockForRefund(merchantId, paymentId);
            long available = payment.amount() - refunds.sumReserved(paymentId);
            if (amount > available) {
                throw ApiException.conflict("Only " + available + " paise can still be refunded");
            }
            return refunds.save(new Refund(paymentId, merchantId, amount, clock.instant())).getId();
        });
    }

    /** Transaction 2: records the bank's answer. Safe to call many times and from many threads. */
    @Transactional
    SavedResponse complete(UUID refundId, Bank.Result result) {
        Refund refund = refunds.lockById(refundId).orElseThrow();
        if (refund.getStatus() != RefundStatus.PENDING) {
            return idempotency.savedResponse(refundId);
        }
        if (result == Bank.Result.APPROVED) {
            refund.succeed(clock.instant());
            // The merchant pays back the full amount. Our fee is not returned.
            ledger.post(LedgerTransactionType.REFUND, refundId, List.of(
                    Entry.debit(Account.merchantPayable(refund.getMerchantId()), refund.getAmount()),
                    Entry.credit(Account.bankClearing(), refund.getAmount())));
            outbox.append(refund.getMerchantId(), refund.getPaymentId(), EventType.REFUND_SUCCEEDED,
                    RefundEvent.of(refund));
        } else {
            refund.fail(clock.instant());
        }
        return idempotency.complete(refundId, HttpStatus.CREATED.value(), RefundView.of(refund));
    }
}
