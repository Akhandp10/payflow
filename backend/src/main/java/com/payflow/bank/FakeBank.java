package com.payflow.bank;

import java.sql.Types;
import java.time.Duration;
import java.util.Optional;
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
    private final Duration latency;

    /**
     * @param timeoutResult what really happened to a charge that timed out
     * @param latency       how long the bank takes to answer
     */
    FakeBank(JdbcClient jdbc, @Value("${payflow.bank.timeout-result}") Result timeoutResult,
            @Value("${payflow.bank.latency}") Duration latency) {
        this.jdbc = jdbc;
        this.timeoutResult = timeoutResult;
        this.latency = latency;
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

    @Override
    public Optional<Result> findResult(UUID reference) {
        requireNoTransaction();
        return find(reference).map(Operation::result);
    }

    @Override
    public Result cancel(UUID reference) {
        requireNoTransaction();
        return insertOrFind(reference, "CANCEL", null, Result.DECLINED).result();
    }

    private Result record(UUID reference, String type, long amount, Result result) {
        requireNoTransaction();
        waitLikeARealBank();
        Operation first = insertOrFind(reference, type, amount, result);
        if (first.type().equals("CANCEL")) {
            return first.result(); // the request arrived after it was cancelled
        }
        if (!first.type().equals(type) || first.amount() != amount) {
            throw new IllegalArgumentException("Reference was already used for a different operation: " + reference);
        }
        return first.result();
    }

    private void waitLikeARealBank() {
        try {
            Thread.sleep(latency);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Interrupted while waiting for the bank", e);
        }
    }

    /** The primary key decides which operation came first, even if two arrive together. */
    private Operation insertOrFind(UUID reference, String type, Long amount, Result result) {
        jdbc.sql("""
                INSERT INTO fake_bank.operations (reference, type, amount, result)
                VALUES (:reference, :type, :amount, :result)
                ON CONFLICT DO NOTHING
                """)
                .param("reference", reference)
                .param("type", type)
                .param("amount", amount, Types.BIGINT)
                .param("result", result.name())
                .update();
        return find(reference).orElseThrow();
    }

    private Optional<Operation> find(UUID reference) {
        return jdbc.sql("SELECT type, amount, result FROM fake_bank.operations WHERE reference = :reference")
                .param("reference", reference)
                .query((rs, row) -> new Operation(
                        rs.getString("type"), rs.getLong("amount"), Result.valueOf(rs.getString("result"))))
                .optional();
    }

    /** A slow bank must never keep a database connection and its locks waiting. */
    private static void requireNoTransaction() {
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            throw new IllegalStateException("Never call the bank inside a database transaction");
        }
    }
}
