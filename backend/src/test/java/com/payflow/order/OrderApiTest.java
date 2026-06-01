package com.payflow.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.payflow.IntegrationTest;
import com.payflow.idempotency.IdempotencyService;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletResponse;

class OrderApiTest extends IntegrationTest {

    private static final String BODY = "{\"amount\":10000,\"receipt\":\"R-1\"}";

    @Autowired
    OrderService orders;

    @Autowired
    IdempotencyService idempotency;

    private MockHttpServletResponse create(TestMerchant m, String key, String body) throws Exception {
        var request = post("/api/v1/orders").header("X-Api-Key", m.apiKey())
                .contentType(MediaType.APPLICATION_JSON).content(body);
        if (key != null) {
            request.header("Idempotency-Key", key);
        }
        return mvc.perform(request).andReturn().getResponse();
    }

    private long countOrders(TestMerchant m) {
        return jdbc.queryForObject("SELECT count(*) FROM orders WHERE merchant_id = ?", Long.class, m.id());
    }

    @Test
    void createdOrderCanBeReadBackUnchanged() throws Exception {
        TestMerchant m = newMerchant();
        MockHttpServletResponse created = create(m, "k1", BODY);
        assertThat(created.getStatus()).isEqualTo(201);

        String id = JsonPath.read(created.getContentAsString(), "$.id");
        String read = mvc.perform(get("/api/v1/orders/" + id).header("X-Api-Key", m.apiKey()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.amount").value(10_000))
                .andExpect(jsonPath("$.currency").value("INR"))
                .andExpect(jsonPath("$.status").value("CREATED"))
                .andReturn().getResponse().getContentAsString();
        assertThat(read).isEqualTo(created.getContentAsString());
    }

    @ParameterizedTest
    @ValueSource(strings = {"0", "-1", "100.5", "100.0", "\"100\"", "null", "100000001", "99999999999999999999"})
    void invalidAmountsAreRejected(String amount) throws Exception {
        TestMerchant m = newMerchant();
        assertThat(create(m, "k", "{\"amount\":" + amount + "}").getStatus()).isEqualTo(400);
        assertThat(countOrders(m)).isZero();
    }

    @Test
    void merchantCannotReadAnotherMerchantsOrders() throws Exception {
        TestMerchant a = newMerchant();
        TestMerchant b = newMerchant();
        String id = JsonPath.read(create(a, "k", BODY).getContentAsString(), "$.id");

        mvc.perform(get("/api/v1/orders/" + id).header("X-Api-Key", b.apiKey())).andExpect(status().isNotFound());
        mvc.perform(get("/api/v1/orders").header("X-Api-Key", b.apiKey()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(get("/dashboard/orders").header("Authorization", b.bearer()))
                .andExpect(status().isOk()).andExpect(jsonPath("$.items.length()").value(0));
        mvc.perform(get("/dashboard/orders").header("Authorization", a.bearer()))
                .andExpect(jsonPath("$.items[0].id").value(id));
    }

    @Test
    void listIsPagedNewestFirst() throws Exception {
        TestMerchant m = newMerchant();
        for (int i = 1; i <= 3; i++) {
            create(m, "k" + i, "{\"amount\":" + i + "}");
        }
        mvc.perform(get("/api/v1/orders?size=2").header("X-Api-Key", m.apiKey()))
                .andExpect(jsonPath("$.items[0].amount").value(3))
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.hasNext").value(true));
        mvc.perform(get("/api/v1/orders?size=2&page=1").header("X-Api-Key", m.apiKey()))
                .andExpect(jsonPath("$.items[0].amount").value(1))
                .andExpect(jsonPath("$.hasNext").value(false));
        mvc.perform(get("/api/v1/orders?size=1000").header("X-Api-Key", m.apiKey()))
                .andExpect(status().isBadRequest());
    }

    @Test
    void sameKeyAndBodyReturnsTheSavedResponse() throws Exception {
        TestMerchant m = newMerchant();
        MockHttpServletResponse first = create(m, "k", BODY);
        // Same content with different spacing and field order
        MockHttpServletResponse second = create(m, "k", "{ \"receipt\": \"R-1\", \"amount\": 10000 }");

        assertThat(second.getStatus()).isEqualTo(201);
        assertThat(second.getContentAsString()).isEqualTo(first.getContentAsString());
        assertThat(first.getHeader("Idempotent-Replayed")).isNull();
        assertThat(second.getHeader("Idempotent-Replayed")).isEqualTo("true");
        assertThat(countOrders(m)).isEqualTo(1);
    }

    @Test
    void sameKeyWithDifferentBodyIsAConflict() throws Exception {
        TestMerchant m = newMerchant();
        create(m, "k", BODY);
        assertThat(create(m, "k", "{\"amount\":20000,\"receipt\":\"R-1\"}").getStatus()).isEqualTo(409);
        assertThat(countOrders(m)).isEqualTo(1);
    }

    @Test
    void keyIsRequiredAndLimitedInLength() throws Exception {
        TestMerchant m = newMerchant();
        assertThat(create(m, null, BODY).getStatus()).isEqualTo(400);
        assertThat(create(m, " ", BODY).getStatus()).isEqualTo(400);
        assertThat(create(m, "x".repeat(256), BODY).getStatus()).isEqualTo(400);
        assertThat(countOrders(m)).isZero();
    }

    @Test
    void twoMerchantsCanUseTheSameKey() throws Exception {
        String idA = JsonPath.read(create(newMerchant(), "shared", BODY).getContentAsString(), "$.id");
        String idB = JsonPath.read(create(newMerchant(), "shared", BODY).getContentAsString(), "$.id");
        assertThat(idA).isNotEqualTo(idB);
    }

    @Test
    void hundredSimultaneousDuplicatesCreateOneOrder() throws Exception {
        TestMerchant m = newMerchant();
        List<MockHttpServletResponse> responses = runTogether(100, i -> () -> create(m, "same-key", BODY));

        List<String> bodies = new ArrayList<>();
        int originals = 0;
        for (MockHttpServletResponse response : responses) {
            assertThat(response.getStatus()).isEqualTo(201);
            bodies.add(response.getContentAsString());
            originals += response.getHeader("Idempotent-Replayed") == null ? 1 : 0;
        }
        assertThat(bodies).hasSize(100).containsOnly(bodies.getFirst());
        assertThat(originals).isEqualTo(1);
        assertThat(countOrders(m)).isEqualTo(1);
    }

    /** The exception stands in for a crash after the order was written but before commit. */
    @Test
    void failureMidwayLeavesNothingBehindAndTheKeyStillWorks() throws Exception {
        TestMerchant m = newMerchant();
        assertThatThrownBy(() -> idempotency.execute(m.id(), "orders.create", "k", "request", () -> {
            orders.create(m.id(), 10_000, null);
            throw new IllegalStateException("crash");
        })).hasMessage("crash");

        assertThat(countOrders(m)).isZero();
        assertThat(jdbc.queryForObject("SELECT count(*) FROM idempotency_keys WHERE merchant_id = ?",
                Long.class, m.id())).isZero();

        assertThat(create(m, "k", BODY).getStatus()).isEqualTo(201);
        assertThat(countOrders(m)).isEqualTo(1);
    }

    @Test
    void dashboardCreatesOrdersWithTheSameIdempotencyRules() throws Exception {
        TestMerchant m = newMerchant();
        var request = post("/dashboard/orders").header("Authorization", m.bearer())
                .contentType(MediaType.APPLICATION_JSON).content(BODY);
        mvc.perform(request).andExpect(status().isBadRequest());

        request.header("Idempotency-Key", "k");
        String first = mvc.perform(request).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        String repeat = mvc.perform(request).andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        assertThat(repeat).isEqualTo(first);
        assertThat(countOrders(m)).isEqualTo(1);
    }
}
