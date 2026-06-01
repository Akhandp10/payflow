package com.payflow.ledger;

import static com.payflow.ledger.Account.bankClearing;
import static com.payflow.ledger.Account.feeRevenue;
import static com.payflow.ledger.Account.merchantPayable;
import static com.payflow.ledger.Entry.credit;
import static com.payflow.ledger.Entry.debit;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.payflow.IntegrationTest;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;

class LedgerTest extends IntegrationTest {

    @Autowired
    LedgerService ledger;

    @Autowired
    TransactionTemplate tx;

    /** A 10000 paise payment with a 2% fee. */
    private static List<Entry> paymentEntries(UUID merchantId) {
        return List.of(
                debit(bankClearing(), 10_000),
                credit(merchantPayable(merchantId), 9_800),
                credit(feeRevenue(), 200));
    }

    private UUID postPayment(UUID merchantId, UUID paymentId) {
        return tx.execute(s -> ledger.post(LedgerTransactionType.PAYMENT, paymentId, paymentEntries(merchantId)));
    }

    @Test
    void paymentAndItsReversalUpdateBalances() throws Exception {
        TestMerchant m = newMerchant();
        long bankBefore = ledger.balance(bankClearing());
        long feesBefore = ledger.balance(feeRevenue());

        UUID transactionId = postPayment(m.id(), UUID.randomUUID());

        assertThat(ledger.balance(bankClearing()) - bankBefore).isEqualTo(10_000);
        assertThat(ledger.balance(merchantPayable(m.id()))).isEqualTo(9_800);
        assertThat(ledger.balance(feeRevenue()) - feesBefore).isEqualTo(200);

        tx.executeWithoutResult(s -> ledger.reverse(transactionId));

        assertThat(ledger.balance(bankClearing())).isEqualTo(bankBefore);
        assertThat(ledger.balance(merchantPayable(m.id()))).isZero();
        assertThat(ledger.balance(feeRevenue())).isEqualTo(feesBefore);
    }

    @Test
    void transactionCanBeReversedOnlyOnce() throws Exception {
        UUID transactionId = postPayment(newMerchant().id(), UUID.randomUUID());
        tx.executeWithoutResult(s -> ledger.reverse(transactionId));

        assertThatThrownBy(() -> tx.executeWithoutResult(s -> ledger.reverse(transactionId)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void samePaymentCannotBePostedTwice() throws Exception {
        TestMerchant m = newMerchant();
        UUID paymentId = UUID.randomUUID();
        postPayment(m.id(), paymentId);

        assertThatThrownBy(() -> postPayment(m.id(), paymentId)).isInstanceOf(DataIntegrityViolationException.class);
        assertThat(ledger.balance(merchantPayable(m.id()))).isEqualTo(9_800);
    }

    @Test
    void codeRejectsUnbalancedEntries() {
        UUID merchantId = UUID.randomUUID();
        assertThatThrownBy(() -> LedgerService.requireBalanced(List.of(
                debit(bankClearing(), 10_000), credit(merchantPayable(merchantId), 9_999))))
                .hasMessageContaining("Unbalanced");
        assertThatThrownBy(() -> LedgerService.requireBalanced(List.of())).hasMessageContaining("Unbalanced");
        assertThatThrownBy(() -> debit(bankClearing(), 0)).hasMessageContaining("positive");
        assertThatThrownBy(() -> LedgerService.requireBalanced(List.of(
                debit(bankClearing(), Long.MAX_VALUE), debit(bankClearing(), 1))))
                .isInstanceOf(ArithmeticException.class);
    }

    /** Skips the Java code completely, to prove the database protects itself. */
    @Test
    void databaseRejectsUnbalancedEntriesAtCommit() {
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> {
            insertRawTransaction(id);
            insertRawEntry(id, "BANK_CLEARING", "DEBIT", 10_000);
            insertRawEntry(id, "FEE_REVENUE", "CREDIT", 9_999);
        })).hasStackTraceContaining("is unbalanced: 2 entries, difference 1");

        assertThat(countTransactions(id)).isZero();
    }

    @Test
    void databaseRejectsTransactionWithoutEntries() {
        UUID id = UUID.randomUUID();
        assertThatThrownBy(() -> tx.executeWithoutResult(s -> insertRawTransaction(id)))
                .hasStackTraceContaining("is unbalanced: 0 entries");
        assertThat(countTransactions(id)).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "UPDATE ledger_entries SET amount = 1",
            "DELETE FROM ledger_entries",
            "TRUNCATE ledger_entries",
            "UPDATE ledger_transactions SET type = 'REFUND'",
            "DELETE FROM ledger_transactions",
            "TRUNCATE ledger_transactions CASCADE"})
    void ledgerIsAppendOnly(String sql) {
        assertThatThrownBy(() -> jdbc.execute(sql))
                .isInstanceOf(DataAccessException.class)
                .hasStackTraceContaining("is append-only");
    }

    @Test
    void writingWithoutASurroundingTransactionFails() {
        assertThatThrownBy(() -> ledger.post(
                LedgerTransactionType.PAYMENT, UUID.randomUUID(), paymentEntries(UUID.randomUUID())))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    @Test
    void merchantSeesOnlyItsOwnBalance() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        postPayment(a.id(), UUID.randomUUID());

        mvc.perform(get("/dashboard/balance").header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.balance").value(9_800));
        mvc.perform(get("/dashboard/balance").header("Authorization", b.bearer()))
                .andExpect(jsonPath("$.balance").value(0));
    }

    private void insertRawTransaction(UUID id) {
        jdbc.update("INSERT INTO ledger_transactions (id, type, reference_id) VALUES (?, 'PAYMENT', ?)",
                id, UUID.randomUUID());
    }

    private void insertRawEntry(UUID transactionId, String accountType, String direction, long amount) {
        jdbc.update("""
                INSERT INTO ledger_entries (transaction_id, account_id, direction, amount)
                SELECT ?, id, ?, ? FROM accounts WHERE type = ?""", transactionId, direction, amount, accountType);
    }

    private long countTransactions(UUID id) {
        return jdbc.queryForObject("SELECT count(*) FROM ledger_transactions WHERE id = ?", Long.class, id);
    }
}
