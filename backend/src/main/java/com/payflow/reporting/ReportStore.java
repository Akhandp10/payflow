package com.payflow.reporting;

import com.payflow.ledger.Account;
import com.payflow.ledger.Direction;
import com.payflow.ledger.LedgerTransactionType;
import com.payflow.order.OrderStatus;
import com.payflow.payment.PaymentStatus;
import com.payflow.refund.RefundStatus;
import com.payflow.reporting.Reports.Attention;
import com.payflow.reporting.Reports.Day;
import com.payflow.reporting.Reports.EntryRow;
import com.payflow.reporting.Reports.LedgerRow;
import com.payflow.reporting.Reports.OrderRow;
import com.payflow.reporting.Reports.Page;
import com.payflow.reporting.Reports.PaymentRow;
import com.payflow.reporting.Reports.RefundRow;
import com.payflow.reporting.Reports.WebhookRow;
import com.payflow.reporting.Reports.WebhookStatus;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * Read-only queries for the dashboard. Its pages combine orders, payments, refunds and the ledger,
 * so this is the one place that reads other modules' tables. It never changes anything, and every
 * query is limited to one merchant.
 */
@Repository
class ReportStore {

    /** Shared by all lists. A filter that was not chosen is null and matches everything. */
    private static final String DATES = """
             AND (CAST(:start AS timestamptz) IS NULL OR %1$s.created_at >= CAST(:start AS timestamptz))
             AND (CAST(:end AS timestamptz) IS NULL OR %1$s.created_at < CAST(:end AS timestamptz))
            """;

    /** Finds the start of an ID, or any part of the receipt. LIKE is avoided, so % and _ are ordinary text. */
    private static final String SEARCH = """
             AND (CAST(:q AS text) IS NULL
                  OR starts_with(CAST(%1$s.id AS text), lower(CAST(:q AS text)))
                  OR starts_with(CAST(o.id AS text), lower(CAST(:q AS text)))
                  OR strpos(lower(o.receipt), lower(CAST(:q AS text))) > 0)
            """;

    private static final String STATUS = " AND (CAST(:status AS text) IS NULL OR %1$s.status = CAST(:status AS text)) ";

    private static final String ORDER = """
            SELECT o.*, count(*) OVER () AS total
            FROM (SELECT o.*, (SELECT coalesce(sum(r.amount), 0)
                               FROM refunds r JOIN payments p ON p.id = r.payment_id
                               WHERE p.order_id = o.id AND r.status = 'SUCCEEDED') AS refunded
                  FROM orders o WHERE o.merchant_id = :merchantId) o
            WHERE true
            """;

    private static final String PAYMENT = """
            SELECT p.id, p.order_id, o.receipt, p.amount, p.fee, p.status, p.created_at, p.completed_at,
                   (SELECT coalesce(sum(r.amount), 0) FROM refunds r
                    WHERE r.payment_id = p.id AND r.status = 'SUCCEEDED') AS refunded,
                   count(*) OVER () AS total
            FROM payments p JOIN orders o ON o.id = p.order_id
            WHERE p.merchant_id = :merchantId
            """;

    private static final String REFUND = """
            SELECT r.id, r.payment_id, o.receipt, r.amount, r.status, r.created_at, r.completed_at,
                   count(*) OVER () AS total
            FROM refunds r JOIN payments p ON p.id = r.payment_id JOIN orders o ON o.id = p.order_id
            WHERE r.merchant_id = :merchantId
            """;

    private static final String WEBHOOK = """
            SELECT id, type, payment_id, status, attempts, created_at, published_at
            FROM outbox_events WHERE merchant_id = :merchantId
            """;

    private final JdbcClient jdbc;

    ReportStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Page<PaymentRow> payments(UUID merchantId, PaymentStatus status, ListFilter filter) {
        String sql = PAYMENT + STATUS.formatted("p") + DATES.formatted("p") + SEARCH.formatted("p")
                + " ORDER BY p.created_at DESC, p.id LIMIT :limit OFFSET :offset";
        return page(sql, merchantId, name(status), null, filter, ReportStore::payment);
    }

    /** @param refunded true for orders with a refund, false for orders without one, null for all */
    Page<OrderRow> orders(UUID merchantId, OrderStatus status, Boolean refunded, ListFilter filter) {
        String sql = ORDER + STATUS.formatted("o") + DATES.formatted("o") + SEARCH.formatted("o") + """
                 AND (CAST(:refunded AS boolean) IS NULL OR (o.refunded > 0) = CAST(:refunded AS boolean))
                 ORDER BY o.created_at DESC, o.id LIMIT :limit OFFSET :offset
                """;
        return page(sql, merchantId, name(status), refunded, filter, ReportStore::order);
    }

    Page<RefundRow> refunds(UUID merchantId, RefundStatus status, ListFilter filter) {
        String sql = REFUND + STATUS.formatted("r") + DATES.formatted("r")
                + SEARCH.formatted("r").replace("CAST(o.id AS text)", "CAST(p.id AS text)")
                + " ORDER BY r.created_at DESC, r.id LIMIT :limit OFFSET :offset";
        return page(sql, merchantId, name(status), null, filter, ReportStore::refund);
    }

    /** The running balance is calculated over all entries first, and only then filtered. */
    Page<LedgerRow> ledger(UUID merchantId, ListFilter filter) {
        String sql = """
                SELECT l.*, count(*) OVER () AS total
                FROM (SELECT e.id, t.type, t.created_at,
                             CASE t.type WHEN 'PAYMENT' THEN t.reference_id WHEN 'REFUND' THEN r.payment_id END
                                 AS payment_id,
                             CASE e.direction WHEN 'CREDIT' THEN e.amount ELSE -e.amount END AS change,
                             CAST(sum(CASE e.direction WHEN 'CREDIT' THEN e.amount ELSE -e.amount END)
                                 OVER (ORDER BY e.id) AS bigint) AS balance_after
                      FROM ledger_entries e
                      JOIN accounts a ON a.id = e.account_id
                      JOIN ledger_transactions t ON t.id = e.transaction_id
                      LEFT JOIN refunds r ON t.type = 'REFUND' AND r.id = t.reference_id
                      WHERE a.type = 'MERCHANT_PAYABLE' AND a.merchant_id = :merchantId) l
                WHERE CAST(:status AS text) IS NULL AND CAST(:q AS text) IS NULL -- not offered for this list
                """ + DATES.formatted("l") + " ORDER BY l.id DESC LIMIT :limit OFFSET :offset";
        return page(sql, merchantId, null, null, filter.withoutSearch(), (rs, row) -> new LedgerRow(
                rs.getLong("id"), LedgerTransactionType.valueOf(rs.getString("type")), id(rs, "payment_id"),
                rs.getLong("change"), rs.getLong("balance_after"), time(rs, "created_at")));
    }

    // ---- one order or payment ----

    PaymentRow payment(UUID merchantId, UUID paymentId) {
        return jdbc.sql(PAYMENT + " AND p.id = :paymentId")
                .param("merchantId", merchantId).param("paymentId", paymentId)
                .query(ReportStore::payment).optional().orElse(null);
    }

    OrderRow order(UUID merchantId, UUID orderId) {
        return jdbc.sql(ORDER + " AND o.id = :orderId")
                .param("merchantId", merchantId).param("orderId", orderId)
                .query(ReportStore::order).optional().orElse(null);
    }

    /** Every attempt to pay an order, newest first. */
    List<PaymentRow> paymentsOf(UUID merchantId, UUID orderId) {
        return jdbc.sql(PAYMENT + " AND p.order_id = :orderId ORDER BY p.created_at DESC, p.id")
                .param("merchantId", merchantId).param("orderId", orderId)
                .query(ReportStore::payment).list();
    }

    List<RefundRow> refundsOf(UUID merchantId, List<UUID> paymentIds) {
        return paymentIds.isEmpty() ? List.of()
                : jdbc.sql(REFUND + " AND r.payment_id IN (:paymentIds) ORDER BY r.created_at")
                        .param("merchantId", merchantId).param("paymentIds", paymentIds)
                        .query(ReportStore::refund).list();
    }

    /** All lines of the ledger transactions of these payments and their refunds. */
    List<EntryRow> entriesOf(UUID merchantId, List<UUID> paymentIds) {
        return paymentIds.isEmpty() ? List.of() : jdbc.sql("""
                SELECT e.id, t.type, a.type AS account, e.direction, e.amount, t.created_at
                FROM ledger_transactions t
                JOIN ledger_entries e ON e.transaction_id = t.id
                JOIN accounts a ON a.id = e.account_id
                WHERE (t.type = 'PAYMENT' AND t.reference_id IN
                           (SELECT id FROM payments WHERE id IN (:paymentIds) AND merchant_id = :merchantId))
                   OR (t.type = 'REFUND' AND t.reference_id IN
                           (SELECT id FROM refunds WHERE payment_id IN (:paymentIds) AND merchant_id = :merchantId))
                ORDER BY e.id
                """)
                .param("merchantId", merchantId).param("paymentIds", paymentIds)
                .query((rs, row) -> new EntryRow(rs.getLong("id"), LedgerTransactionType.valueOf(rs.getString("type")),
                        Account.Type.valueOf(rs.getString("account")), Direction.valueOf(rs.getString("direction")),
                        rs.getLong("amount"), time(rs, "created_at")))
                .list();
    }

    List<WebhookRow> webhooksOf(UUID merchantId, List<UUID> paymentIds) {
        return paymentIds.isEmpty() ? List.of()
                : jdbc.sql(WEBHOOK + " AND payment_id IN (:paymentIds) ORDER BY created_at, id")
                        .param("merchantId", merchantId).param("paymentIds", paymentIds)
                        .query(ReportStore::webhook).list();
    }

    Attention attention(UUID merchantId) {
        return jdbc.sql("""
                SELECT (SELECT count(*) FROM payments WHERE merchant_id = :merchantId AND status = 'PROCESSING')
                           AS processing,
                       (SELECT count(*) FROM refunds WHERE merchant_id = :merchantId AND status = 'PENDING')
                           AS pending_refunds,
                       count(*) FILTER (WHERE status = 'PENDING' AND last_error IS NOT NULL) AS retrying,
                       min(available_at) FILTER (WHERE status = 'PENDING' AND last_error IS NOT NULL) AS next_attempt,
                       count(*) FILTER (WHERE status = 'FAILED') AS failed,
                       NOT EXISTS (
                           SELECT 1 FROM ledger_entries e
                           WHERE e.transaction_id IN (
                               SELECT mine.transaction_id FROM ledger_entries mine
                               JOIN accounts a ON a.id = mine.account_id WHERE a.merchant_id = :merchantId)
                           GROUP BY e.transaction_id
                           HAVING sum(CASE e.direction WHEN 'DEBIT' THEN e.amount ELSE -e.amount END) <> 0) AS balanced
                FROM outbox_events WHERE merchant_id = :merchantId AND status <> 'PUBLISHED'
                """)
                .param("merchantId", merchantId)
                .query((rs, row) -> new Attention(rs.getLong("processing"), rs.getLong("pending_refunds"),
                        rs.getLong("retrying"), time(rs, "next_attempt"), rs.getLong("failed"),
                        rs.getBoolean("balanced")))
                .single();
    }

    List<WebhookRow> recentWebhooks(UUID merchantId) {
        return jdbc.sql(WEBHOOK + " ORDER BY created_at DESC, id LIMIT 10")
                .param("merchantId", merchantId)
                .query(ReportStore::webhook).list();
    }

    // ---- statistics ----

    /**
     * One row per day, also for days without payments. Java works out when each day starts, because
     * that depends on the user's time zone and on summer time.
     */
    List<Day> days(UUID merchantId, LocalDate from, LocalDate to, ZoneId zone) {
        String starts = from.datesUntil(to.plusDays(2))
                .map(day -> day.atStartOfDay(zone).toOffsetDateTime().toString())
                .collect(Collectors.joining(","));
        return jdbc.sql("""
                WITH days AS (
                    SELECT n, starts_at, lead(starts_at) OVER (ORDER BY n) AS ends_at
                    FROM unnest(CAST(string_to_array(:starts, ',') AS timestamptz[])) WITH ORDINALITY AS d (starts_at, n)
                )
                SELECT n, p.volume, p.succeeded, p.failed, r.refunded, r.refunds
                FROM days
                CROSS JOIN LATERAL (
                    SELECT coalesce(sum(amount) FILTER (WHERE status = 'SUCCEEDED'), 0) AS volume,
                           count(*) FILTER (WHERE status = 'SUCCEEDED') AS succeeded,
                           count(*) FILTER (WHERE status = 'FAILED') AS failed
                    FROM payments
                    WHERE merchant_id = :merchantId AND created_at >= starts_at AND created_at < ends_at) p
                CROSS JOIN LATERAL (
                    SELECT coalesce(sum(amount), 0) AS refunded, count(*) AS refunds
                    FROM refunds
                    WHERE merchant_id = :merchantId AND status = 'SUCCEEDED'
                      AND created_at >= starts_at AND created_at < ends_at) r
                WHERE ends_at IS NOT NULL
                ORDER BY n
                """)
                .param("starts", starts)
                .param("merchantId", merchantId)
                .query((rs, row) -> new Day(from.plusDays(rs.getLong("n") - 1), rs.getLong("volume"),
                        rs.getLong("succeeded"), rs.getLong("failed"), rs.getLong("refunded"), rs.getLong("refunds")))
                .list();
    }

    // ---- helpers ----

    private <T> Page<T> page(String sql, UUID merchantId, String status, Boolean refunded, ListFilter filter,
            RowMapper<T> mapper) {
        AtomicLong total = new AtomicLong();
        List<T> items = jdbc.sql(sql)
                .param("merchantId", merchantId)
                .param("status", status, Types.VARCHAR)
                .param("refunded", refunded, Types.BOOLEAN)
                .param("q", filter.q(), Types.VARCHAR)
                .param("start", filter.start(), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("end", filter.end(), Types.TIMESTAMP_WITH_TIMEZONE)
                .param("limit", filter.size())
                .param("offset", (long) filter.page() * filter.size())
                .query((rs, row) -> {
                    total.set(rs.getLong("total"));
                    return mapper.mapRow(rs, row);
                })
                .list();
        boolean hasNext = (filter.page() + 1L) * filter.size() < total.get();
        return new Page<>(items, total.get(), hasNext);
    }

    private static OrderRow order(ResultSet rs, int row) throws SQLException {
        return new OrderRow(id(rs, "id"), rs.getLong("amount"), rs.getLong("refunded"), rs.getString("receipt"),
                OrderStatus.valueOf(rs.getString("status")), rs.getString("public_token"), time(rs, "created_at"),
                time(rs, "expires_at"));
    }

    private static PaymentRow payment(ResultSet rs, int row) throws SQLException {
        return new PaymentRow(id(rs, "id"), id(rs, "order_id"), rs.getString("receipt"), rs.getLong("amount"),
                rs.getLong("fee"), rs.getLong("refunded"), PaymentStatus.valueOf(rs.getString("status")),
                time(rs, "created_at"), time(rs, "completed_at"));
    }

    private static RefundRow refund(ResultSet rs, int row) throws SQLException {
        return new RefundRow(id(rs, "id"), id(rs, "payment_id"), rs.getString("receipt"), rs.getLong("amount"),
                RefundStatus.valueOf(rs.getString("status")), time(rs, "created_at"), time(rs, "completed_at"));
    }

    private static WebhookRow webhook(ResultSet rs, int row) throws SQLException {
        return new WebhookRow(id(rs, "id"), rs.getString("type"), id(rs, "payment_id"),
                WebhookStatus.valueOf(rs.getString("status")), rs.getInt("attempts"), time(rs, "created_at"),
                time(rs, "published_at"));
    }

    private static UUID id(ResultSet rs, String column) throws SQLException {
        return rs.getObject(column, UUID.class);
    }

    private static Instant time(ResultSet rs, String column) throws SQLException {
        OffsetDateTime time = rs.getObject(column, OffsetDateTime.class);
        return time == null ? null : time.toInstant();
    }

    private static String name(Enum<?> status) {
        return status == null ? null : status.name();
    }
}
