package com.payflow.auth;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.nimbusds.jwt.JWTClaimsSet;
import com.payflow.IntegrationTest;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import java.util.function.Consumer;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.util.UriComponentsBuilder;
import org.springframework.web.util.UriUtils;

/** Runs the complete login against the fake Google, including its signed tokens. */
class GoogleLoginTest extends IntegrationTest {

    /** A Google account. The subject identifies it; the email is only information. */
    private record GoogleUser(String subject, String email, boolean verified) {

        static GoogleUser random() {
            return new GoogleUser(UUID.randomUUID().toString(), UUID.randomUUID() + "@gmail.com", true);
        }

        Consumer<JWTClaimsSet.Builder> claims() {
            return c -> c.subject(subject).claim("email", email).claim("email_verified", verified);
        }
    }

    /** The visitor is on Google's page now. */
    private record AtGoogle(String session, MultiValueMap<String, String> request) {

        /** Encoded, ready for an address. */
        String state() {
            return UriUtils.encode(request.getFirst("state"), StandardCharsets.UTF_8);
        }
    }

    private static MultiValueMap<String, String> decodedQuery(String url) {
        MultiValueMap<String, String> decoded = new LinkedMultiValueMap<>();
        UriComponentsBuilder.fromUriString(url).build(true).getQueryParams().forEach((name, values) ->
                values.forEach(v -> decoded.add(name, UriUtils.decode(v, StandardCharsets.UTF_8))));
        return decoded;
    }

    /** Back at PayFlow: which page, and the login cookie. */
    private record Returned(String page, String session) {
    }

    private AtGoogle start(String session, String query) throws Exception {
        MockHttpServletResponse response = mvc.perform(get(URI.create("/auth/start/google" + query)).with(browser(session)))
                .andExpect(status().isFound()).andReturn().getResponse();
        assertThat(response.getRedirectedUrl()).startsWith(GOOGLE.url() + "/authorize?");
        var cookie = response.getCookie(SESSION_COOKIE);
        return new AtGoogle(cookie == null ? session : cookie.getValue(),
                decodedQuery(response.getRedirectedUrl()));
    }

    private Returned comeBack(String session, String query) throws Exception {
        MockHttpServletResponse response = mvc.perform(get(URI.create("/auth/callback/google?" + query)).with(browser(session)))
                .andExpect(status().isFound()).andReturn().getResponse();
        String url = response.getRedirectedUrl();
        assertThat(url).startsWith(APP_URL + "/");
        assertThat(url).as("no tokens or IDs in addresses").doesNotContain("code=", "token", "merchant");
        var cookie = response.getCookie(SESSION_COOKIE);
        return new Returned(url.substring(APP_URL.length()),
                cookie == null || cookie.getValue().isEmpty() ? session : cookie.getValue());
    }

    private Returned finish(AtGoogle google, String code) throws Exception {
        return comeBack(google.session(), "code=" + code + "&state=" + google.state());
    }

    private Returned logIn(GoogleUser user) throws Exception {
        AtGoogle google = start(null, "");
        return finish(google, GOOGLE.agree(google.request(), user.claims()));
    }

    private MockHttpServletResponse chooseName(String session, String name) throws Exception {
        return mvc.perform(post("/auth/onboarding").with(browser(session)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"businessName\":\"" + name + "\"}")).andReturn().getResponse();
    }

    /** Signs up with Google and returns the login cookie. */
    private String newGoogleMerchant(GoogleUser user) throws Exception {
        MockHttpServletResponse response = chooseName(logIn(user).session(), "Google Shop");
        assertThat(response.getStatus()).isEqualTo(201);
        return response.getCookie(SESSION_COOKIE).getValue();
    }

    private String merchantId(String session) throws Exception {
        return JsonPath.read(mvc.perform(get("/dashboard/me").with(browser(session))).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsString(), "$.id");
    }

    private int dashboardStatus(String session) throws Exception {
        return mvc.perform(get("/dashboard/me").with(browser(session))).andReturn().getResponse().getStatus();
    }

    private void requestLink(String session) throws Exception {
        mvc.perform(post("/dashboard/login-methods/google").with(browser(session))).andExpect(status().isNoContent());
    }

    private Returned link(String session, GoogleUser user) throws Exception {
        requestLink(session);
        AtGoogle google = start(session, "");
        return finish(google, GOOGLE.agree(google.request(), user.claims()));
    }

    private int unlink(String session) throws Exception {
        return mvc.perform(delete("/dashboard/login-methods/google").with(browser(session)))
                .andReturn().getResponse().getStatus();
    }

    private long merchantsWithEmail(String email) {
        return jdbc.queryForObject("SELECT count(*) FROM merchants WHERE email = ?", Long.class, email);
    }

    // ---- going to Google ----

    @Test
    void asksOnlyForTheNeededScopesAndUsesStateNonceAndPkce() throws Exception {
        var request = start(null, "").request();
        assertThat(request.getFirst("scope").split(" ")).containsExactlyInAnyOrder("openid", "email", "profile");
        assertThat(request.getFirst("response_type")).isEqualTo("code");
        assertThat(request.getFirst("client_id")).isEqualTo(FakeGoogle.CLIENT_ID);
        assertThat(request.getFirst("code_challenge_method")).isEqualTo("S256");
        assertThat(request.getFirst("redirect_uri")).isEqualTo(APP_URL + "/auth/callback/google");
        assertThat(request).containsKeys("state", "nonce", "code_challenge");
        assertThat(start(null, "").request().getFirst("state")).isNotEqualTo(request.getFirst("state"));
    }

    @Test
    void forgedHostHeadersDoNotChangeTheReturnAddress() throws Exception {
        String toGoogle = mvc.perform(get("/auth/start/google").header("Host", "evil.example")
                .header("X-Forwarded-Host", "evil.example")).andReturn().getResponse().getRedirectedUrl();
        assertThat(toGoogle).doesNotContain("evil.example");
    }

    // ---- new and returning users ----

    @Test
    void newUserChoosesABusinessNameAndIsLoggedIn() throws Exception {
        GoogleUser user = GoogleUser.random();
        Returned returned = logIn(user);
        assertThat(returned.page()).isEqualTo("/welcome");
        mvc.perform(get("/auth/session").with(browser(returned.session())))
                .andExpect(jsonPath("$.status").value("ONBOARDING"))
                .andExpect(jsonPath("$.googleEmail").value(user.email()));
        assertThat(merchantsWithEmail(user.email())).as("nothing is created yet").isZero();

        assertThat(chooseName(returned.session(), " ").getStatus()).isEqualTo(400);
        MockHttpServletResponse created = chooseName(returned.session(), "Chai Shop");
        assertThat(created.getStatus()).isEqualTo(201);
        String session = created.getCookie(SESSION_COOKIE).getValue();
        assertThat(session).isNotEqualTo(returned.session());
        mvc.perform(get("/dashboard/me").with(browser(session)))
                .andExpect(jsonPath("$.businessName").value("Chai Shop"))
                .andExpect(jsonPath("$.email").value(user.email()));
        mvc.perform(get("/dashboard/balance").with(browser(session))).andExpect(jsonPath("$.balance").value(0));
    }

    @Test
    void unfinishedSignupIsNotALogin() throws Exception {
        String session = logIn(GoogleUser.random()).session();
        assertThat(dashboardStatus(session)).isEqualTo(401);
        mvc.perform(post("/dashboard/api-keys").with(browser(session)).contentType(MediaType.APPLICATION_JSON)
                .content("{\"name\":\"x\"}")).andExpect(status().isUnauthorized());

        mvc.perform(delete("/auth/onboarding").with(browser(session))).andExpect(status().isNoContent());
        assertThat(chooseName(session, "Too late").getStatus()).isEqualTo(401);
        assertThat(chooseName(null, "Nobody").getStatus()).isEqualTo(401);
    }

    @Test
    void returningUserIsFoundBySubjectEvenAfterTheirEmailChanged() throws Exception {
        GoogleUser user = GoogleUser.random();
        String id = merchantId(newGoogleMerchant(user));

        assertThat(logIn(user).page()).isEqualTo("/overview");
        GoogleUser renamed = new GoogleUser(user.subject(), "new-address@gmail.com", true);
        assertThat(merchantId(logIn(renamed).session())).isEqualTo(id);

        // Someone else who now has the old address is a different person
        GoogleUser stranger = new GoogleUser("another-subject-" + UUID.randomUUID(), user.email(), true);
        assertThat(logIn(stranger).page()).isEqualTo("/login?error=google_email_exists");
    }

    @Test
    void finishingTheSameSignupTwiceCreatesOneMerchant() throws Exception {
        GoogleUser user = GoogleUser.random();
        List<String> tabs = List.of(logIn(user).session(), logIn(user).session());
        List<Integer> answers = runTogether(2, i -> () -> chooseName(tabs.get(i), "Shop " + i).getStatus());
        assertThat(answers).containsExactlyInAnyOrder(201, 409);
        assertThat(merchantsWithEmail(user.email())).isEqualTo(1);
    }

    // ---- existing password account ----

    @Test
    void emailOfAPasswordAccountIsNeverLinkedSilently() throws Exception {
        TestMerchant m = newMerchant();
        GoogleUser sameEmail = new GoogleUser(UUID.randomUUID().toString(), m.email().toUpperCase(), true);

        Returned returned = logIn(sameEmail);
        assertThat(returned.page()).isEqualTo("/login?error=google_email_exists");
        assertThat(dashboardStatus(returned.session())).isEqualTo(401);
        assertThat(jdbc.queryForObject("SELECT count(*) FROM auth_identities WHERE merchant_id = ?",
                Long.class, m.id())).isZero();

        // The allowed way: log in with the password, then link
        assertThat(link(m.session(), sameEmail).page()).isEqualTo("/settings?done=google_linked");
        assertThat(merchantId(logIn(sameEmail).session())).isEqualTo(m.id().toString());
        assertThat(logIn(m.email())).as("the password still works").isNotEmpty();
    }

    // ---- problems ----

    @Test
    void cancelledAndUnverifiedLoginsGetTheirOwnMessages() throws Exception {
        AtGoogle google = start(null, "");
        assertThat(comeBack(google.session(), "error=access_denied&state=" + google.state()).page())
                .isEqualTo("/login?error=google_cancelled");

        GoogleUser unverified = new GoogleUser(UUID.randomUUID().toString(), "unverified@gmail.com", false);
        assertThat(logIn(unverified).page()).isEqualTo("/login?error=google_unverified");
        assertThat(logIn(new GoogleUser(UUID.randomUUID().toString(), null, true)).page())
                .isEqualTo("/login?error=google_unverified");
    }

    @Test
    void callbackMustBelongToALoginThisBrowserStarted() throws Exception {
        AtGoogle attacker = start(null, "");
        String code = GOOGLE.agree(attacker.request(), GoogleUser.random().claims());
        String query = "code=" + code + "&state=" + attacker.state();

        // The victim opens the attacker's return address
        assertThat(comeBack(null, query).page()).isEqualTo("/login?error=google_expired");
        AtGoogle victim = start(null, "");
        assertThat(comeBack(victim.session(), query).page()).isEqualTo("/login?error=google_expired");
        assertThat(comeBack(victim.session(), "code=" + code + "&state=invented").page())
                .isEqualTo("/login?error=google_expired");
    }

    @Test
    void returnAddressWorksOnlyOnce() throws Exception {
        AtGoogle google = start(null, "");
        String code = GOOGLE.agree(google.request(), GoogleUser.random().claims());
        Returned first = finish(google, code);
        assertThat(first.page()).isEqualTo("/welcome");
        assertThat(comeBack(first.session(), "code=" + code + "&state=" + google.state()).page())
                .isEqualTo("/login?error=google_expired");
        assertThat(comeBack(google.session(), "code=" + code + "&state=" + google.state()).page())
                .as("the session from before is gone").isEqualTo("/login?error=google_expired");
    }

    @Test
    void googleLoginEndsTheSessionThatWasThereBefore() throws Exception {
        GoogleUser user = GoogleUser.random();
        newGoogleMerchant(user);
        TestMerchant before = newMerchant();

        AtGoogle google = start(before.session(), "");
        Returned returned = finish(google, GOOGLE.agree(google.request(), user.claims()));

        assertThat(returned.session()).isNotEqualTo(before.session());
        assertThat(dashboardStatus(before.session())).isEqualTo(401);
        assertThat(dashboardStatus(returned.session())).isEqualTo(200);
    }

    @Test
    void googleTokensAreNotStored() throws Exception {
        logIn(GoogleUser.random());
        newGoogleMerchant(GoogleUser.random());
        assertThat(jdbc.queryForObject("SELECT count(*) FROM spring_session_attributes "
                + "WHERE position('google-access-token'::bytea IN attribute_bytes) > 0", Long.class)).isZero();
    }

    @Test
    void forgedTokensAreRejected() throws Exception {
        GoogleUser user = GoogleUser.random();
        newGoogleMerchant(user);
        Date past = Date.from(Instant.now().minusSeconds(7200));
        List<Consumer<JWTClaimsSet.Builder>> forgeries = List.of(
                c -> c.issuer("https://evil.example"),
                c -> c.audience("another-app"),
                c -> c.claim("nonce", "wrong"),
                c -> c.claim("nonce", null),
                c -> c.expirationTime(Date.from(Instant.now().minusSeconds(3600))).issueTime(past),
                c -> c.subject(null));
        for (int i = 0; i < forgeries.size(); i++) {
            AtGoogle google = start(null, "");
            String code = GOOGLE.agree(google.request(), user.claims().andThen(forgeries.get(i)));
            Returned returned = finish(google, code);
            assertThat(returned.page()).as("forgery %s", i).isEqualTo("/login?error=google_failed");
            assertThat(dashboardStatus(returned.session())).isEqualTo(401);
        }
        AtGoogle google = start(null, "");
        String wrongKey = GOOGLE.agree(google.request(), user.claims(), FakeGoogle.newKey());
        assertThat(finish(google, wrongKey).page()).isEqualTo("/login?error=google_failed");
    }

    @ParameterizedTest
    @CsvSource(nullValues = "none", value = {
            "none, /overview", "/payments, /payments", "/settings, /settings",
            "https://evil.example, /overview", "//evil.example, /overview", "/\\evil.example, /overview",
            "/orders/../auth/logout, /overview", "javascript:alert(1), /overview", "/unknown, /overview"})
    void leadsOnlyToKnownPages(String next, String page) throws Exception {
        GoogleUser user = GoogleUser.random();
        newGoogleMerchant(user);
        String query = next == null ? "" : UriComponentsBuilder.newInstance().queryParam("next", "{next}")
                .encode().buildAndExpand(next).toUriString();
        AtGoogle google = start(null, query);
        assertThat(finish(google, GOOGLE.agree(google.request(), user.claims())).page()).isEqualTo(page);
    }

    // ---- linking and unlinking ----

    @Test
    void googleAccountBelongsToOneMerchantOnly() throws Exception {
        GoogleUser user = GoogleUser.random();
        newGoogleMerchant(user);
        TestMerchant m = newMerchant();

        assertThat(link(m.session(), user).page()).isEqualTo("/settings?error=google_in_use");
        assertThat(merchantId(m.session())).as("still logged in as themselves").isEqualTo(m.id().toString());

        assertThat(link(m.session(), GoogleUser.random()).page()).isEqualTo("/settings?done=google_linked");
        assertThat(link(m.session(), GoogleUser.random()).page()).isEqualTo("/settings?error=google_already_linked");
    }

    @Test
    void linkingNeedsTheRequestFromSettingsEveryTime() throws Exception {
        TestMerchant m = newMerchant();
        GoogleUser user = GoogleUser.random();

        // Another website sends the logged-in merchant to the start address: this is a login, not a link
        AtGoogle google = start(m.session(), "");
        assertThat(finish(google, GOOGLE.agree(google.request(), user.claims())).page()).isEqualTo("/welcome");

        // The permission is used up by the next visit, even if that visit is cancelled
        String session = logIn(m.email());
        requestLink(session);
        AtGoogle cancelled = start(session, "");
        assertThat(comeBack(cancelled.session(), "error=access_denied&state="
                + cancelled.state()).page()).isEqualTo("/settings?error=google_cancelled");
        AtGoogle again = start(session, "");
        finish(again, GOOGLE.agree(again.request(), user.claims()));
        assertThat(jdbc.queryForObject("SELECT count(*) FROM auth_identities WHERE merchant_id = ?",
                Long.class, m.id())).isZero();
    }

    @Test
    void theOnlyLoginMethodCannotBeRemoved() throws Exception {
        GoogleUser user = GoogleUser.random();
        String session = newGoogleMerchant(user);
        mvc.perform(get("/dashboard/login-methods").with(browser(session)))
                .andExpect(jsonPath("$.password").value(false)).andExpect(jsonPath("$.google").value(true));

        assertThat(runTogether(10, i -> () -> unlink(session))).containsOnly(409);
        assertThat(logIn(user).page()).isEqualTo("/overview");

        // With a password there is another way in, so Google can go
        postJson("/dashboard/login-methods/password", session, "{\"password\":\"short\"}", 400);
        postJson("/dashboard/login-methods/password", session, "{\"password\":\"" + PASSWORD + "\"}", 204);
        postJson("/dashboard/login-methods/password", session, "{\"password\":\"another-password\"}", 409);
        assertThat(unlink(session)).isEqualTo(204);
        assertThat(logIn(user.email())).isNotEmpty();
        assertThat(logIn(user).page()).isEqualTo("/login?error=google_email_exists");
    }

    @Test
    void googleMerchantWithoutAPasswordCannotLogInWithOne() throws Exception {
        GoogleUser user = GoogleUser.random();
        newGoogleMerchant(user);
        for (String guess : List.of("", "null", "no-such-merchant")) {
            postJson("/auth/login", null,
                    "{\"email\":\"" + user.email() + "\",\"password\":\"" + guess + "\"}", 401);
        }
    }

    @Test
    void merchantsSeeOnlyTheirOwnLoginMethods() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        link(a.session(), GoogleUser.random());
        assertThat(unlink(b.session())).isEqualTo(204);
        mvc.perform(get("/dashboard/login-methods").with(b.login())).andExpect(jsonPath("$.google").value(false));
        String fresh = logIn(a.email());
        mvc.perform(get("/dashboard/login-methods").with(browser(fresh))).andExpect(jsonPath("$.google").value(true));
    }
}
