package com.payflow.bank;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.payflow.IntegrationTest;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.support.TransactionTemplate;

class FakeBankTest extends IntegrationTest {

    @Autowired
    TransactionTemplate tx;

    private String recordedResult(UUID reference) {
        return jdbc.queryForObject("SELECT result FROM fake_bank.operations WHERE reference = ?",
                String.class, reference);
    }

    @Test
    void answersWithTheChosenOutcome() {
        assertThat(bank.charge(UUID.randomUUID(), 100, Bank.TestOutcome.SUCCESS)).isEqualTo(Bank.Result.APPROVED);
        assertThat(bank.charge(UUID.randomUUID(), 100, Bank.TestOutcome.DECLINE)).isEqualTo(Bank.Result.DECLINED);
        assertThat(bank.refund(UUID.randomUUID(), 100)).isEqualTo(Bank.Result.APPROVED);
    }

    @Test
    void timeoutHidesTheResultButTheBankKnowsIt() {
        UUID reference = UUID.randomUUID();
        assertThatThrownBy(() -> bank.charge(reference, 100, Bank.TestOutcome.TIMEOUT))
                .isInstanceOf(BankTimeoutException.class);
        assertThat(recordedResult(reference)).isEqualTo("APPROVED");
    }

    @Test
    void repeatedReferenceReturnsTheFirstResult() {
        UUID reference = UUID.randomUUID();
        bank.charge(reference, 100, Bank.TestOutcome.DECLINE);
        assertThat(bank.charge(reference, 100, Bank.TestOutcome.SUCCESS)).isEqualTo(Bank.Result.DECLINED);
        assertThatThrownBy(() -> bank.charge(reference, 200, Bank.TestOutcome.SUCCESS))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    void refusesToRunInsideADatabaseTransaction() {
        assertThatThrownBy(() -> tx.executeWithoutResult(
                s -> bank.charge(UUID.randomUUID(), 100, Bank.TestOutcome.SUCCESS)))
                .hasMessage("Never call the bank inside a database transaction");
    }

    @Test
    void findResultKnowsOnlyWhatTheBankHasSeen() {
        UUID reference = UUID.randomUUID();
        assertThat(bank.findResult(reference)).isEmpty();
        bank.charge(reference, 100, Bank.TestOutcome.DECLINE);
        assertThat(bank.findResult(reference)).contains(Bank.Result.DECLINED);
    }

    @Test
    void cancelledReferenceCanNeverMoveMoney() {
        UUID reference = UUID.randomUUID();
        assertThat(bank.cancel(reference)).isEqualTo(Bank.Result.DECLINED);
        assertThat(bank.charge(reference, 100, Bank.TestOutcome.SUCCESS)).isEqualTo(Bank.Result.DECLINED);
        assertThat(bank.findResult(reference)).contains(Bank.Result.DECLINED);
    }

    @Test
    void cancellingAProcessedReferenceReturnsItsRealResult() {
        UUID reference = UUID.randomUUID();
        bank.charge(reference, 100, Bank.TestOutcome.SUCCESS);
        assertThat(bank.cancel(reference)).isEqualTo(Bank.Result.APPROVED);
        assertThat(bank.findResult(reference)).contains(Bank.Result.APPROVED);
    }
}
