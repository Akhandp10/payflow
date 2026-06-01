package com.payflow.payment;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PaymentRulesTest {

    @ParameterizedTest
    @CsvSource({"10000, 200", "1, 0", "49, 0", "50, 1", "99, 1", "149, 2", "100000000, 2000000"})
    void feeIsTwoPercentRoundedDown(long amount, long fee) {
        assertThat(new FeeCalculator(200).feeFor(amount)).isEqualTo(fee);
    }

    @ParameterizedTest
    @CsvSource({
            "PROCESSING, PROCESSING, false", "PROCESSING, SUCCEEDED, true", "PROCESSING, FAILED, true",
            "SUCCEEDED, PROCESSING, false", "SUCCEEDED, SUCCEEDED, false", "SUCCEEDED, FAILED, false",
            "FAILED, PROCESSING, false", "FAILED, SUCCEEDED, false", "FAILED, FAILED, false"})
    void onlyProcessingPaymentsCanChange(PaymentStatus from, PaymentStatus to, boolean allowed) {
        assertThat(from.canBecome(to)).isEqualTo(allowed);
    }

    @Test
    void failedPaymentCannotSucceedLater() {
        Payment payment = new Payment(UUID.randomUUID(), UUID.randomUUID(), 100, 2, Instant.now());
        payment.fail(Instant.now());
        assertThatThrownBy(() -> payment.succeed(Instant.now())).isInstanceOf(IllegalStateException.class);
        assertThat(payment.getStatus()).isEqualTo(PaymentStatus.FAILED);
    }
}
