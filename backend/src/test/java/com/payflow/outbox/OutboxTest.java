package com.payflow.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionSynchronizationManager;

class OutboxTest extends IntegrationTest {

    @Autowired
    OutboxStore store;

    @Autowired
    OutboxService outbox;

    @Autowired
    ObjectProvider<OutboxWorker> workerBean;

    @BeforeEach
    void emptyOutbox() {
        jdbc.update("DELETE FROM outbox_events");
    }

    private List<Map<String, Object>> events(TestMerchant m) {
        return jdbc.queryForList(
                "SELECT *, payload::text AS json FROM outbox_events WHERE merchant_id = ? ORDER BY created_at", m.id());
    }

    private Map<String, Object> onlyEvent(TestMerchant m) {
        List<Map<String, Object>> events = events(m);
        assertThat(events).hasSize(1);
        return events.getFirst();
    }

    private void makeDue() {
        jdbc.update("UPDATE outbox_events SET available_at = now() - interval '1 second'");
    }

    private TestMerchant merchantWithOneEvent() throws Exception {
        TestMerchant m = newMerchant();
        pay(newOrder(m, 10_000), "k", "SUCCESS");
        return m;
    }

    // ---- saving ----

    @Test
    void finishedPaymentsAndRefundsSaveTheirEvents() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        pay(order, "k1", "DECLINE");
        String payment = JsonPath.read(pay(order, "k2", "SUCCESS").getContentAsString(), "$.id");
        pay(order, "k2", "SUCCESS"); // a repeat must not create another event
        mvc.perform(MockMvcRequestBuilders.post("/api/v1/payments/" + payment + "/refunds")
                .header("X-Api-Key", m.apiKey()).header("Idempotency-Key", "r")
                .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":400}"));

        List<Map<String, Object>> events = events(m);
        assertThat(events).extracting(e -> e.get("type"))
                .containsExactly("payment.failed", "payment.succeeded", "refund.succeeded");
        String paid = (String) events.get(1).get("json");
        assertThat(JsonPath.<String>read(paid, "$.paymentId")).isEqualTo(payment);
        assertThat(JsonPath.<String>read(paid, "$.orderId")).isEqualTo(order.id());
        assertThat(JsonPath.<Integer>read(paid, "$.amount")).isEqualTo(10_000);
        assertThat(JsonPath.<Integer>read(paid, "$.fee")).isEqualTo(200);
        assertThat(JsonPath.<String>read(paid, "$.status")).isEqualTo("SUCCEEDED");
        assertThat(JsonPath.<Integer>read((String) events.get(2).get("json"), "$.amount")).isEqualTo(400);
    }

    @Test
    void unfinishedPaymentHasNoEvent() throws Exception {
        TestMerchant m = newMerchant();
        pay(newOrder(m, 10_000), "k", "TIMEOUT");
        assertThat(events(m)).isEmpty();
    }

    @Test
    void eventCannotBeSavedOutsideATransaction() {
        assertThatThrownBy(() -> outbox.append(UUID.randomUUID(), UUID.randomUUID(), EventType.PAYMENT_FAILED, Map.of()))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    void nothingIsSentWhileHooklineIsDisabled() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        assertThat(workerBean.getIfAvailable()).isNull();
        assertThat(onlyEvent(m)).containsEntry("status", "PENDING").containsEntry("attempts", 0);
    }

    // ---- sending ----

    /** The payment was committed by an app that died before sending. A new worker finds the event. */
    @Test
    void crashAfterCommitButBeforePublishingStillSendsTheEvent() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        ConcurrentLinkedQueue<OutboxEvent> sent = new ConcurrentLinkedQueue<>();

        new OutboxWorker(store, sent::add).publishDueEvents();

        assertThat(sent).singleElement().satisfies(e -> {
            assertThat(e.type()).isEqualTo("payment.succeeded");
            assertThat(e.merchantId()).isEqualTo(m.id());
        });
        assertThat(onlyEvent(m)).containsEntry("status", "PUBLISHED");

        makeDue();
        new OutboxWorker(store, sent::add).publishDueEvents();
        assertThat(sent).hasSize(1);
    }

    @Test
    void eventOfACrashedWorkerIsSentAgainAfterTheLeaseWithTheSameId() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        OutboxEvent claimedByCrashedWorker = store.claim(10, OutboxWorker.LEASE).getFirst();
        ConcurrentLinkedQueue<OutboxEvent> sent = new ConcurrentLinkedQueue<>();
        OutboxWorker next = new OutboxWorker(store, sent::add);

        next.publishDueEvents();
        assertThat(sent).as("the lease still protects the event").isEmpty();

        makeDue(); // the lease runs out
        next.publishDueEvents();
        assertThat(sent).singleElement().satisfies(e -> {
            assertThat(e.id()).isEqualTo(claimedByCrashedWorker.id());
            assertThat(e.attempt()).isEqualTo(2);
        });
        assertThat(onlyEvent(m)).containsEntry("status", "PUBLISHED");
    }

    @Test
    void parallelWorkersSendEachEventOnce() throws Exception {
        TestMerchant m = newMerchant();
        jdbc.update("""
                INSERT INTO outbox_events (id, merchant_id, type, payload)
                SELECT gen_random_uuid(), ?, 'payment.succeeded', '{}' FROM generate_series(1, 200)""", m.id());
        ConcurrentLinkedQueue<UUID> sent = new ConcurrentLinkedQueue<>();

        runTogether(8, i -> () -> {
            new OutboxWorker(store, e -> sent.add(e.id())).publishDueEvents();
            return null;
        });

        assertThat(sent).hasSize(200).doesNotHaveDuplicates();
        assertThat(events(m)).extracting(e -> e.get("status")).containsOnly("PUBLISHED");
    }

    /** Another worker holds a row lock. Without SKIP LOCKED this claim would wait for it. */
    @Test
    void lockedEventsAreSkippedInsteadOfWaitedFor() throws Exception {
        merchantWithOneEvent();
        TestMerchant other = merchantWithOneEvent();
        try (var connection = jdbc.getDataSource().getConnection(); var statement = connection.createStatement()) {
            connection.setAutoCommit(false);
            statement.execute("SELECT 1 FROM outbox_events WHERE merchant_id <> '" + other.id() + "' FOR UPDATE");
            assertThat(CompletableFuture
                    .supplyAsync(() -> store.claim(10, OutboxWorker.LEASE))
                    .get(5, TimeUnit.SECONDS))
                    .extracting(OutboxEvent::merchantId).containsExactly(other.id());
            connection.rollback();
        }
    }

    @Test
    void noTransactionOrRowLockIsHeldWhileSending() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        new OutboxWorker(store, e -> {
            assertThat(TransactionSynchronizationManager.isActualTransactionActive()).isFalse();
            jdbc.queryForList("SELECT 1 FROM outbox_events WHERE id = ? FOR UPDATE NOWAIT", e.id());
        }).publishDueEvents();
        assertThat(onlyEvent(m)).containsEntry("status", "PUBLISHED");
    }

    @Test
    void lateWorkerCannotOverwriteANewerAttempt() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        OutboxEvent slow = store.claim(10, OutboxWorker.LEASE).getFirst();
        makeDue();
        OutboxEvent newer = store.claim(10, OutboxWorker.LEASE).getFirst();

        assertThat(store.retryLater(slow, Duration.ZERO, "late")).isFalse();
        assertThat(store.markFailed(slow, "late")).isFalse();
        assertThat(store.markPublished(slow)).isFalse();
        assertThat(onlyEvent(m)).containsEntry("status", "PENDING").containsEntry("last_error", null);
        assertThat(store.markPublished(newer)).isTrue();
    }

    // ---- failures ----

    @Test
    void failedEventIsRetriedLaterAndFinallyGivenUp() throws Exception {
        TestMerchant m = merchantWithOneEvent();
        OutboxWorker worker = new OutboxWorker(store, e -> {
            throw new IllegalStateException("Hookline answered 500");
        });

        worker.publishDueEvents();
        assertThat(onlyEvent(m)).containsEntry("status", "PENDING").containsEntry("attempts", 1)
                .containsEntry("last_error", "Hookline answered 500");
        assertThat(store.claim(10, OutboxWorker.LEASE)).as("not due yet").isEmpty();

        for (int attempt = 2; attempt <= OutboxWorker.MAX_ATTEMPTS; attempt++) {
            makeDue();
            worker.publishDueEvents();
        }
        assertThat(onlyEvent(m)).containsEntry("status", "FAILED").containsEntry("attempts", 20);

        makeDue();
        assertThat(store.claim(10, OutboxWorker.LEASE)).isEmpty();
    }

    @Test
    void retryDelayDoublesUpToOneHour() {
        for (int i = 0; i < 200; i++) {
            assertThat(RetryDelay.after(1)).isBetween(Duration.ofMillis(2_500), Duration.ofSeconds(5));
            assertThat(RetryDelay.after(4)).isBetween(Duration.ofSeconds(20), Duration.ofSeconds(40));
            assertThat(RetryDelay.after(20)).isBetween(Duration.ofMinutes(30), Duration.ofHours(1));
        }
    }
}
