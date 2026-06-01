package com.payflow.payment;

import com.payflow.bank.Bank;
import com.payflow.bank.BankTimeoutException;
import com.payflow.common.error.ApiException;
import com.payflow.idempotency.IdempotencyService;
import com.payflow.idempotency.SavedResponse;
import com.payflow.order.CheckoutOrder;
import com.payflow.order.OrderService;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class PaymentService {

    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);

    record PaymentPage(List<PaymentView> items, boolean hasNext) {
    }

    private final PaymentRepository payments;
    private final PaymentTransactions transactions;
    private final OrderService orders;
    private final IdempotencyService idempotency;
    private final Bank bank;

    PaymentService(PaymentRepository payments, PaymentTransactions transactions, OrderService orders,
            IdempotencyService idempotency, Bank bank) {
        this.payments = payments;
        this.transactions = transactions;
        this.orders = orders;
        this.idempotency = idempotency;
        this.bank = bank;
    }

    /** Not transactional on purpose: no database transaction may be open during the bank call. */
    SavedResponse pay(String orderToken, String idempotencyKey, Bank.TestOutcome outcome) {
        CheckoutOrder order = orders.getByToken(orderToken);
        IdempotencyService.Started started = transactions.begin(order, idempotencyKey, outcome);
        UUID paymentId = started.resourceId();

        if (started.savedResponse() != null) {
            return started.savedResponse();
        }
        if (!started.isNew()) {
            return unfinished(paymentId); // the first request owns the bank call, so never call it again here
        }

        Bank.Result result;
        try {
            result = bank.charge(paymentId, order.amount(), outcome);
        } catch (BankTimeoutException e) {
            log.warn("Payment {} stays PROCESSING: {}", paymentId, e.getMessage());
            return unfinished(paymentId);
        } catch (RuntimeException e) {
            // Any other error also means we do not know whether the money moved
            log.error("Payment {} stays PROCESSING after a bank error", paymentId, e);
            return unfinished(paymentId);
        }
        return transactions.complete(paymentId, result);
    }

    private SavedResponse unfinished(UUID paymentId) {
        return idempotency.unfinished(CheckoutPayment.of(payments.findById(paymentId).orElseThrow()));
    }

    /** The customer's most recent attempt, so a reloaded checkout page knows where it was. */
    @Transactional(readOnly = true)
    Optional<CheckoutPayment> latestFor(UUID orderId) {
        return payments.findFirstByOrderIdOrderByCreatedAtDesc(orderId).map(CheckoutPayment::of);
    }

    @Transactional(readOnly = true)
    public PaymentView get(UUID merchantId, UUID paymentId) {
        return payments.findByIdAndMerchantId(paymentId, merchantId)
                .map(PaymentView::of)
                .orElseThrow(PaymentService::notFound);
    }

    @Transactional(readOnly = true)
    PaymentPage list(UUID merchantId, int page, int size) {
        Slice<Payment> slice =
                payments.findByMerchantIdOrderByCreatedAtDescId(merchantId, PageRequest.of(page, size));
        return new PaymentPage(slice.map(PaymentView::of).getContent(), slice.hasNext());
    }

    /** Locks the payment until the caller's transaction ends and checks that it can be refunded. */
    @Transactional(propagation = Propagation.MANDATORY)
    public PaymentView lockForRefund(UUID merchantId, UUID paymentId) {
        Payment payment = payments.lockByIdAndMerchantId(paymentId, merchantId)
                .orElseThrow(PaymentService::notFound);
        if (payment.getStatus() != PaymentStatus.SUCCEEDED) {
            throw ApiException.conflict("Only a succeeded payment can be refunded");
        }
        return PaymentView.of(payment);
    }

    private static ApiException notFound() {
        return ApiException.notFound("Payment not found");
    }
}
