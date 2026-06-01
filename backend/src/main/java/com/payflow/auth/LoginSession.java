package com.payflow.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.authority.AuthorityUtils;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfAuthenticationStrategy;
import org.springframework.security.web.csrf.CsrfTokenRepository;
import org.springframework.stereotype.Component;

/**
 * Starts and ends a merchant's login. Password and Google logins both end up here, so they create
 * exactly the same session. It is stored in PostgreSQL, and the browser only gets its random ID.
 */
@Component
class LoginSession {

    static final String MERCHANT = "MERCHANT";
    static final Duration MAX_AGE = Duration.ofHours(24);

    private static final String STARTED_AT = "login.startedAt";

    private final SecurityContextRepository contexts;
    private final CsrfAuthenticationStrategy csrf;
    private final Clock clock;

    LoginSession(SecurityContextRepository contexts, CsrfTokenRepository csrfTokens, Clock clock) {
        this.contexts = contexts;
        this.csrf = new CsrfAuthenticationStrategy(csrfTokens);
        this.clock = clock;
    }

    void start(UUID merchantId, HttpServletRequest request, HttpServletResponse response) {
        // A new session, not the old one with more rights: an attacker may know the old ID
        end(request);
        request.getSession(true).setAttribute(STARTED_AT, clock.instant());

        Authentication login = UsernamePasswordAuthenticationToken.authenticated(
                merchantId.toString(), null, AuthorityUtils.createAuthorityList("ROLE_" + MERCHANT));
        SecurityContext context = SecurityContextHolder.createEmptyContext();
        context.setAuthentication(login);
        SecurityContextHolder.setContext(context);
        contexts.saveContext(context, request, response);
        csrf.onAuthentication(login, request, response);
    }

    /** Deletes the session on the server, so a copied cookie stops working too. */
    void end(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session != null) {
            session.invalidate();
        }
        SecurityContextHolder.clearContext();
    }

    /** The merchant this browser is logged in as, read from the stored session. */
    Optional<UUID> merchantId(HttpServletRequest request) {
        Authentication login = contexts.loadDeferredContext(request).get().getAuthentication();
        return login == null ? Optional.empty() : Optional.of(UUID.fromString(login.getName()));
    }

    /** Idle sessions end by themselves. This also ends one that is kept busy for more than a day. */
    boolean isTooOld(HttpSession session) {
        return session.getAttribute(STARTED_AT) instanceof Instant startedAt
                && clock.instant().isAfter(startedAt.plus(MAX_AGE));
    }
}
