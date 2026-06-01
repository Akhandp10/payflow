package com.payflow.auth;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.InstantSource;
import java.time.ZoneOffset;
import java.util.UUID;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;

class SessionAgeTest {

    private Instant now = Instant.parse("2026-06-01T10:00:00Z");
    private final Clock clock = ((InstantSource) () -> now).withZone(ZoneOffset.UTC);

    @AfterEach
    void forgetTheLogin() {
        SecurityContextHolder.clearContext(); // otherwise the next test on this thread would inherit it
    }

    @Test
    void aSessionEndsAfterADayEvenIfItIsKeptBusy() {
        LoginSession login = new LoginSession(
                new HttpSessionSecurityContextRepository(), new CookieCsrfTokenRepository(), clock);
        MockHttpServletRequest request = new MockHttpServletRequest();
        login.start(UUID.randomUUID(), request, new MockHttpServletResponse());

        now = now.plus(Duration.ofHours(24));
        assertThat(login.isTooOld(request.getSession())).isFalse();
        now = now.plusSeconds(1);
        assertThat(login.isTooOld(request.getSession())).isTrue();
    }
}
