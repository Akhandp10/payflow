package com.payflow.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import com.payflow.bank.Bank;
import com.payflow.ledger.Account;
import com.payflow.ledger.LedgerService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.mock.web.MockHttpServletResponse;

class PaymentApiTest extends IntegrationTest {

    @Autowired
    PaymentTransactions transactions;

    @Autowired
    LedgerService ledger;

    private String orderStatus(TestOrder order) {
        return jdbc.queryForObject("SELECT status FROM orders WHERE id = ?::uuid", String.class, order.id());
    }

    private List<String> paymentStatuses(TestOrder order) {
        return jdbc.queryForList("SELECT status FROM payments WHERE order_id = ?::uuid ORDER BY created_at",
                String.class, order.id());
    }

    private long balance(TestMerchant m) {
        return ledger.balance(Account.merchantPayable(m.id()));
    }

    private long countEvents(TestMerchant m) {
        return jdbc.queryForObject("SELECT count(*) FROM outbox_events WHERE merchant_id = ?", Long.class, m.id());
    }

    private void verifyBankCharges(int count) {
        verify(bank, times(count)).charge(any(), anyLong(), any());
    }

    private static UUID paymentId(MockHttpServletResponse response) throws Exception {
        return UUID.fromString(JsonPath.read(response.getContentAsString(), "$.id"));
    }

    // ---- the three outcomes ----

    @Test
    void successPaysTheOrderAndPostsTheLedger() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        long bankBefore = ledger.balance(Account.bankClearing());
        long feesBefore = ledger.balance(Account.feeRevenue());

        MockHttpServletResponse response = pay(order, "k", "SUCCESS");

        assertThat(response.getStatus()).isEqualTo(201);
        assertThat(response.getContentAsString()).contains("SUCCEEDED").doesNotContain("fee");
        assertThat(orderStatus(order)).isEqualTo("PAID");
        assertThat(balance(m)).isEqualTo(9_800);
        assertThat(ledger.balance(Account.bankClearing()) - bankBefore).isEqualTo(10_000);
        assertThat(ledger.balance(Account.feeRevenue()) - feesBefore).isEqualTo(200);
        mvc.perform(get("/api/v1/payments/" + paymentId(response)).header("X-Api-Key", m.apiKey()))
                .andExpect(jsonPath("$.status").value("SUCCEEDED"))
                .andExpect(jsonPath("$.fee").value(200));
    }

    @Test
    void declinedPaymentMovesNoMoneyAndCanBeRetried() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);

        MockHttpServletResponse declined = pay(order, "k1", "DECLINE");
        assertThat(declined.getStatus()).isEqualTo(201);
        assertThat(declined.getContentAsString()).contains("FAILED");
        assertThat(orderStatus(order)).isEqualTo("CREATED");
        assertThat(balance(m)).isZero();

        assertThat(pay(order, "k2", "SUCCESS").getContentAsString()).contains("SUCCEEDED");
        assertThat(paymentStatuses(order)).containsExactly("FAILED", "SUCCEEDED");
        assertThat(balance(m)).isEqualTo(9_800);
    }

    @Test
    void timeoutStaysProcessingAndNeverChargesAgain() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);

        MockHttpServletResponse first = pay(order, "k", "TIMEOUT");
        MockHttpServletResponse repeat = pay(order, "k", "TIMEOUT");
        MockHttpServletResponse newKey = pay(order, "other", "SUCCESS");

        assertThat(first.getStatus()).isEqualTo(202);
        assertThat(repeat.getStatus()).isEqualTo(202);
        assertThat(repeat.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(newKey.getStatus()).isEqualTo(409);
        assertThat(paymentStatuses(order)).containsExactly("PROCESSING");
        assertThat(orderStatus(order)).isEqualTo("CREATED");
        assertThat(balance(m)).isZero();
        verifyBankCharges(1);
    }

    @Test
    void unexpectedBankErrorIsTreatedAsUnknownNotAsFailed() throws Exception {
        TestOrder order = newOrder(newMerchant(), 10_000);
        doThrow(new IllegalStateException("connection reset")).when(bank).charge(any(), anyLong(), any());

        assertThat(pay(order, "k", "SUCCESS").getStatus()).isEqualTo(202);
        assertThat(paymentStatuses(order)).containsExactly("PROCESSING");
    }

    // ---- idempotency ----

    @Test
    void repeatReturnsTheSavedResponse() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        MockHttpServletResponse first = pay(order, "k", "SUCCESS");
        MockHttpServletResponse repeat = pay(order, "k", "SUCCESS");

        assertThat(repeat.getStatus()).isEqualTo(201);
        assertThat(repeat.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(repeat.getHeader("Idempotent-Replayed")).isEqualTo("true");
        assertThat(balance(m)).isEqualTo(9_800);
        verifyBankCharges(1);
    }

    @Test
    void sameKeyForAnotherOutcomeOrOrderIsAConflict() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        pay(order, "k", "DECLINE");
        assertThat(pay(order, "k", "SUCCESS").getStatus()).isEqualTo(409);
        assertThat(pay(newOrder(m, 10_000), "k", "DECLINE").getStatus()).isEqualTo(409);
        verifyBankCharges(1);
    }

    @Test
    void timedOutRequestGetsTheFinalResponseOnceItIsKnown() throws Exception {
        TestOrder order = newOrder(newMerchant(), 10_000);
        UUID id = paymentId(pay(order, "k", "TIMEOUT"));

        transactions.complete(id, Bank.Result.APPROVED); // what reconciliation will do in Phase 3

        MockHttpServletResponse repeat = pay(order, "k", "TIMEOUT");
        assertThat(repeat.getStatus()).isEqualTo(201);
        assertThat(repeat.getContentAsString()).contains("SUCCEEDED");
    }

    // ---- many requests at once ----

    @Test
    void hundredSimultaneousDuplicatesCreateOnePaymentAndOneBankCall() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);

        List<MockHttpServletResponse> responses = runTogether(100, i -> () -> pay(order, "same-key", "SUCCESS"));

        // 201 after the bank answered, 202 for a duplicate that arrived while it was still busy
        assertThat(responses).extracting(MockHttpServletResponse::getStatus).isSubsetOf(201, 202);
        for (MockHttpServletResponse response : responses) {
            assertThat(paymentId(response)).isEqualTo(paymentId(responses.getFirst()));
        }
        assertThat(paymentStatuses(order)).containsExactly("SUCCEEDED");
        assertThat(balance(m)).isEqualTo(9_800);
        verifyBankCharges(1);
    }

    @Test
    void simultaneousPaymentsWithDifferentKeysPayTheOrderOnce() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);

        List<MockHttpServletResponse> responses = runTogether(50, i -> () -> pay(order, "key-" + i, "SUCCESS"));

        assertThat(responses).extracting(MockHttpServletResponse::getStatus)
                .containsOnly(201, 409).containsOnlyOnce(201);
        assertThat(paymentStatuses(order)).containsExactly("SUCCEEDED");
        assertThat(balance(m)).isEqualTo(9_800);
        verifyBankCharges(1);
    }

    /** The API and the reconciliation job may learn the result at the same moment. */
    @Test
    void simultaneousFinalizingPostsToTheLedgerOnce() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        UUID id = paymentId(pay(order, "k", "TIMEOUT"));

        List<String> bodies = runTogether(20, i -> () -> transactions.complete(id, Bank.Result.APPROVED).body());

        assertThat(bodies).containsOnly(bodies.getFirst());
        assertThat(balance(m)).isEqualTo(9_800);
        assertThat(countEvents(m)).isEqualTo(1);
        assertThat(orderStatus(order)).isEqualTo("PAID");
    }

    // ---- protection when something goes wrong ----

    @Test
    void databaseRejectsASecondActivePayment() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        pay(order, "k", "TIMEOUT");

        assertThatThrownBy(() -> jdbc.update("""
                INSERT INTO payments (id, order_id, merchant_id, amount, fee, status, created_at)
                VALUES (gen_random_uuid(), ?::uuid, ?, 10000, 200, 'PROCESSING', now())""", order.id(), m.id()))
                .isInstanceOf(DuplicateKeyException.class)
                .hasMessageContaining("payments_one_active_per_order");
    }

    /** Without its key the last step of finalizing fails, after the ledger was already written. */
    @Test
    void failureWhileFinalizingSavesNothing() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 10_000);
        UUID id = paymentId(pay(order, "k", "TIMEOUT"));
        jdbc.update("DELETE FROM idempotency_keys WHERE resource_id = ?", id);

        assertThatThrownBy(() -> transactions.complete(id, Bank.Result.APPROVED))
                .hasMessageContaining("No idempotency key");

        assertThat(paymentStatuses(order)).containsExactly("PROCESSING");
        assertThat(orderStatus(order)).isEqualTo("CREATED");
        assertThat(balance(m)).isZero();
        assertThat(countEvents(m)).isZero();
    }

    @Test
    void paidAndExpiredOrdersCannotBePaid() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder paid = newOrder(m, 10_000);
        pay(paid, "k1", "SUCCESS");
        assertThat(pay(paid, "k2", "SUCCESS").getStatus()).isEqualTo(409);

        TestOrder expired = newOrder(m, 10_000);
        jdbc.update("UPDATE orders SET created_at = now() - interval '2 hours', expires_at = now() - interval '1 hour' "
                + "WHERE id = ?::uuid", expired.id());
        assertThat(pay(expired, "k3", "SUCCESS").getStatus()).isEqualTo(409);
        assertThat(paymentStatuses(expired)).isEmpty();
    }

    @Test
    void onePaisaPaymentHasNoFee() throws Exception {
        TestMerchant m = newMerchant();
        assertThat(pay(newOrder(m, 1), "k", "SUCCESS").getStatus()).isEqualTo(201);
        assertThat(balance(m)).isEqualTo(1);
    }

    // ---- access ----

    @Test
    void checkoutNeedsAValidTokenKeyAndOutcome() throws Exception {
        TestOrder order = newOrder(newMerchant(), 10_000);
        mvc.perform(get("/checkout/" + order.token())).andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(10_000))
                .andExpect(jsonPath("$.orderId").value(order.id()))
                .andExpect(jsonPath("$.merchantId").doesNotExist());
        mvc.perform(get("/checkout/wrong-token")).andExpect(status().isNotFound());
        mvc.perform(get("/checkout/" + order.id())).andExpect(status().isNotFound());
        assertThat(pay(order, "k", "CARD").getStatus()).isEqualTo(400);
        assertThat(pay(order, " ", "SUCCESS").getStatus()).isEqualTo(400);
        assertThat(paymentStatuses(order)).isEmpty();
    }

    @Test
    void merchantCannotReadAnotherMerchantsPayments() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        UUID id = paymentId(pay(newOrder(a, 10_000), "k", "SUCCESS"));

        mvc.perform(get("/api/v1/payments/" + id).header("X-Api-Key", b.apiKey())).andExpect(status().isNotFound());
        mvc.perform(get("/dashboard/payments/" + id).with(b.login()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/payments").header("X-Api-Key", b.apiKey()))
                .andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(get("/dashboard/payments").with(a.login()))
                .andExpect(jsonPath("$.items[0].id").value(id.toString()));
    }

    @Test
    void checkoutShowsTheBusinessNameAndTheLatestAttempt() throws Exception {
        TestOrder order = newOrder(newMerchant(), 10_000);
        String url = "/checkout/" + order.token();
        mvc.perform(get(url)).andExpect(jsonPath("$.businessName").value("Test Shop"))
                .andExpect(jsonPath("$.payment").isEmpty());

        pay(order, "k1", "DECLINE");
        mvc.perform(get(url)).andExpect(jsonPath("$.payment.status").value("FAILED"));
        pay(order, "k2", "TIMEOUT");
        mvc.perform(get(url)).andExpect(jsonPath("$.payment.status").value("PROCESSING"))
                .andExpect(jsonPath("$.payment.fee").doesNotExist());
    }
}
