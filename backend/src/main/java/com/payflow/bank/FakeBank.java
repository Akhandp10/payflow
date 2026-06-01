package com.payflow.bank;

import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Remembers each result in its own schema, so the truth survives a restart of PayFlow. */
@Component
class FakeBank implements Bank {

    private record Operation(String type, long amount, Result result) {
    }

    private final JdbcClient jdbc;
    private final Result timeoutResult;

    /** @param timeoutResult what really happened to a charge that timed out */
    FakeBank(JdbcClient jdbc, @Value("${payflow.bank.timeout-result}") Result timeoutResult) {
        this.jdbc = jdbc;
        this.timeoutResult = timeoutResult;
    }

    @Override
    public Result charge(UUID reference, long amount, TestOutcome outcome) {
        Result result = switch (outcome) {
            case SUCCESS -> Result.APPROVED;
            case DECLINE -> Result.DECLINED;
            case TIMEOUT -> timeoutResult;
        };
        Result recorded = record(reference, "CHARGE", amount, result);
        if (outcome == TestOutcome.TIMEOUT) {
            throw new BankTimeoutException(reference); // the work is done, but the answer is lost
        }
        return recorded;
    }

    @Override
    public Result refund(UUID reference, long amount) {
        return record(reference, "REFUND", amount, Result.APPROVED);
    }

    private Result record(UUID reference, String type, long amount, Result result) {
        requireNoTransaction();
        jdbc.sql("""
                INSERT INTO fake_bank.operations (reference, type, amount, result)
                VALUES (:reference, :type, :amount, :result)
                ON CONFLICT DO NOTHING
                """)
                .param("reference", reference)
                .param("type", type)
                .param("amount", amount)
                .param("result", result.name())
                .update();
        Operation first = jdbc.sql("SELECT type, amount, result FROM fake_bank.operations WHERE reference = :reference")
                .param("reference", reference)
                .query((rs, row) -> new Operation(
                        rs.getString("type"), rs.getLong("amount"), Result.valueOf(rs.getString("result"))))
                .single();
        if (!first.type().equals(type) || first.amount() != amount) {
            throw new IllegalArgumentException("Reference was already used for a different operation: " + reference);
        }
        return first.result();
    }

    /** A slow bank must never keep a database connection and its locks waiting. */
    private static void requireNoTransaction() {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Never call the bank inside a database transaction");
        }
    }
}
