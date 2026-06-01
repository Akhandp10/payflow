package com.payflow.auth;

import com.payflow.common.AppProperties;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;
import java.time.Duration;
import java.util.UUID;
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository;
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository;
import org.springframework.security.oauth2.client.web.DefaultOAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestResolver;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;

/**
 * Runs when someone opens /auth/start/google. Spring builds the request to Google, with a random
 * state, nonce and PKCE challenge. We only remember what the visitor wanted.
 */
class GoogleLoginStart implements OAuth2AuthorizationRequestResolver {

    static final String START_PATH = "/auth/start";
    static final String CALLBACK_PATH = "/auth/callback/google";

    private static final String LINK_REQUESTED = "google.linkRequested";
    private static final int VISITOR_SESSION_SECONDS = (int) Duration.ofMinutes(15).toSeconds();

    private final DefaultOAuth2AuthorizationRequestResolver spring;
    private final LoginSession login;

    GoogleLoginStart(ClientRegistrationRepository registrations, LoginSession login) {
        this.spring = new DefaultOAuth2AuthorizationRequestResolver(registrations, START_PATH);
        this.spring.setAuthorizationRequestCustomizer(OAuth2AuthorizationRequestCustomizers.withPkce()
                // Always let people choose the account, which matters on shared computers
                .andThen(request -> request.additionalParameters(p -> p.put("prompt", "select_account"))));
        this.login = login;
    }

    static ClientRegistrationRepository registrations(GoogleProperties google, AppProperties app) {
        return new InMemoryClientRegistrationRepository(google.registration(app.url() + CALLBACK_PATH));
    }

    /** The next visit to Google adds it to this merchant. Called only by a CSRF-protected request. */
    static void requestLink(HttpSession session, UUID merchantId) {
        session.setAttribute(LINK_REQUESTED, merchantId);
    }

    @Override
    public OAuth2AuthorizationRequest resolve(HttpServletRequest request) {
        return remember(request, spring.resolve(request));
    }

    @Override
    public OAuth2AuthorizationRequest resolve(HttpServletRequest request, String registrationId) {
        return remember(request, spring.resolve(request, registrationId));
    }

    private OAuth2AuthorizationRequest remember(HttpServletRequest request, OAuth2AuthorizationRequest toGoogle) {
        if (toGoogle == null) {
            return null; // this request is not the start of a Google login
        }
        HttpSession session = request.getSession();
        UUID merchantId = login.merchantId(request).orElse(null);
        // Used at most once, and only by the merchant who asked for it
        boolean link = merchantId != null && merchantId.equals(session.getAttribute(LINK_REQUESTED));
        session.removeAttribute(LINK_REQUESTED);
        session.setAttribute(GoogleAttempt.IN_SESSION,
                new GoogleAttempt(Destination.of(request.getParameter("next")), link ? merchantId : null));
        if (merchantId == null) {
            session.setMaxInactiveInterval(VISITOR_SESSION_SECONDS);
        }
        return toGoogle;
    }
}
