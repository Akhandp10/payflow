package com.payflow.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.payflow.common.error.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class RateLimiterTest {

    private Instant now = Instant.parse("2026-06-01T10:00:00Z");
    private final Clock clock = ((InstantSource) () -> now).withZone(ZoneOffset.UTC);
    private final RateLimiter limiter = new RateLimiter(3, Duration.ofMinutes(15), clock);

    private void attempts(String key, int count) {
        for (int i = 0; i < count; i++) {
            limiter.attempt(key);
        }
    }

    @Test
    void blocksAfterTheLimitUntilTheWindowEnds() {
        attempts("a", 3);
        now = now.plus(Duration.ofMinutes(10));
        assertThatThrownBy(() -> limiter.attempt("a"))
                .hasMessage("Too many attempts. Try again in 6 minutes")
                .satisfies(e -> assertThat(((ApiException) e).retryAfter()).isEqualTo(Duration.ofMinutes(5)));
        assertThatCode(() -> limiter.attempt("b")).doesNotThrowAnyException();

        now = now.plus(Duration.ofMinutes(5));
        assertThatCode(() -> attempts("a", 3)).doesNotThrowAnyException();
    }

    @Test
    void clearStartsAgain() {
        attempts("a", 3);
        limiter.clear("a");
        assertThatCode(() -> attempts("a", 3)).doesNotThrowAnyException();
    }

    @Test
    void inventedKeysCannotFillTheMemory() {
        attempts("first", 3);
        for (int i = 0; i < 50_000; i++) {
            limiter.attempt("invented-" + i);
        }
        assertThatCode(() -> limiter.attempt("first")).as("the oldest key was dropped").doesNotThrowAnyException();
    }
}
