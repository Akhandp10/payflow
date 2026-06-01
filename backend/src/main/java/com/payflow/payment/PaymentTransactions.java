package com.payflow.payment;

import com.payflow.bank.Bank;
import com.payflow.common.error.ApiException;
import com.payflow.idempotency.IdempotencyService;
import com.payflow.idempotency.SavedResponse;
import com.payflow.ledger.Account;
import com.payflow.ledger.Entry;
import com.payflow.ledger.LedgerService;
import com.payflow.ledger.LedgerTransactionType;
import com.payflow.order.CheckoutOrder;
import com.payflow.order.OrderService;
import com.payflow.outbox.EventType;
import com.payflow.outbox.OutboxService;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * The two database transactions around the bank call. They are in their own class because
 * {@code @Transactional} has no effect when a class calls its own method.
 */
@Component
class PaymentTransactions {

    /** The payment has taken the money, or still may. */
    static final Set<PaymentStatus> ACTIVE = Set.of(PaymentStatus.PROCESSING, PaymentStatus.SUCCEEDED);

    /** Everything that makes two payment requests "the same". */
    private record Fingerprint(UUID orderId, Bank.TestOutcome outcome) {
    }

    private final PaymentRepository payments;
    private final OrderService orders;
    private final LedgerService ledger;
    private final IdempotencyService idempotency;
    private final OutboxService outbox;
    private final FeeCalculator fees;
    private final Clock clock;

    PaymentTransactions(PaymentRepository payments, OrderService orders, LedgerService ledger,
            IdempotencyService idempotency, OutboxService outbox, FeeCalculator fees, Clock clock) {
        this.payments = payments;
        this.orders = orders;
        this.ledger = ledger;
        this.idempotency = idempotency;
        this.outbox = outbox;
        this.fees = fees;
        this.clock = clock;
    }

    /** Transaction 1: saves the payment as PROCESSING before any money can move. */
    @Transactional
    IdempotencyService.Started begin(CheckoutOrder order, String key, Bank.TestOutcome outcome) {
        Fingerprint request = new Fingerprint(order.id(), outcome);
        return idempotency.begin(order.merchantId(), "payments.create", key, request, () -> {
            orders.lockForPayment(order.id());
            // Safe to check and then insert, because the order lock lets only one request in here.
            // The partial unique index would still stop a second payment if this check were wrong.
            if (payments.existsByOrderIdAndStatusIn(order.id(), ACTIVE)) {
                throw ApiException.conflict("Another payment for this order is in progress");
            }
            Payment payment = new Payment(
                    order.id(), order.merchantId(), order.amount(), fees.feeFor(order.amount()), clock.instant());
            return payments.save(payment).getId();
        });
    }

    /**
     * Transaction 2: records the bank's answer. Safe to call many times and from many threads:
     * callers queue on the locks, and only the first one finds the payment still PROCESSING.
     */
    @Transactional
    SavedResponse complete(UUID paymentId, Bank.Result result) {
        // Always lock the order before the payment, so two transactions cannot deadlock.
        // Only the order ID is read first: loading the whole payment here would leave an old
        // copy in the Hibernate session, and the locked read below would return that copy.
        UUID orderId = payments.findOrderId(paymentId).orElseThrow();
        orders.lockForUpdate(orderId);
        Payment payment = payments.lockById(paymentId).orElseThrow();
        if (payment.getStatus() != PaymentStatus.PROCESSING) {
            return idempotency.savedResponse(paymentId);
        }

        if (result == Bank.Result.APPROVED) {
            payment.succeed(clock.instant());
            orders.markPaid(orderId);
            ledger.post(LedgerTransactionType.PAYMENT, paymentId, entriesFor(payment));
            outbox.append(payment.getMerchantId(), paymentId, EventType.PAYMENT_SUCCEEDED,
                    PaymentEvent.of(payment));
        } else {
            payment.fail(clock.instant());
            outbox.append(payment.getMerchantId(), paymentId, EventType.PAYMENT_FAILED,
                    PaymentEvent.of(payment));
        }
        return idempotency.complete(paymentId, HttpStatus.CREATED.value(), CheckoutPayment.of(payment));
    }

    private static List<Entry> entriesFor(Payment payment) {
        List<Entry> entries = new ArrayList<>();
        entries.add(Entry.debit(Account.bankClearing(), payment.getAmount()));
        entries.add(Entry.credit(
                Account.merchantPayable(payment.getMerchantId()), payment.getAmount() - payment.getFee()));
        if (payment.getFee() > 0) { // tiny payments have no fee, and the ledger has no zero entries
            entries.add(Entry.credit(Account.feeRevenue(), payment.getFee()));
        }
        return entries;
    }
}
