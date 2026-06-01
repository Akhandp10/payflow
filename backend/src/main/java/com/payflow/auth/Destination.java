package com.payflow.auth;

import java.util.Set;

/** Pages a login may lead to. Anything else is ignored, so a link cannot send people to another site. */
final class Destination {

    static final String DEFAULT = "/overview";

    private static final Set<String> ALLOWED =
            Set.of("/overview", "/payments", "/orders", "/refunds", "/ledger", "/developers", "/settings");

    private Destination() {
    }

    static String of(String requested) {
        return requested != null && ALLOWED.contains(requested) ? requested : DEFAULT;
    }
}
