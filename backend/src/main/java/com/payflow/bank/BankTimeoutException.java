package com.payflow.bank;

import java.util.UUID;

/** The bank did not answer in time. It may or may not have moved the money. */
public class BankTimeoutException extends RuntimeException {

    public BankTimeoutException(UUID reference) {
        super("Bank did not answer in time for " + reference);
    }
}
