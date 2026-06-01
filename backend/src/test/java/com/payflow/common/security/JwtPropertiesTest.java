package com.payflow.common.security;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.context.annotation.Configuration;

class JwtPropertiesTest {

    @Configuration
    @EnableConfigurationProperties(JwtProperties.class)
    static class Config {
    }

    private final ApplicationContextRunner app = new ApplicationContextRunner()
            .withUserConfiguration(Config.class)
            .withPropertyValues("payflow.jwt.ttl=60m");

    @Test
    void appRefusesToStartWithoutASecret() {
        app.withPropertyValues("payflow.jwt.secret=").run(context -> assertThat(context).hasFailed());
    }

    @Test
    void shortSecretIsRejectedWithoutPrintingIt() {
        app.withPropertyValues("payflow.jwt.secret=too-short-value").run(context -> {
            assertThat(context).hasFailed();
            assertThat(context.getStartupFailure())
                    .hasStackTraceContaining("JWT_SECRET must be set and at least 32 bytes long");
            assertThat(context.getStartupFailure().toString()).doesNotContain("too-short-value");
        });
    }

    @Test
    void longSecretIsAccepted() {
        app.withPropertyValues("payflow.jwt.secret=" + "x".repeat(32))
                .run(context -> assertThat(context).hasNotFailed());
    }
}
