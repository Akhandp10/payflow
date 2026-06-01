package com.payflow.reporting;

import com.payflow.ledger.Account;
import com.payflow.ledger.Direction;
import com.payflow.ledger.LedgerTransactionType;
import com.payflow.order.OrderStatus;
import com.payflow.payment.PaymentStatus;
import com.payflow.refund.RefundStatus;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** What the dashboard's pages show. Every amount is in paise. */
final class Reports {

    private Reports() {
    }

    record Page<T>(List<T> items, long total, boolean hasNext) {
    }

    record PaymentRow(UUID id, UUID orderId, String receipt, long amount, long fee, long refunded,
            PaymentStatus status, Instant createdAt, Instant completedAt) {
    }

    /**
     * @param status   as stored: a refund does not change it
     * @param refunded successful refunds only
     */
    record OrderRow(UUID id, long amount, long refunded, String receipt, OrderStatus status, String checkoutToken,
            Instant createdAt, Instant expiresAt) {
    }

    record RefundRow(UUID id, UUID paymentId, String receipt, long amount, RefundStatus status,
            Instant createdAt, Instant completedAt) {
    }

    /**
     * One change of the merchant's balance.
     *
     * @param paymentId    the payment it belongs to, or null for a reversal
     * @param change       positive if the balance went up
     * @param balanceAfter the balance right after this entry
     */
    record LedgerRow(long id, LedgerTransactionType type, UUID paymentId, long change, long balanceAfter,
            Instant createdAt) {
    }

    /** One line of a ledger transaction, on any account. */
    record EntryRow(long id, LedgerTransactionType type, Account.Type account, Direction direction, long amount,
            Instant createdAt) {
    }

    enum WebhookStatus {
        /** Saved, and waiting to be sent to Hookline. */
        PENDING,
        /** Hookline has accepted it. PayFlow does not know whether the merchant's server got it. */
        PUBLISHED,
        FAILED
    }

    record WebhookRow(UUID id, String type, UUID paymentId, WebhookStatus status, int attempts, Instant createdAt,
            Instant publishedAt) {
    }

    /** @param volume successful payments, before fees and refunds */
    record Day(LocalDate date, long volume, long succeeded, long failed, long refunded, long refunds) {
    }

    record Overview(long volume, long succeeded, long failed, long refunded, long refunds, List<Day> days) {
    }

    enum TimelineEvent {
        ORDER_CREATED,
        ORDER_EXPIRED,
        PAYMENT_STARTED,
        PAYMENT_SUCCEEDED,
        PAYMENT_FAILED,
        REFUND_STARTED,
        REFUND_SUCCEEDED,
        REFUND_FAILED,
        /** Hookline accepted the event. We do not know when the merchant's server got it. */
        WEBHOOK_SENT
    }

    /** @param detail the event type of a webhook, otherwise null */
    record TimelineRow(TimelineEvent event, Instant at, long amount, String detail) {
    }

    /** @param payments every attempt, newest first */
    record OrderDetail(OrderRow order, List<PaymentRow> payments, List<TimelineRow> timeline, List<EntryRow> ledger,
            List<RefundRow> refunds, List<WebhookRow> webhooks) {
    }

    /**
     * What a merchant should know about right now.
     *
     * @param retryingWebhooks events that Hookline did not accept at the first attempt
     * @param nextAttemptAt    when the next of them is sent again, or null
     * @param ledgerBalanced   debits equal credits in every transaction of this merchant
     */
    record Attention(long processingPayments, long pendingRefunds, long retryingWebhooks, Instant nextAttemptAt,
            long failedWebhooks, boolean ledgerBalanced) {
    }

    record PaymentDetail(PaymentRow payment, List<TimelineRow> timeline, List<EntryRow> ledger,
            List<RefundRow> refunds, List<WebhookRow> webhooks) {
    }
}
