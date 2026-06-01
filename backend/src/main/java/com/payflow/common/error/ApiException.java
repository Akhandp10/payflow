package com.payflow.common.error;

import java.time.Duration;
import org.springframework.http.HttpStatus;

/** An expected failure with a message that is safe to show to the caller. */
public class ApiException extends RuntimeException {

    private final HttpStatus status;
    private final Duration retryAfter;

    private ApiException(HttpStatus status, String message) {
        this(status, message, null);
    }

    private ApiException(HttpStatus status, String message, Duration retryAfter) {
        super(message);
        this.status = status;
        this.retryAfter = retryAfter;
    }

    public static ApiException badRequest(String message) {
        return new ApiException(HttpStatus.BAD_REQUEST, message);
    }

    public static ApiException unauthorized(String message) {
        return new ApiException(HttpStatus.UNAUTHORIZED, message);
    }

    public static ApiException notFound(String message) {
        return new ApiException(HttpStatus.NOT_FOUND, message);
    }

    public static ApiException conflict(String message) {
        return new ApiException(HttpStatus.CONFLICT, message);
    }

    public static ApiException tooManyRequests(Duration retryAfter) {
        long minutes = retryAfter.toMinutes() + 1;
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                "Too many attempts. Try again in " + minutes + (minutes == 1 ? " minute" : " minutes"), retryAfter);
    }

    /** When the caller may try again, or null if waiting does not help. */
    public Duration retryAfter() {
        return retryAfter;
    }

    public HttpStatus status() {
        return status;
    }
}
