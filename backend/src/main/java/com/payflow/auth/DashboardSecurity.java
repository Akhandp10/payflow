package com.payflow.auth;

import com.payflow.common.AppProperties;
import com.payflow.common.security.ProblemWriter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import java.io.IOException;
import java.util.List;
import java.util.regex.Pattern;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.security.config.ObjectPostProcessor;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.annotation.web.configurers.oauth2.client.OAuth2LoginConfigurer;
import org.springframework.security.core.Authentication;
import org.springframework.security.oauth2.client.OAuth2AuthorizedClient;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizedClientRepository;
import org.springframework.security.oauth2.client.web.OAuth2LoginAuthenticationFilter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.security.web.context.RequestAttributeSecurityContextRepository;
import org.springframework.security.web.context.SecurityContextHolderFilter;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.session.web.http.CookieSerializer;
import org.springframework.session.web.http.DefaultCookieSerializer;
import org.springframework.web.filter.OncePerRequestFilter;

/** Security for the dashboard: a session cookie, CSRF protection and login with Google. */
@Configuration
class DashboardSecurity {

    static final String SESSION_COOKIE = "payflow_session";

    @Bean
    @Order(2)
    SecurityFilterChain dashboard(HttpSecurity http, GoogleProperties google, AppProperties app, LoginSession login,
            GoogleLoginFinish googleFinish, SecurityContextRepository contexts, CookieCsrfTokenRepository csrfTokens,
            ProblemWriter problems) throws Exception {
        http
                .securityMatcher("/dashboard/**", "/auth/**")
                .authorizeHttpRequests(a -> a
                        .requestMatchers("/auth/**").permitAll()
                        .anyRequest().hasRole(LoginSession.MERCHANT))
                .securityContext(s -> s.securityContextRepository(contexts))
                // Browsers send cookies by themselves, so every change must also carry a token in a
                // header, which another website cannot read or set. This includes login and sign-up.
                .csrf(c -> c.spa().csrfTokenRepository(csrfTokens))
                .logout(AbstractHttpConfigurer::disable) // AuthController does this
                .requestCache(AbstractHttpConfigurer::disable) // we only redirect to pages in Destination
                .exceptionHandling(e -> e
                        .authenticationEntryPoint((request, response, ex) -> problems.unauthorized(response))
                        .accessDeniedHandler((request, response, ex) -> problems.write(response, HttpStatus.FORBIDDEN,
                                "This page is out of date. Reload it and try again")))
                .addFilterBefore(new OldSessionFilter(login), SecurityContextHolderFilter.class);
        if (google.enabled()) {
            http.oauth2Login(o -> googleLogin(o, google, app, login, googleFinish));
        }
        return http.build();
    }

    private static void googleLogin(OAuth2LoginConfigurer<HttpSecurity> oauth2, GoogleProperties google,
            AppProperties app, LoginSession login, GoogleLoginFinish finish) {
        var registrations = GoogleLoginStart.registrations(google, app);
        oauth2
                .clientRegistrationRepository(registrations)
                .authorizationEndpoint(a -> a.authorizationRequestResolver(new GoogleLoginStart(registrations, login)))
                .redirectionEndpoint(r -> r.baseUri(GoogleLoginStart.CALLBACK_PATH))
                .authorizedClientRepository(new ForgetGoogleTokens())
                .successHandler(finish)
                .failureHandler(finish)
                .addObjectPostProcessor(new LeaveTheSessionAlone());
    }

    /**
     * Coming back from Google is not yet a login: GoogleLoginFinish and LoginSession decide that.
     * By default Spring would already save the Google user in the session. It would also give the
     * session a new ID, and deleting it later in the same request would then miss the stored one.
     */
    private static class LeaveTheSessionAlone implements ObjectPostProcessor<OAuth2LoginAuthenticationFilter> {

        @Override
        public <O extends OAuth2LoginAuthenticationFilter> O postProcess(O filter) {
            filter.setSecurityContextRepository(new RequestAttributeSecurityContextRepository());
            filter.setSessionAuthenticationStrategy(new NullAuthenticatedSessionStrategy());
            return filter;
        }
    }

    @Bean
    SecurityContextRepository securityContextRepository() {
        return new HttpSessionSecurityContextRepository();
    }

    /** The page must read this cookie to copy it into a header. It is useless without the session cookie. */
    @Bean
    CookieCsrfTokenRepository csrfTokenRepository(AppProperties app) {
        CookieCsrfTokenRepository tokens = CookieCsrfTokenRepository.withHttpOnlyFalse();
        tokens.setCookiePath("/");
        tokens.setCookieCustomizer(cookie -> cookie.secure(app.usesHttps()).sameSite("Lax"));
        return tokens;
    }

    /** SameSite=Lax, because with Strict the browser would not send the cookie on the way back from Google. */
    @Bean
    CookieSerializer sessionCookie(AppProperties app) {
        DefaultCookieSerializer cookie = new SessionIdCookie();
        cookie.setCookieName(SESSION_COOKIE);
        cookie.setCookiePath("/");
        cookie.setUseHttpOnlyCookie(true);
        cookie.setSameSite("Lax");
        cookie.setUseSecureCookie(app.usesHttps());
        return cookie;
    }

    /** Ignores cookies that cannot be a session ID, so invented bytes never reach the database. */
    private static class SessionIdCookie extends DefaultCookieSerializer {

        private static final Pattern UUID_FORMAT = Pattern.compile("[0-9a-f-]{36}");

        @Override
        public List<String> readCookieValues(HttpServletRequest request) {
            return super.readCookieValues(request).stream()
                    .filter(id -> UUID_FORMAT.matcher(id).matches())
                    .toList();
        }
    }

    /** Runs before the login is read from the session. */
    private static class OldSessionFilter extends OncePerRequestFilter {

        private final LoginSession login;

        OldSessionFilter(LoginSession login) {
            this.login = login;
        }

        @Override
        protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
                throws ServletException, IOException {
            HttpSession session = request.getSession(false);
            if (session != null && login.isTooOld(session)) {
                session.invalidate();
            }
            chain.doFilter(request, response);
        }
    }

    /** We only need to know who the user is, so Google's tokens are not kept anywhere. */
    private static class ForgetGoogleTokens implements OAuth2AuthorizedClientRepository {

        @Override
        public <T extends OAuth2AuthorizedClient> T loadAuthorizedClient(
                String registrationId, Authentication principal, HttpServletRequest request) {
            return null;
        }

        @Override
        public void saveAuthorizedClient(OAuth2AuthorizedClient client, Authentication principal,
                HttpServletRequest request, HttpServletResponse response) {
            // nothing to keep
        }

        @Override
        public void removeAuthorizedClient(String registrationId, Authentication principal,
                HttpServletRequest request, HttpServletResponse response) {
            // nothing was kept
        }
    }
}
