package com.payflow.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.payflow.IntegrationTest;
import com.payflow.common.AppProperties;
import jakarta.servlet.http.Cookie;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.session.web.http.CookieSerializer.CookieValue;

/** The login cookie and CSRF protection. */
class SessionTest extends IntegrationTest {

    private int dashboardStatus(String session) throws Exception {
        return mvc.perform(get("/dashboard/me").with(browser(session))).andReturn().getResponse().getStatus();
    }

    private MockHttpServletResponse login(TestMerchant m, String oldSession) throws Exception {
        return mvc.perform(post("/auth/login").with(browser(oldSession)).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"%s\",\"password\":\"%s\"}".formatted(m.email(), PASSWORD)))
                .andExpect(status().isOk()).andReturn().getResponse();
    }

    @Test
    void loginCookieCannotBeReadByScriptsAndTheBodyHasNoToken() throws Exception {
        MockHttpServletResponse response = login(newMerchant(), null);
        String cookie = response.getHeaders(HttpHeaders.SET_COOKIE).stream()
                .filter(c -> c.startsWith(SESSION_COOKIE + "=")).findFirst().orElseThrow();
        assertThat(cookie).contains("HttpOnly", "SameSite=Lax", "Path=/").doesNotContain("Secure", "Domain");
        assertThat(response.getContentAsString()).doesNotContain(response.getCookie(SESSION_COOKIE).getValue());
    }

    @Test
    void cookiesAreSecureWhenTheAppUsesHttps() {
        DashboardSecurity security = new DashboardSecurity();
        MockHttpServletResponse response = new MockHttpServletResponse();
        MockHttpServletRequest request = new MockHttpServletRequest();
        AppProperties https = new AppProperties("https://payflow.example");
        security.sessionCookie(https).writeCookieValue(new CookieValue(request, response, "id"));
        var csrf = security.csrfTokenRepository(https);
        csrf.saveToken(csrf.generateToken(request), request, response);

        for (String name : List.of(SESSION_COOKIE, "XSRF-TOKEN")) {
            assertThat(response.getCookie(name).getSecure()).isTrue();
            assertThat(response.getCookie(name).getAttribute("SameSite")).isEqualTo("Lax");
        }
    }

    @Test
    void everyLoginGetsANewSessionAndEndsTheOldOne() throws Exception {
        TestMerchant m = newMerchant();
        String second = login(m, m.session()).getCookie(SESSION_COOKIE).getValue();
        assertThat(second).isNotEqualTo(m.session());
        assertThat(dashboardStatus(m.session())).isEqualTo(401);
        assertThat(dashboardStatus(second)).isEqualTo(200);
    }

    @Test
    void logoutEndsTheSessionOnTheServer() throws Exception {
        TestMerchant m = newMerchant();
        String otherBrowser = logIn(m.email());
        assertThat(dashboardStatus(m.session())).isEqualTo(200);

        mvc.perform(post("/auth/logout").with(m.login())).andExpect(status().isNoContent());

        assertThat(dashboardStatus(m.session())).as("a copied cookie no longer works").isEqualTo(401);
        assertThat(dashboardStatus(otherBrowser)).isEqualTo(200);
    }

    @Test
    void idleSessionsEnd() throws Exception {
        TestMerchant m = newMerchant();
        jdbc.update("UPDATE spring_session SET last_access_time = last_access_time - 7201000, "
                + "expiry_time = expiry_time - 7201000 WHERE principal_name = ?", m.id().toString());
        assertThat(dashboardStatus(m.session())).as("2 hours without activity").isEqualTo(401);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "x", "%00", "AA==", "bm90LWEtdXVpZA==", "../../etc/passwd", "ZQBlAGUA"})
    void strangeCookieValuesAreJustLoggedOut(String value) throws Exception {
        assertThat(dashboardStatus(value)).isEqualTo(401);
        mvc.perform(get("/auth/session").with(browser(value))).andExpect(status().isOk());
    }

    @Test
    void sessionStatusTellsThePageWhatToShow() throws Exception {
        TestMerchant m = newMerchant();
        mvc.perform(get("/auth/session")).andExpect(jsonPath("$.status").value("LOGGED_OUT"))
                .andExpect(jsonPath("$.googleEnabled").value(true))
                .andExpect(r -> assertThat(r.getResponse().getCookie("XSRF-TOKEN")).isNotNull());
        mvc.perform(get("/auth/session").with(m.login())).andExpect(jsonPath("$.status").value("LOGGED_IN"));
    }

    // ---- CSRF ----

    /** Another website can make the browser send cookies, but cannot add the header. */
    @Test
    void changesNeedTheCsrfHeader() throws Exception {
        TestMerchant m = newMerchant();
        Cookie session = new Cookie(SESSION_COOKIE, m.session());
        Cookie csrf = new Cookie("XSRF-TOKEN", "csrf-value");
        String body = "{\"name\":\"stolen\"}";

        mvc.perform(post("/dashboard/api-keys").cookie(session, csrf)
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.detail").value("This page is out of date. Reload it and try again"));
        mvc.perform(post("/dashboard/api-keys").cookie(session, csrf).header("X-XSRF-TOKEN", "wrong")
                        .contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isForbidden());
        for (String path : List.of("/auth/login", "/auth/register", "/auth/logout", "/auth/onboarding",
                "/dashboard/login-methods/google")) {
            mvc.perform(post(path).cookie(session).contentType(MediaType.APPLICATION_JSON).content("{}"))
                    .andExpect(status().isForbidden());
        }
        assertThat(dashboardStatus(m.session())).as("still logged in").isEqualTo(200);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM api_keys WHERE merchant_id = ?", Long.class, m.id()))
                .isEqualTo(1);
    }

    /** What the real page does: take the token from the cookie the server sent. */
    @Test
    void theTokenFromTheServersOwnCookieIsAccepted() throws Exception {
        TestMerchant m = newMerchant();
        Cookie csrf = mvc.perform(get("/auth/session")).andReturn().getResponse().getCookie("XSRF-TOKEN");
        assertThat(csrf.isHttpOnly()).isFalse();
        mvc.perform(post("/dashboard/api-keys").cookie(csrf, new Cookie(SESSION_COOKIE, m.session()))
                        .header("X-XSRF-TOKEN", csrf.getValue())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"ok\"}"))
                .andExpect(status().isCreated());
    }

    @Test
    void serverApiAndCheckoutNeedNoCsrfTokenAndIgnoreTheLoginCookie() throws Exception {
        TestMerchant m = newMerchant();
        TestOrder order = newOrder(m, 100); // sent without any CSRF token
        assertThat(pay(order, "k", "SUCCESS").getStatus()).isEqualTo(201);
        mvc.perform(get("/api/v1/orders").with(m.login())).andExpect(status().isUnauthorized());
    }
}
