package com.payflow.auth;

import com.payflow.common.AppProperties;
import com.payflow.merchant.MerchantService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.web.authentication.AuthenticationFailureHandler;
import org.springframework.security.web.authentication.AuthenticationSuccessHandler;
import org.springframework.stereotype.Component;

/**
 * Decides what happens when someone comes back from Google. Spring has already checked the state,
 * nonce, signature, issuer, audience and expiry time. The error codes in the addresses are turned
 * into friendly messages by the web page.
 */
@Component
class GoogleLoginFinish implements AuthenticationSuccessHandler, AuthenticationFailureHandler {

    private static final Logger log = LoggerFactory.getLogger(GoogleLoginFinish.class);
    private static final int SIGNUP_SECONDS = (int) Duration.ofMinutes(15).toSeconds();

    private final GoogleAccounts accounts;
    private final MerchantService merchants;
    private final LoginSession login;
    private final AppProperties app;

    GoogleLoginFinish(GoogleAccounts accounts, MerchantService merchants, LoginSession login, AppProperties app) {
        this.accounts = accounts;
        this.merchants = merchants;
        this.login = login;
        this.app = app;
    }

    @Override
    public void onAuthenticationSuccess(HttpServletRequest request, HttpServletResponse response,
            Authentication authentication) throws IOException {
        OidcUser google = (OidcUser) authentication.getPrincipal();
        GoogleAttempt attempt = takeAttempt(request).orElse(new GoogleAttempt(Destination.DEFAULT, null));
        String page = attempt.linkTo() == null
                ? logIn(google, attempt.destination(), request, response)
                : link(google, attempt.linkTo(), request);
        redirect(response, page);
    }

    private String logIn(OidcUser google, String destination, HttpServletRequest request,
            HttpServletResponse response) {
        // Only the subject identifies a person. Google accounts can change their email address.
        Optional<UUID> merchantId = accounts.findMerchant(google.getSubject());
        if (merchantId.isPresent()) {
            login.start(merchantId.get(), request, response);
            return destination;
        }
        if (google.getEmail() == null || !Boolean.TRUE.equals(google.getEmailVerified())) {
            return "/login?error=google_unverified";
        }
        // Never link by email: whoever created that account may not be the owner of this address
        if (merchants.emailIsTaken(google.getEmail())) {
            return "/login?error=google_email_exists";
        }
        login.end(request);
        HttpSession session = request.getSession(true);
        session.setMaxInactiveInterval(SIGNUP_SECONDS);
        session.setAttribute(PendingSignup.IN_SESSION, new PendingSignup(google.getSubject(), google.getEmail()));
        return "/welcome";
    }

    private String link(OidcUser google, UUID merchantId, HttpServletRequest request) {
        if (!login.merchantId(request).equals(Optional.of(merchantId))) {
            return "/login?error=session_expired";
        }
        return switch (accounts.link(merchantId, google.getSubject())) {
            case LINKED -> "/settings?done=google_linked";
            case USED_BY_ANOTHER_MERCHANT -> "/settings?error=google_in_use";
            case MERCHANT_HAS_ANOTHER_GOOGLE_ACCOUNT -> "/settings?error=google_already_linked";
        };
    }

    @Override
    public void onAuthenticationFailure(HttpServletRequest request, HttpServletResponse response,
            AuthenticationException exception) throws IOException {
        boolean linking = takeAttempt(request).map(GoogleAttempt::linkTo).isPresent();
        String code = exception instanceof OAuth2AuthenticationException e ? e.getError().getErrorCode() : "unknown";
        String error = switch (code) {
            case "access_denied" -> "google_cancelled";
            case "authorization_request_not_found" -> "google_expired";
            default -> {
                log.warn("Google login failed: {}", code);
                yield "google_failed";
            }
        };
        redirect(response, (linking ? "/settings" : "/login") + "?error=" + error);
    }

    private static Optional<GoogleAttempt> takeAttempt(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null) {
            return Optional.empty();
        }
        GoogleAttempt attempt = (GoogleAttempt) session.getAttribute(GoogleAttempt.IN_SESSION);
        session.removeAttribute(GoogleAttempt.IN_SESSION);
        return Optional.ofNullable(attempt);
    }

    private void redirect(HttpServletResponse response, String page) throws IOException {
        response.sendRedirect(app.url() + page);
    }
}
