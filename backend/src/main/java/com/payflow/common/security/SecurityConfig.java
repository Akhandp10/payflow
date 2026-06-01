package com.payflow.common.security;

import jakarta.servlet.DispatcherType;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

/**
 * One filter chain per kind of caller. This class has the chains without a login session: the
 * server API and the public routes. The dashboard's chain is in the auth module. An API key means
 * nothing to the dashboard, and the dashboard's cookie means nothing here.
 */
@Configuration
class SecurityConfig {

    private final ProblemWriter problems;

    SecurityConfig(ProblemWriter problems) {
        this.problems = problems;
    }

    @Bean
    @Order(1)
    SecurityFilterChain serverApi(HttpSecurity http, ApiKeyAuthenticator authenticator) throws Exception {
        return stateless(http)
                .securityMatcher("/api/v1/**")
                .authorizeHttpRequests(a -> a.anyRequest().authenticated())
                .addFilterBefore(new ApiKeyFilter(authenticator), UsernamePasswordAuthenticationFilter.class)
                .build();
    }

    /** Everything else is closed unless it is listed here. */
    @Bean
    @Order(3)
    SecurityFilterChain publicRoutes(HttpSecurity http) throws Exception {
        return stateless(http)
                .authorizeHttpRequests(a -> a
                        .dispatcherTypeMatchers(DispatcherType.ERROR).permitAll()
                        .requestMatchers("/actuator/health").permitAll()
                        // The unguessable order token in the path is the credential
                        .requestMatchers("/checkout/**").permitAll()
                        .requestMatchers("/swagger-ui.html", "/swagger-ui/**", "/v3/api-docs/**").permitAll()
                        .anyRequest().denyAll())
                .build();
    }

    /** These routes ignore cookies, so there is nothing for a CSRF attack to abuse. */
    private HttpSecurity stateless(HttpSecurity http) throws Exception {
        return http
                .csrf(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .exceptionHandling(e -> e.authenticationEntryPoint((req, response, ex) -> problems.unauthorized(response)));
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
