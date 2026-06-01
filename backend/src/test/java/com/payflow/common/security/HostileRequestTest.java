package com.payflow.common.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.payflow.IntegrationTest;
import java.util.List;
import java.util.Set;
import java.util.TreeSet;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.RequestMethod;
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping;

class HostileRequestTest extends IntegrationTest {

    private static final String LOGIN = "{\"email\":\"%s\",\"password\":\"%s\"}";

    @Autowired
    RequestMappingHandlerMapping requestMappingHandlerMapping;

    /** Reads the list of endpoints from Spring, so a new one cannot be left open by accident. */
    @Test
    void everyEndpointNeedsALoginUnlessItIsListedHere() throws Exception {
        Set<String> open = new TreeSet<>();
        for (var mapping : requestMappingHandlerMapping.getHandlerMethods().entrySet()) {
            if (!mapping.getValue().getBeanType().getPackageName().startsWith("com.payflow")) {
                continue;
            }
            for (String path : mapping.getKey().getPatternValues()) {
                for (RequestMethod method : mapping.getKey().getMethodsCondition().getMethods()) {
                    String url = path.replaceAll("\\{[^}]+}", "00000000-0000-0000-0000-000000000000");
                    int answer = mvc.perform(request(HttpMethod.valueOf(method.name()), url).with(browser(null))
                                    .contentType(MediaType.APPLICATION_JSON).content("{}"))
                            .andReturn().getResponse().getStatus();
                    if (answer != 401) {
                        open.add(method + " " + path);
                    }
                }
            }
        }
        assertThat(open).containsExactlyInAnyOrder(
                "GET /auth/session", "POST /auth/register", "POST /auth/login", "POST /auth/logout",
                "POST /auth/onboarding", "DELETE /auth/onboarding", "GET /checkout/{token}", "POST /checkout/{token}/payments");
    }

    @ParameterizedTest
    @ValueSource(strings = {"\\u0000", "a\\u0000b", "\\ud800", "\\udc00x"})
    void textThatCannotBeStoredIsRejected(String text) throws Exception {
        TestMerchant m = newMerchant();
        postJson("/auth/register", null,
                "{\"businessName\":\"" + text + "\",\"email\":\"a@example.com\",\"password\":\"a-long-password\"}", 400);
        postJson("/auth/login", null, LOGIN.formatted(text, "x"), 400);
        postJson("/dashboard/api-keys", m.session(), "{\"name\":\"" + text + "\"}", 400);
        mvc.perform(post("/api/v1/orders").header("X-Api-Key", m.apiKey()).header("Idempotency-Key", "k")
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":1,\"receipt\":\"" + text + "\"}"))
                .andExpect(status().isBadRequest());
    }

    @Test
    void ordinaryUnicodeIsKept() throws Exception {
        TestMerchant m = newMerchant();
        assertThat(postJson("/dashboard/api-keys", m.session(), "{\"name\":\"चाय ☕ \\ud83d\\ude00\"}", 201))
                .isNotEmpty();
        assertThat(jdbc.queryForList("SELECT name FROM api_keys WHERE merchant_id = ?", String.class, m.id()))
                .contains("चाय ☕ 😀");
    }

    @Test
    void largeAndUnannouncedBodiesAreTurnedAway() throws Exception {
        String large = LOGIN.formatted("a".repeat(RequestSizeFilter.MAX_BYTES), "x");
        postJson("/auth/login", null, large, 413);
        mvc.perform(post("/auth/login").with(browser(null)).header("Transfer-Encoding", "chunked")
                        .contentType(MediaType.APPLICATION_JSON).content(LOGIN.formatted("a@example.com", "x")))
                .andExpect(status().isLengthRequired());
    }

    @Test
    void passwordGuessingIsSlowedDownPerEmail() throws Exception {
        TestMerchant m = newMerchant();
        TestMerchant other = newMerchant();
        String wrong = LOGIN.formatted(m.email(), "wrong-password");

        List<Integer> answers = runTogether(40, i -> () -> mvc.perform(
                post("/auth/login").with(browser(null)).contentType(MediaType.APPLICATION_JSON).content(wrong))
                .andReturn().getResponse().getStatus());

        assertThat(answers.stream().filter(s -> s == 401)).hasSize(10);
        assertThat(answers.stream().filter(s -> s == 429)).hasSize(30);
        mvc.perform(post("/auth/login").with(browser(null)).contentType(MediaType.APPLICATION_JSON)
                        .content(LOGIN.formatted(m.email().toUpperCase(), PASSWORD)))
                .andExpect(status().isTooManyRequests()).andExpect(header().exists("Retry-After"));
        postJson("/auth/login", null, LOGIN.formatted(other.email(), PASSWORD), 200);
    }

    @Test
    void successfulLoginsAreNotLimited() throws Exception {
        TestMerchant m = newMerchant();
        for (int i = 0; i < 12; i++) {
            postJson("/auth/login", null, LOGIN.formatted(m.email(), PASSWORD), 200);
        }
    }
}
