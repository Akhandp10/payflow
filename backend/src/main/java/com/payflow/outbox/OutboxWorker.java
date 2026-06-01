package com.payflow.outbox;

import java.time.Duration;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Sends saved events: claim them, send them with no transaction open, record the result.
 * A crash after sending but before recording sends the event again, so delivery is "at least
 * once". The event ID is the idempotency key, which lets Hookline ignore the repeat.
 */
@Component
@ConditionalOnProperty("payflow.hookline.enabled")
class OutboxWorker {

    private static final Logger log = LoggerFactory.getLogger(OutboxWorker.class);

    static final int BATCH_SIZE = 10;
    static final int MAX_ATTEMPTS = 20;
    /** Must be longer than the slowest batch: 10 events x (2s to connect + 5s to answer). */
    static final Duration LEASE = Duration.ofMinutes(2);

    private final OutboxStore store;
    private final EventPublisher publisher;

    OutboxWorker(OutboxStore store, EventPublisher publisher) {
        this.store = store;
        this.publisher = publisher;
    }

    @Scheduled(fixedDelayString = "${payflow.outbox.poll-interval}")
    void publishDueEvents() {
        List<OutboxEvent> batch;
        do {
            batch = store.claim(BATCH_SIZE, LEASE);
            batch.forEach(this::publish);
        } while (!batch.isEmpty());
    }

    private void publish(OutboxEvent event) {
        boolean recorded;
        try {
            publisher.publish(event);
            recorded = store.markPublished(event);
        } catch (RuntimeException e) {
            recorded = recordFailure(event, e);
        }
        if (!recorded) {
            log.warn("Event {} attempt {} finished after its lease ran out", event.id(), event.attempt());
        }
    }

    private boolean recordFailure(OutboxEvent event, RuntimeException e) {
        if (event.attempt() >= MAX_ATTEMPTS) {
            log.error("Giving up on event {} after {} attempts: {}", event.id(), event.attempt(), e.getMessage());
            return store.markFailed(event, e.getMessage());
        }
        log.warn("Event {} attempt {} failed: {}", event.id(), event.attempt(), e.getMessage());
        return store.retryLater(event, RetryDelay.after(event.attempt()), e.getMessage());
    }
}
