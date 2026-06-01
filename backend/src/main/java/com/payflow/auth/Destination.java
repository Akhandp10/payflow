package com.payflow.auth;

import java.util.Set;

/** Pages a login may lead to. Anything else is ignored, so a link cannot send people to another site. */
final class Destination {

    static final String DEFAULT = "/orders";

    private static final Set<String> ALLOWED =
            Set.of("/orders", "/payments", "/refunds", "/api-keys", "/settings");

    private Destination() {
    }

    static String of(String requested) {
        return requested != null && ALLOWED.contains(requested) ? requested : DEFAULT;
    }
}
