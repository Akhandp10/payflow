package com.payflow.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import com.payflow.bank.Bank;
import com.payflow.bank.BankTimeoutException;
import com.payflow.ledger.Account;
import com.payflow.ledger.LedgerService;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;

/** Payment reconciliation and order expiry. The timers are off, so tests run the jobs themselves. */
class BackgroundJobsTest extends IntegrationTest {

    @Autowired
    PaymentReconciliationJob reconciliation;

    @Autowired
    OrderExpiryJob expiry;

    @Autowired
    PaymentTransactions transactions;

    @Autowired
    LedgerService ledger;

    /** Leftovers of other tests must not take part. */
    @BeforeEach
    void ignoreOtherOrders() {
        jdbc.update("UPDATE orders SET expires_at = now() + interval '1 day' WHERE status = 'CREATED'");
        jdbc.update("UPDATE payments SET created_at = now() + interval '1 day' WHERE status = 'PROCESSING'");
    }

    private static UUID paymentId(String body) {
        return UUID.fromString(JsonPath.read(body, "$.id"));
    }

    private UUID timedOutPayment(TestOrder order) throws Exception {
        return paymentId(pay(order, "k", "TIMEOUT").getContentAsString());
    }

    private void makeOlder(UUID paymentId, int minutes) {
        jdbc.update("UPDATE payments SET created_at = now() - ? * interval '1 minute' WHERE id = ?", minutes, paymentId);
    }

    private void makeOverdue(TestOrder order) {
        jdbc.update("UPDATE orders SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' "
                + "WHERE id = ?::uuid", order.id());
    }

    private String paymentStatus(UUID id) {
        return jdbc.queryForObject("SELECT status FROM payments WHERE id = ?", String.class, id);
    }

    private String orderStatus(TestOrder order) {
        return jdbc.queryForObject("SELECT status FROM orders WHERE id = ?::uuid", String.class, order.id());
    }

    private List<String> eventTypes(TestMerchant m) {
        return jdbc.queryForList("SELECT type FROM outbox_events WHERE merchant_id = ? ORDER BY created_at",
                String.class, m.id());
    }

    private long balance(TestMerchant m) {
        return ledger.balance(Account.merchantPayable(m.id()));
    }

    // ---- reconciliation ----

    @ParameterizedTest
    @CsvSource({
            "APPROVED, SUCCEEDED, PAID, 9800, payment.succeeded",
            "DECLINED, FAILED, CREATED, 0, payment.failed"})
    void timedOutPaymentGetsTheBanksRealResult(
            String bankResult, String payment, String orderAfter, long balance, String event) throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        UUID id = timedOutPayment(order);
        jdbc.update("UPDATE fake_bank.operations SET result = ? WHERE reference = ?", bankResult, id);
        makeOlder(id, 2);

        reconciliation.reconcile();
        reconciliation.reconcile();

        assertThat(paymentStatus(id)).isEqualTo(payment);
        assertThat(orderStatus(order)).isEqualTo(orderAfter);
        assertThat(balance(m)).isEqualTo(balance);
        assertThat(eventTypes(m)).containsExactly(event);
        assertThat(pay(order, "k", "TIMEOUT").getStatus()).as("the repeat now gets the final answer").isEqualTo(201);
    }

    @Test
    void youngPaymentsAreLeftAlone() throws Exception {
        UUID id = timedOutPayment(newOrder(newMerchant(), 10_000));
        jdbc.update("UPDATE payments SET created_at = now() - interval '30 seconds' WHERE id = ?", id);
        reconciliation.reconcile();
        assertThat(paymentStatus(id)).isEqualTo("PROCESSING");
        verify(bank, never()).findResult(id);
    }

    /** The request got lost on its way, or we crashed just before the bank call. */
    @Test
    void paymentTheBankNeverSawIsCancelledSoALateRequestCannotTakeTheMoney() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        doThrow(new BankTimeoutException(UUID.randomUUID())).when(bank).charge(any(), anyLong(), any());
        UUID id = timedOutPayment(order);
        doCallRealMethod().when(bank).charge(any(), anyLong(), any());

        makeOlder(id, 5);
        reconciliation.reconcile();
        assertThat(paymentStatus(id)).as("it may still be on its way").isEqualTo("PROCESSING");

        makeOlder(id, 11);
        reconciliation.reconcile();
        assertThat(paymentStatus(id)).isEqualTo("FAILED");
        assertThat(bank.charge(id, 10_000, Bank.TestOutcome.SUCCESS)).isEqualTo(Bank.Result.DECLINED);
        assertThat(pay(order, "k2", "SUCCESS").getStatus()).as("the customer can try again").isEqualTo(201);
        assertThat(balance(m)).isEqualTo(9_800);
    }

    @Test
    void apiAndJobFinishingTogetherRecordThePaymentOnce() throws Exception {
        TestMerchant m = newMerchant();
        UUID id = timedOutPayment(newOrder(m, 10_000));
        makeOlder(id, 2);

        runTogether(20, i -> () -> {
            if (i % 2 == 0) {
                reconciliation.reconcile();
            } else {
                transactions.complete(id, Bank.Result.APPROVED);
            }
            return null;
        });

        assertThat(paymentStatus(id)).isEqualTo("SUCCEEDED");
        assertThat(balance(m)).isEqualTo(9_800);
        assertThat(eventTypes(m)).containsExactly("payment.succeeded");
    }

    @Test
    void oneFailingPaymentDoesNotStopTheOthers() throws Exception {
        TestMerchant m = newMerchant();
        List<UUID> ids = List.of(timedOutPayment(newOrder(m, 100)),
                paymentId(pay(newOrder(m, 100), "k2", "TIMEOUT").getContentAsString()),
                paymentId(pay(newOrder(m, 100), "k3", "TIMEOUT").getContentAsString()));
        ids.forEach(id -> makeOlder(id, 2));
        UUID broken = ids.stream().min((a, b) -> a.toString().compareTo(b.toString())).orElseThrow(); // visited first
        doThrow(new IllegalStateException("bank is confused")).when(bank).findResult(broken);

        reconciliation.reconcile();

        for (UUID id : ids) {
            assertThat(paymentStatus(id)).isEqualTo(id.equals(broken) ? "PROCESSING" : "SUCCEEDED");
        }
    }

    // ---- expiry ----

    @Test
    void onlyUnpaidOverdueOrdersExpire() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder unpaid = newOrder(m, 100);
        TestOrder declined = newOrder(m, 100);
        TestOrder paid = newOrder(m, 100);
        TestOrder notDue = newOrder(m, 100);
        pay(declined, "k1", "DECLINE");
        pay(paid, "k2", "SUCCESS");
        List.of(unpaid, declined, paid).forEach(this::makeOverdue);

        expiry.expireOrders();

        assertThat(orderStatus(unpaid)).isEqualTo("EXPIRED");
        assertThat(orderStatus(declined)).isEqualTo("EXPIRED");
        assertThat(orderStatus(paid)).isEqualTo("PAID");
        assertThat(orderStatus(notDue)).isEqualTo("CREATED");
        assertThat(pay(unpaid, "k3", "SUCCESS").getStatus()).isEqualTo(409);
    }

    @Test
    void overdueOrderWithAnUnfinishedPaymentWaitsAndCanStillBePaid() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        UUID id = timedOutPayment(order);
        makeOverdue(order);

        expiry.expireOrders();
        assertThat(orderStatus(order)).isEqualTo("CREATED");

        makeOlder(id, 2);
        reconciliation.reconcile();
        expiry.expireOrders();
        assertThat(orderStatus(order)).isEqualTo("PAID");
        assertThat(balance(m)).isEqualTo(9_800);
    }

    /** A payment got the order lock just before expiry and commits while the job waits for it. */
    @Test
    void paymentSavedWhileTheJobWaitsForTheLockIsNotMissed() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        makeOverdue(order);

        CompletableFuture<Void> job;
        try (var connection = jdbc.getDataSource().getConnection(); var statement = connection.createStatement()) {
            connection.setAutoCommit(false);
            statement.execute("SELECT 1 FROM orders WHERE id = '" + order.id() + "' FOR UPDATE");
            job = CompletableFuture.runAsync(expiry::expireOrders);
            waitUntilSomeoneWaitsForALock();
            statement.execute("INSERT INTO payments (id, order_id, merchant_id, amount, fee, status, created_at) "
                    + "VALUES (gen_random_uuid(), '" + order.id() + "', '" + m.id() + "', 10000, 200, 'PROCESSING', now())");
            connection.commit();
        }
        job.get(10, TimeUnit.SECONDS);

        assertThat(orderStatus(order)).isEqualTo("CREATED");
    }

    private void waitUntilSomeoneWaitsForALock() throws InterruptedException {
        for (int i = 0; i < 200; i++) {
            if (jdbc.queryForObject("SELECT count(*) FROM pg_stat_activity WHERE wait_event_type = 'Lock'",
                    Long.class) > 0) {
                return;
            }
            Thread.sleep(25);
        }
        throw new AssertionError("The job never waited for the lock");
    }
}
