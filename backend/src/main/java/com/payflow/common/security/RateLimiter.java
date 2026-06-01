package com.payflow.common.security;

import com.payflow.common.error.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Allows a number of attempts per key in a time window. The counts live in memory, so each server
 * counts separately and a restart clears them.
 */
public class RateLimiter {

    /** An attacker can invent endless keys, so the oldest are dropped instead of filling the memory. */
    private static final int MAX_KEYS = 50_000;

    private record Window(Instant endsAt, int attempts) {
    }

    private final int limit;
    private final Duration length;
    private final Clock clock;
    private final Map<String, Window> windows = new LinkedHashMap<>(16, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Window> eldest) {
            return size() > MAX_KEYS;
        }
    };

    public RateLimiter(int limit, Duration length, Clock clock) {
        this.limit = limit;
        this.length = length;
        this.clock = clock;
    }

    /** Counts one attempt. Throws 429 if there were already too many in this window. */
    public synchronized void attempt(String key) {
        Instant now = clock.instant();
        Window window = windows.get(key);
        if (window == null || !now.isBefore(window.endsAt())) {
            window = new Window(now.plus(length), 0);
        }
        if (window.attempts() >= limit) {
            throw ApiException.tooManyRequests(Duration.between(now, window.endsAt()));
        }
        windows.put(key, new Window(window.endsAt(), window.attempts() + 1));
    }

    public synchronized void clear(String key) {
        windows.remove(key);
    }
}
