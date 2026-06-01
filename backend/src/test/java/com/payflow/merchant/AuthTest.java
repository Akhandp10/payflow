package com.payflow.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.payflow.IntegrationTest;
import org.junit.jupiter.api.Test;

class AuthTest extends IntegrationTest {

    private static final String REGISTER = """
            {"businessName":"Shop","email":"%s","password":"%s"}""";

    @Test
    void passwordIsStoredOnlyAsBcryptHash() throws Exception {
        TestMerchant m = newMerchant();
        String hash = jdbc.queryForObject("select password_hash from merchants where id = ?", String.class, m.id());
        assertThat(hash).startsWith("$2").doesNotContain(PASSWORD);
    }

    @Test
    void sameEmailCannotRegisterTwiceEvenWithDifferentCase() throws Exception {
        TestMerchant m = newMerchant();
        postJson("/auth/register", null, REGISTER.formatted(m.email().toUpperCase(), PASSWORD), 409);
    }

    @Test
    void wrongPasswordAndUnknownEmailLookTheSame() throws Exception {
        TestMerchant m = newMerchant();
        String login = "{\"email\":\"%s\",\"password\":\"wrong-password\"}";
        String wrongPassword = postJson("/auth/login", null, login.formatted(m.email()), 401);
        String unknownEmail = postJson("/auth/login", null, login.formatted("nobody@example.com"), 401);
        assertThat(wrongPassword).isEqualTo(unknownEmail);
    }

    @Test
    void invalidSignUpsAreRejected() throws Exception {
        postJson("/auth/register", null, REGISTER.formatted("not-an-email", PASSWORD), 400);
        postJson("/auth/register", null, REGISTER.formatted("a@example.com", "short"), 400);
        // 40 characters, but 120 bytes: BCrypt accepts only 72 bytes
        postJson("/auth/register", null, REGISTER.formatted("a@example.com", "₹".repeat(40)), 400);
    }

    @Test
    void dashboardRejectsMissingAndTamperedTokens() throws Exception {
        TestMerchant m = newMerchant();
        mvc.perform(get("/dashboard/api-keys")).andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.detail").value("Missing or invalid credentials"));

        String[] parts = m.token().split("\\.");
        char first = parts[2].charAt(0);
        String badSignature = (first == 'A' ? 'B' : 'A') + parts[2].substring(1);
        mvc.perform(get("/dashboard/api-keys")
                        .header("Authorization", "Bearer " + parts[0] + "." + parts[1] + "." + badSignature))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void meReturnsTheLoggedInMerchantWithoutThePasswordHash() throws Exception {
        TestMerchant m = newMerchant();
        mvc.perform(get("/dashboard/me").header("Authorization", m.bearer())).andExpect(status().isOk())
                .andExpect(jsonPath("$.email").value(m.email()))
                .andExpect(jsonPath("$.businessName").value("Test Shop"))
                .andExpect(jsonPath("$.passwordHash").doesNotExist());
        mvc.perform(get("/dashboard/me")).andExpect(status().isUnauthorized());
    }
}
