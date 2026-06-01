package com.payflow.outbox;

import java.time.Duration;
import java.util.concurrent.ThreadLocalRandom;

/** Exponential backoff with jitter: about 5s, 10s, 20s ... up to 1 hour. */
final class RetryDelay {

    private static final long FIRST_MILLIS = 5_000;
    private static final long MAX_MILLIS = 3_600_000;

    private RetryDelay() {
    }

    /** Picks a random delay between half and all of the backoff, so retries do not arrive in one wave. */
    static Duration after(int attempt) {
        int doublings = Math.min(attempt - 1, 10); // 5s doubled 10 times is already over the maximum
        long backoff = Math.min(FIRST_MILLIS << doublings, MAX_MILLIS);
        return Duration.ofMillis(ThreadLocalRandom.current().nextLong(backoff / 2, backoff + 1));
    }
}
