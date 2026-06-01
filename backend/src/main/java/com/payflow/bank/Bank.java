package com.payflow.bank;

import java.util.UUID;

/**
 * What PayFlow needs from a bank. The reference is our own payment or refund ID: repeating it
 * returns the first result and never moves money twice.
 *
 * <p>Every call may throw {@link BankTimeoutException}, which means "result unknown", not "failed".
 */
public interface Bank {

    enum Result {
        APPROVED,
        DECLINED
    }

    /** What the tester chose on the checkout page. A real bank would get payment details instead. */
    enum TestOutcome {
        SUCCESS,
        DECLINE,
        TIMEOUT
    }

    Result charge(UUID reference, long amount, TestOutcome outcome);

    Result refund(UUID reference, long amount);
}
