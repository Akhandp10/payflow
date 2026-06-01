package com.payflow.common.security;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("payflow.jwt")
record JwtProperties(String secret, Duration ttl) {

    // Checked here, not with @Size, because Spring prints rejected values in the startup log
    JwtProperties {
        if (secret == null || secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalArgumentException("JWT_SECRET must be set and at least 32 bytes long");
        }
    }

    @Override
    public String toString() {
        return "JwtProperties[ttl=" + ttl + "]";
    }
}
