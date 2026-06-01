package com.payflow.bank;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/** Finds out what really happened to a payment or refund when the bank's first answer was lost. */
@Component
public class BankReconciler {

    /**
     * @param startAfter  leave newer items alone, because their request is probably still running
     * @param cancelAfter how long to wait for a request that the bank has never seen
     */
    @ConfigurationProperties("payflow.reconciliation")
    record Settings(Duration startAfter, Duration cancelAfter) {
    }

    private final Bank bank;
    private final Settings settings;
    private final Clock clock;

    BankReconciler(Bank bank, Settings settings, Clock clock) {
        this.bank = bank;
        this.settings = settings;
        this.clock = clock;
    }

    /** Only items created before this time should be reconciled. */
    public Instant createdBefore() {
        return clock.instant().minus(settings.startAfter());
    }

    /**
     * Returns the final result, or empty if it is still too early to decide.
     *
     * <p>If the bank never saw the request, it is not enough to call the payment failed: the
     * request could still arrive late and take the money. So we cancel the reference at the bank
     * first. If the request arrives just before the cancel, we get its real result instead.
     */
    public Optional<Bank.Result> resolve(UUID reference, Instant createdAt) {
        Optional<Bank.Result> result = bank.findResult(reference);
        if (result.isEmpty() && createdAt.isBefore(clock.instant().minus(settings.cancelAfter()))) {
            return Optional.of(bank.cancel(reference));
        }
        return result;
    }
}
