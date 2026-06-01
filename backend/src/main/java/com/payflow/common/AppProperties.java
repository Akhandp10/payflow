package com.payflow.common;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * The address people use to open PayFlow. It is a fixed setting and never taken from request
 * headers, so a forged header cannot send a login somewhere else.
 */
@ConfigurationProperties("payflow.app")
public record AppProperties(String url) {

    public AppProperties {
        if (url == null || !url.matches("https?://[^/]+")) {
            throw new IllegalArgumentException("APP_URL must look like https://payflow.example, without a path");
        }
    }

    public boolean usesHttps() {
        return url.startsWith("https://");
    }
}
