package com.payflow.auth;

import java.io.Serializable;

/** A new Google user who still has to choose a business name. This is not a login. */
record PendingSignup(String subject, String email) implements Serializable {

    static final String IN_SESSION = "google.signup";
}
