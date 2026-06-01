package com.payflow.outbox;

import java.time.Duration;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Every method is a single short statement. Times come from the database, so all workers share one clock. */
@Repository
class OutboxStore {

    private final JdbcClient jdbc;

    OutboxStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    void insert(UUID id, UUID merchantId, UUID paymentId, String type, String payload) {
        jdbc.sql("""
                INSERT INTO outbox_events (id, merchant_id, payment_id, type, payload)
                VALUES (:id, :merchantId, :paymentId, :type, CAST(:payload AS jsonb))
                """)
                .param("id", id)
                .param("merchantId", merchantId)
                .param("paymentId", paymentId)
                .param("type", type)
                .param("payload", payload)
                .update();
    }

    /**
     * Takes due events and leases them to this worker. SKIP LOCKED makes parallel workers take
     * different events instead of waiting for each other. The row locks end with this statement;
     * from then on only the lease protects the events.
     */
    List<OutboxEvent> claim(int limit, Duration lease) {
        return jdbc.sql("""
                UPDATE outbox_events
                SET attempts = attempts + 1, available_at = now() + :lease * interval '1 millisecond'
                WHERE id IN (
                    SELECT id FROM outbox_events
                    WHERE status = 'PENDING' AND available_at <= now()
                    ORDER BY available_at
                    LIMIT :limit
                    FOR UPDATE SKIP LOCKED)
                RETURNING id, merchant_id, type, payload, attempts
                """)
                .param("limit", limit)
                .param("lease", lease.toMillis())
                .query((rs, row) -> new OutboxEvent(
                        rs.getObject("id", UUID.class),
                        rs.getObject("merchant_id", UUID.class),
                        rs.getString("type"),
                        rs.getString("payload"),
                        rs.getInt("attempts")))
                .list();
    }

    // The three updates below return false if the lease ran out and another worker has taken the
    // event since. The attempt number tells them apart, so an old result never replaces a newer one.

    boolean markPublished(OutboxEvent event) {
        return jdbc.sql("""
                UPDATE outbox_events SET status = 'PUBLISHED', published_at = now(), last_error = NULL
                WHERE id = :id AND attempts = :attempt AND status = 'PENDING'
                """)
                .param("id", event.id())
                .param("attempt", event.attempt())
                .update() == 1;
    }

    boolean retryLater(OutboxEvent event, Duration delay, String error) {
        return jdbc.sql("""
                UPDATE outbox_events
                SET available_at = now() + :delay * interval '1 millisecond', last_error = :error
                WHERE id = :id AND attempts = :attempt AND status = 'PENDING'
                """)
                .param("delay", delay.toMillis())
                .param("error", error)
                .param("id", event.id())
                .param("attempt", event.attempt())
                .update() == 1;
    }

    boolean markFailed(OutboxEvent event, String error) {
        return jdbc.sql("""
                UPDATE outbox_events SET status = 'FAILED', last_error = :error
                WHERE id = :id AND attempts = :attempt AND status = 'PENDING'
                """)
                .param("error", error)
                .param("id", event.id())
                .param("attempt", event.attempt())
                .update() == 1;
    }
}
