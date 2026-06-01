package com.payflow.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.util.StringUtils;

/**
 * Google login is off until both the client ID and the secret are set. The other values are empty
 * in production, which means "the real Google". Tests point them to a fake one.
 */
@ConfigurationProperties("payflow.google")
record GoogleProperties(String clientId, String clientSecret, String authorizationUri, String tokenUri,
        String jwkSetUri, String issuerUri) {

    GoogleProperties {
        if (StringUtils.hasText(clientId) != StringUtils.hasText(clientSecret)) {
            throw new IllegalArgumentException("Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither");
        }
    }

    boolean enabled() {
        return StringUtils.hasText(clientId);
    }

    ClientRegistration registration(String redirectUri) {
        ClientRegistration.Builder google = CommonOAuth2Provider.GOOGLE.getBuilder("google")
                .clientId(clientId)
                .clientSecret(clientSecret)
                .scope("openid", "email", "profile")
                .redirectUri(redirectUri)
                .userInfoUri(null); // the signed ID token already has everything we need
        if (StringUtils.hasText(authorizationUri)) {
            google.authorizationUri(authorizationUri).tokenUri(tokenUri).jwkSetUri(jwkSetUri).issuerUri(issuerUri);
        }
        return google.build();
    }

    /** Leaves out the secret, so it cannot end up in a log. */
    @Override
    public String toString() {
        return "GoogleProperties[enabled=" + enabled() + "]";
    }
}
