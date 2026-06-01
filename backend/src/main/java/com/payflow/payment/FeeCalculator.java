package com.payflow.payment;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Basis points keep the maths in whole numbers: 200 basis points = 2%. */
@Component
class FeeCalculator {

    private static final long ONE_HUNDRED_PERCENT = 10_000;

    private final int basisPoints;

    FeeCalculator(@Value("${payflow.payment.fee-basis-points}") int basisPoints) {
        if (basisPoints < 0 || basisPoints >= ONE_HUNDRED_PERCENT) {
            throw new IllegalArgumentException("Fee must be at least 0% and below 100%");
        }
        this.basisPoints = basisPoints;
    }

    /** Integer division rounds down, so a part of a paisa stays with the merchant. */
    long feeFor(long amount) {
        return Math.multiplyExact(amount, basisPoints) / ONE_HUNDRED_PERCENT;
    }
}
