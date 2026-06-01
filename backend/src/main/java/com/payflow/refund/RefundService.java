package com.payflow.refund;

import com.payflow.bank.Bank;
import com.payflow.bank.BankTimeoutException;
import com.payflow.idempotency.IdempotencyService;
import com.payflow.idempotency.SavedResponse;
import com.payflow.payment.PaymentService;
import java.util.List;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Slice;
import org.springframework.stereotype.Service;

@Service
public class RefundService {

    private static final Logger log = LoggerFactory.getLogger(RefundService.class);

    record RefundPage(List<RefundView> items, boolean hasNext) {
    }

    private final RefundRepository refunds;
    private final RefundTransactions transactions;
    private final PaymentService payments;
    private final IdempotencyService idempotency;
    private final Bank bank;

    RefundService(RefundRepository refunds, RefundTransactions transactions, PaymentService payments,
            IdempotencyService idempotency, Bank bank) {
        this.refunds = refunds;
        this.transactions = transactions;
        this.payments = payments;
        this.idempotency = idempotency;
        this.bank = bank;
    }

    /** Not transactional on purpose: no database transaction may be open during the bank call. */
    SavedResponse refund(UUID merchantId, UUID paymentId, String idempotencyKey, long amount) {
        IdempotencyService.Started started = transactions.begin(merchantId, paymentId, idempotencyKey, amount);
        UUID refundId = started.resourceId();

        if (started.savedResponse() != null) {
            return started.savedResponse();
        }
        if (!started.isNew()) {
            return unfinished(refundId); // the first request owns the bank call, so never call it again here
        }

        Bank.Result result;
        try {
            result = bank.refund(refundId, amount);
        } catch (BankTimeoutException e) {
            log.warn("Refund {} stays PENDING: {}", refundId, e.getMessage());
            return unfinished(refundId);
        } catch (RuntimeException e) {
            // Any other error also means we do not know whether the money moved
            log.error("Refund {} stays PENDING after a bank error", refundId, e);
            return unfinished(refundId);
        }
        return transactions.complete(refundId, result);
    }

    List<RefundView> list(UUID merchantId, UUID paymentId) {
        payments.get(merchantId, paymentId); // 404 if the payment is not this merchant's
        return refunds.findByPaymentIdAndMerchantIdOrderByCreatedAtDesc(paymentId, merchantId).stream()
                .map(RefundView::of)
                .toList();
    }

    RefundPage listAll(UUID merchantId, int page, int size) {
        Slice<Refund> slice = refunds.findByMerchantIdOrderByCreatedAtDescId(merchantId, PageRequest.of(page, size));
        return new RefundPage(slice.map(RefundView::of).getContent(), slice.hasNext());
    }

    private SavedResponse unfinished(UUID refundId) {
        return idempotency.unfinished(RefundView.of(refunds.findById(refundId).orElseThrow()));
    }
}
