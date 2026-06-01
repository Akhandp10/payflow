package com.payflow.reporting;

import com.payflow.common.error.ApiException;
import com.payflow.common.security.MerchantId;
import com.payflow.order.OrderStatus;
import com.payflow.outbox.EventType;
import com.payflow.outbox.OutboxService;
import com.payflow.payment.PaymentStatus;
import com.payflow.refund.RefundStatus;
import com.payflow.reporting.Reports.Attention;
import com.payflow.reporting.Reports.Day;
import com.payflow.reporting.Reports.LedgerRow;
import com.payflow.reporting.Reports.OrderDetail;
import com.payflow.reporting.Reports.OrderRow;
import com.payflow.reporting.Reports.Overview;
import com.payflow.reporting.Reports.Page;
import com.payflow.reporting.Reports.PaymentDetail;
import com.payflow.reporting.Reports.PaymentRow;
import com.payflow.reporting.Reports.RefundRow;
import com.payflow.reporting.Reports.TimelineEvent;
import com.payflow.reporting.Reports.TimelineRow;
import com.payflow.reporting.Reports.WebhookRow;
import jakarta.validation.Valid;
import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import java.util.function.ToLongFunction;
import org.springdoc.core.annotations.ParameterObject;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** The dashboard's lists, statistics and details. */
@RestController
@RequestMapping("/dashboard")
@Transactional(readOnly = true)
class ReportController {

    static final int MAX_DAYS = 366;
    static final int MAX_CSV_ROWS = 10_000;

    /** @param tenantId the value a merchant's Hookline endpoint must use to receive these events */
    record WebhookInfo(boolean publishing, UUID tenantId, List<String> eventTypes, List<WebhookRow> recent) {
    }

    private final ReportStore store;
    private final OutboxService outbox;

    ReportController(ReportStore store, OutboxService outbox) {
        this.store = store;
        this.outbox = outbox;
    }

    @GetMapping("/overview")
    Overview overview(
            @MerchantId UUID merchantId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
            @RequestParam(defaultValue = "UTC") ZoneId zone) {
        long days = ChronoUnit.DAYS.between(from, to) + 1;
        if (days < 1 || days > MAX_DAYS) {
            throw ApiException.badRequest("Choose between 1 and " + MAX_DAYS + " days");
        }
        List<Day> all = store.days(merchantId, from, to, zone);
        return new Overview(sum(all, Day::volume), sum(all, Day::succeeded), sum(all, Day::failed),
                sum(all, Day::refunded), sum(all, Day::refunds), all);
    }

    @GetMapping("/payments")
    Page<PaymentRow> payments(@MerchantId UUID merchantId, @RequestParam(required = false) PaymentStatus status,
            @Valid @ParameterObject ListFilter filter) {
        return store.payments(merchantId, status, filter);
    }

    /** The same filters as the list, but every page at once. */
    @GetMapping(value = "/payments/export", produces = "text/csv")
    ResponseEntity<String> exportPayments(@MerchantId UUID merchantId,
            @RequestParam(required = false) PaymentStatus status, @Valid @ParameterObject ListFilter filter) {
        Page<PaymentRow> payments = store.payments(merchantId, status, filter.withPage(0, MAX_CSV_ROWS));
        if (payments.hasNext()) {
            throw ApiException.badRequest("That is " + payments.total() + " payments. Choose fewer days to export at most "
                    + MAX_CSV_ROWS);
        }
        return ResponseEntity.ok()
                .contentType(new MediaType("text", "csv", StandardCharsets.UTF_8))
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename("payflow-payments.csv").build().toString())
                .body(PaymentCsv.write(payments.items(), filter.zone()));
    }

    @GetMapping("/payments/{id}/detail")
    PaymentDetail payment(@MerchantId UUID merchantId, @PathVariable UUID id) {
        PaymentRow payment = store.payment(merchantId, id);
        if (payment == null) {
            throw ApiException.notFound("Payment not found");
        }
        OrderRow order = store.order(merchantId, payment.orderId());
        List<RefundRow> refunds = store.refundsOf(merchantId, List.of(id));
        List<WebhookRow> webhooks = store.webhooksOf(merchantId, List.of(id));
        return new PaymentDetail(payment, timeline(order, List.of(payment), refunds, webhooks),
                store.entriesOf(merchantId, List.of(id)), refunds, webhooks);
    }

    /** @param refunded true: only orders with a refund, false: only orders without one */
    @GetMapping("/orders")
    Page<OrderRow> orders(@MerchantId UUID merchantId, @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) Boolean refunded, @Valid @ParameterObject ListFilter filter) {
        return store.orders(merchantId, status, refunded, filter);
    }

    @GetMapping("/orders/{id}/detail")
    OrderDetail order(@MerchantId UUID merchantId, @PathVariable UUID id) {
        OrderRow order = store.order(merchantId, id);
        if (order == null) {
            throw ApiException.notFound("Order not found");
        }
        List<PaymentRow> payments = store.paymentsOf(merchantId, id);
        List<UUID> paymentIds = payments.stream().map(PaymentRow::id).toList();
        List<RefundRow> refunds = store.refundsOf(merchantId, paymentIds);
        List<WebhookRow> webhooks = store.webhooksOf(merchantId, paymentIds);
        return new OrderDetail(order, payments, timeline(order, payments, refunds, webhooks),
                store.entriesOf(merchantId, paymentIds), refunds, webhooks);
    }

    @GetMapping("/attention")
    Attention attention(@MerchantId UUID merchantId) {
        return store.attention(merchantId);
    }

    @GetMapping("/refunds")
    Page<RefundRow> refunds(@MerchantId UUID merchantId, @RequestParam(required = false) RefundStatus status,
            @Valid @ParameterObject ListFilter filter) {
        return store.refunds(merchantId, status, filter);
    }

    @GetMapping("/ledger")
    Page<LedgerRow> ledger(@MerchantId UUID merchantId, @Valid @ParameterObject ListFilter filter) {
        return store.ledger(merchantId, filter);
    }

    @GetMapping("/webhooks")
    WebhookInfo webhooks(@MerchantId UUID merchantId) {
        List<String> types = Arrays.stream(EventType.values()).map(EventType::wireName).toList();
        return new WebhookInfo(outbox.isPublishing(), merchantId, types, store.recentWebhooks(merchantId));
    }

    /** Oldest first. */
    private static List<TimelineRow> timeline(OrderRow order, List<PaymentRow> payments, List<RefundRow> refunds,
            List<WebhookRow> webhooks) {
        List<TimelineRow> events = new ArrayList<>();
        events.add(new TimelineRow(TimelineEvent.ORDER_CREATED, order.createdAt(), order.amount(), null));
        if (order.status() == OrderStatus.EXPIRED) {
            events.add(new TimelineRow(TimelineEvent.ORDER_EXPIRED, order.expiresAt(), order.amount(), null));
        }
        for (PaymentRow payment : payments) {
            events.add(new TimelineRow(TimelineEvent.PAYMENT_STARTED, payment.createdAt(), payment.amount(), null));
            if (payment.completedAt() != null) {
                events.add(new TimelineRow(payment.status() == PaymentStatus.SUCCEEDED
                        ? TimelineEvent.PAYMENT_SUCCEEDED : TimelineEvent.PAYMENT_FAILED,
                        payment.completedAt(), payment.amount(), null));
            }
        }
        for (RefundRow refund : refunds) {
            events.add(new TimelineRow(TimelineEvent.REFUND_STARTED, refund.createdAt(), refund.amount(), null));
            if (refund.completedAt() != null) {
                events.add(new TimelineRow(refund.status() == RefundStatus.SUCCEEDED
                        ? TimelineEvent.REFUND_SUCCEEDED : TimelineEvent.REFUND_FAILED,
                        refund.completedAt(), refund.amount(), null));
            }
        }
        for (WebhookRow webhook : webhooks) {
            if (webhook.publishedAt() != null) {
                events.add(new TimelineRow(TimelineEvent.WEBHOOK_SENT, webhook.publishedAt(), 0, webhook.type()));
            }
        }
        events.sort(Comparator.comparing(TimelineRow::at)); // keeps the order above for equal times
        return events;
    }

    private static long sum(List<Day> days, ToLongFunction<Day> value) {
        return days.stream().mapToLong(value).sum();
    }
}
