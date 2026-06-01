package com.payflow.refund;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doCallRealMethod;
import static org.mockito.Mockito.doReturn;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import com.payflow.bank.Bank;
import com.payflow.bank.BankTimeoutException;
import com.payflow.ledger.Account;
import com.payflow.ledger.LedgerService;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;

class RefundApiTest extends IntegrationTest {

    @Autowired
    RefundTransactions transactions;

    @Autowired
    RefundReconciliationJob reconciliation;

    @Autowired
    LedgerService ledger;

    /** A succeeded payment of 10000 paise, so the merchant's balance is 9800. */
    private String paidPayment(TestMerchant m) throws Exception {
        return JsonPath.read(pay(newOrder(m, 10_000), UUID.randomUUID().toString(), "SUCCESS")
                .getContentAsString(), "$.id");
    }

    private MockHttpServletResponse refund(TestMerchant m, String paymentId, String key, String amount)
            throws Exception {
        return mvc.perform(post("/api/v1/payments/" + paymentId + "/refunds")
                        .header("X-Api-Key", m.apiKey()).header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":" + amount + "}"))
                .andReturn().getResponse();
    }

    private long balance(TestMerchant m) {
        return ledger.balance(Account.merchantPayable(m.id()));
    }

    private long succeededTotal(String paymentId) {
        return jdbc.queryForObject("SELECT coalesce(sum(amount), 0) FROM refunds "
                + "WHERE payment_id = ?::uuid AND status = 'SUCCEEDED'", Long.class, paymentId);
    }

    @ParameterizedTest
    @CsvSource({
            "PENDING, PENDING, false", "PENDING, SUCCEEDED, true", "PENDING, FAILED, true",
            "SUCCEEDED, PENDING, false", "SUCCEEDED, SUCCEEDED, false", "SUCCEEDED, FAILED, false",
            "FAILED, PENDING, false", "FAILED, SUCCEEDED, false", "FAILED, FAILED, false"})
    void onlyPendingRefundsCanChange(RefundStatus from, RefundStatus to, boolean allowed) {
        assertThat(from.canBecome(to)).isEqualTo(allowed);
    }

    @Test
    void partialRefundsAddUpToAFullRefundAndTheFeeIsKept() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        long feesBefore = ledger.balance(Account.feeRevenue());
        long bankBefore = ledger.balance(Account.bankClearing());

        MockHttpServletResponse first = refund(m, payment, "r1", "4000");
        assertThat(first.getStatus()).isEqualTo(201);
        assertThat(first.getContentAsString()).contains("SUCCEEDED");
        assertThat(balance(m)).isEqualTo(5_800);

        assertThat(refund(m, payment, "r2", "6000").getStatus()).isEqualTo(201);
        assertThat(balance(m)).isEqualTo(-200);
        assertThat(ledger.balance(Account.feeRevenue())).isEqualTo(feesBefore);
        assertThat(bankBefore - ledger.balance(Account.bankClearing())).isEqualTo(10_000);

        assertThat(refund(m, payment, "r3", "1").getStatus()).isEqualTo(409);
    }

    @Test
    void refundLargerThanWhatIsLeftIsRejected() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        assertThat(refund(m, payment, "r1", "10001").getStatus()).isEqualTo(409);
        refund(m, payment, "r2", "7000");
        MockHttpServletResponse tooMuch = refund(m, payment, "r3", "3001");
        assertThat(tooMuch.getStatus()).isEqualTo(409);
        assertThat(tooMuch.getContentAsString()).contains("Only 3000 paise can still be refunded");
        assertThat(succeededTotal(payment)).isEqualTo(7_000);
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-5", "10.5", "\"100\"", "null"})
    void invalidAmountsAreRejected(String amount) throws Exception {
        TestMerchant m = newMerchant();
        assertThat(refund(m, paidPayment(m), "r", amount).getStatus()).isEqualTo(400);
    }

    @Test
    void failedAndProcessingPaymentsCannotBeRefunded() throws Exception {
        TestMerchant m = newMerchant();
        for (String outcome : List.of("DECLINE", "TIMEOUT")) {
            String payment = JsonPath.read(
                    pay(newOrder(m, 10_000), outcome, outcome).getContentAsString(), "$.id");
            assertThat(refund(m, payment, "r-" + outcome, "100").getStatus()).isEqualTo(409);
        }
        assertThat(balance(m)).isZero();
    }

    @Test
    void declinedRefundMovesNoMoneyAndFreesItsAmount() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        doReturn(Bank.Result.DECLINED).when(bank).refund(any(), anyLong());

        assertThat(refund(m, payment, "r1", "10000").getContentAsString()).contains("FAILED");
        assertThat(balance(m)).isEqualTo(9_800);

        doReturn(Bank.Result.APPROVED).when(bank).refund(any(), anyLong());
        assertThat(refund(m, payment, "r2", "10000").getContentAsString()).contains("SUCCEEDED");
        assertThat(balance(m)).isEqualTo(-200);
    }

    @Test
    void timedOutRefundKeepsItsAmountReservedUntilTheResultIsKnown() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        doThrow(new BankTimeoutException(UUID.randomUUID())).when(bank).refund(any(), anyLong());

        MockHttpServletResponse pending = refund(m, payment, "r1", "6000");
        assertThat(pending.getStatus()).isEqualTo(202);
        assertThat(refund(m, payment, "r1", "6000").getStatus()).isEqualTo(202);
        assertThat(refund(m, payment, "r2", "4001").getStatus()).isEqualTo(409);
        assertThat(balance(m)).isEqualTo(9_800);
        verify(bank, times(1)).refund(any(), anyLong());

        // Reconciliation and the API may finish it at the same moment
        UUID id = UUID.fromString(JsonPath.read(pending.getContentAsString(), "$.id"));
        runTogether(10, i -> () -> transactions.complete(id, Bank.Result.APPROVED));
        assertThat(balance(m)).isEqualTo(3_800);
        assertThat(refund(m, payment, "r1", "6000").getStatus()).isEqualTo(201);
    }

    @Test
    void repeatReturnsTheSavedResponseAndRefundsOnce() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        MockHttpServletResponse first = refund(m, payment, "r", "1000");
        MockHttpServletResponse repeat = refund(m, payment, "r", "1000");

        assertThat(repeat.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(refund(m, payment, "r", "2000").getStatus()).isEqualTo(409);
        assertThat(succeededTotal(payment)).isEqualTo(1_000);
        verify(bank, times(1)).refund(any(), anyLong());
    }

    /** 50 refunds at once. With 6000 only one fits, so even the very first ones compete. */
    @ParameterizedTest
    @CsvSource({"6000, 1", "700, 14"})
    void parallelRefundsNeverExceedThePayment(long amount, int thatFit) throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);

        List<Integer> statuses = runTogether(
                50, i -> () -> refund(m, payment, "r-" + i, String.valueOf(amount)).getStatus());

        assertThat(statuses).containsOnly(201, 409);
        assertThat(statuses.stream().filter(s -> s == 201)).hasSize(thatFit);
        assertThat(succeededTotal(payment)).isEqualTo(amount * thatFit);
        assertThat(balance(m)).isEqualTo(9_800 - amount * thatFit);
    }

    @Test
    void merchantCannotSeeOrRefundAnotherMerchantsPayment() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        String payment = paidPayment(a);
        refund(a, payment, "r", "100");

        assertThat(refund(b, payment, "r", "100").getStatus()).isEqualTo(404);
        mvc.perform(get("/api/v1/payments/" + payment + "/refunds").header("X-Api-Key", b.apiKey()))
                .andExpect(status().isNotFound());
        mvc.perform(get("/dashboard/payments/" + payment + "/refunds").header("Authorization", a.bearer()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(1));
        assertThat(balance(a)).isEqualTo(9_700);
    }

    /** The bank did the refund, but its answer was lost. */
    @Test
    void reconciliationFinishesATimedOutRefund() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        doAnswer(call -> {
            call.callRealMethod();
            throw new BankTimeoutException(call.getArgument(0));
        }).when(bank).refund(any(), anyLong());
        refund(m, payment, "r", "4000");
        jdbc.update("UPDATE refunds SET created_at = now() - interval '2 minutes' WHERE payment_id = ?::uuid", payment);

        reconciliation.reconcile();
        reconciliation.reconcile();

        assertThat(succeededTotal(payment)).isEqualTo(4_000);
        assertThat(balance(m)).isEqualTo(5_800);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM outbox_events WHERE merchant_id = ? "
                + "AND type = 'refund.succeeded'", Long.class, m.id())).isEqualTo(1);
    }

    @Test
    void refundTheBankNeverSawIsCancelledAndFreesItsAmount() throws Exception {
        TestMerchant m = newMerchant();
        String payment = paidPayment(m);
        doThrow(new BankTimeoutException(UUID.randomUUID())).when(bank).refund(any(), anyLong());
        refund(m, payment, "r1", "10000");
        doCallRealMethod().when(bank).refund(any(), anyLong());
        jdbc.update("UPDATE refunds SET created_at = now() - interval '11 minutes' WHERE payment_id = ?::uuid", payment);

        reconciliation.reconcile();

        assertThat(refund(m, payment, "r1", "10000").getContentAsString()).contains("FAILED");
        assertThat(balance(m)).isEqualTo(9_800);
        assertThat(refund(m, payment, "r2", "10000").getContentAsString()).contains("SUCCEEDED");
    }

    @Test
    void dashboardListsOnlyTheMerchantsOwnRefunds() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        String payment = paidPayment(a);
        refund(a, payment, "r1", "100");
        refund(a, payment, "r2", "200");

        mvc.perform(get("/dashboard/refunds?size=1").header("Authorization", a.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].amount").value(200))
                .andExpect(jsonPath("$.hasNext").value(true));
        mvc.perform(get("/dashboard/refunds").header("Authorization", b.bearer()))
                .andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(get("/dashboard/refunds").header("X-Api-Key", a.apiKey())).andExpect(status().isUnauthorized());
    }
}
