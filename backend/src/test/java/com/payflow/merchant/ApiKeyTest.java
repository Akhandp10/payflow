package com.payflow.merchant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.payflow.IntegrationTest;
import com.payflow.common.security.ApiKeyAuthenticator;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

class ApiKeyTest extends IntegrationTest {

    @Autowired
    ApiKeyAuthenticator authenticator;

    @Test
    void keyIsShownOnceAndStoredOnlyAsHash() throws Exception {
        TestMerchant m = newMerchant();

        String list = mvc.perform(get("/dashboard/api-keys").header("Authorization", m.bearer()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].prefix").value(m.apiKey().substring(0, 14)))
                .andReturn().getResponse().getContentAsString();
        assertThat(list).doesNotContain(m.apiKey());

        Map<String, Object> row = jdbc.queryForMap("select * from api_keys where merchant_id = ?", m.id());
        assertThat(row.values().toString()).doesNotContain(m.apiKey());
    }

    @Test
    void activeKeyIdentifiesItsMerchantAndRevokedKeyDoesNot() throws Exception {
        TestMerchant m = newMerchant();
        assertThat(authenticator.findMerchantId(m.apiKey())).contains(m.id());

        mvc.perform(delete("/dashboard/api-keys/" + m.apiKeyId()).header("Authorization", m.bearer()))
                .andExpect(status().isNoContent());

        assertThat(authenticator.findMerchantId(m.apiKey())).isEmpty();
        mvc.perform(get("/api/v1/orders").header("X-Api-Key", m.apiKey())).andExpect(status().isUnauthorized());
    }

    @Test
    void merchantCannotSeeOrRevokeAnotherMerchantsKey() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();

        mvc.perform(get("/dashboard/api-keys").header("Authorization", b.bearer()))
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].id").value(b.apiKeyId()));
        mvc.perform(delete("/dashboard/api-keys/" + a.apiKeyId()).header("Authorization", b.bearer()))
                .andExpect(status().isNotFound());

        assertThat(authenticator.findMerchantId(a.apiKey())).contains(a.id());
    }

    @Test
    void credentialsDoNotWorkOnTheOtherApi() throws Exception {
        TestMerchant m = newMerchant();
        mvc.perform(get("/dashboard/api-keys").header("X-Api-Key", m.apiKey()))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/orders").header("Authorization", m.bearer()))
                .andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/orders")).andExpect(status().isUnauthorized());
    }
}
