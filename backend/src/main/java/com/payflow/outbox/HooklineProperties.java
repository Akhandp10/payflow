package com.payflow.outbox;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("payflow.hookline")
record HooklineProperties(boolean enabled, String url, String apiKey, Duration connectTimeout, Duration readTimeout) {

    HooklineProperties {
        if (enabled && (isBlank(url) || isBlank(apiKey))) {
            throw new IllegalArgumentException("HOOKLINE_ENABLED needs HOOKLINE_URL and HOOKLINE_API_KEY");
        }
    }

    private static boolean isBlank(String value) {
        return value == null || value.isBlank();
    }

    /** Leaves out the API key, so it cannot end up in a log. */
    @Override
    public String toString() {
        return "HooklineProperties[enabled=" + enabled + ", url=" + url + "]";
    }
}
