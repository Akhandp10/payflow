package com.payflow.auth;

import java.io.Serializable;
import java.util.UUID;

/**
 * What a visitor wanted when they were sent to Google. Kept in the session until they return.
 *
 * @param linkTo the merchant to add Google to, or null for an ordinary login
 */
record GoogleAttempt(String destination, UUID linkTo) implements Serializable {

    static final String IN_SESSION = "google.attempt";
}
