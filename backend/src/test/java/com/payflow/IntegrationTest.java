package com.payflow;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.payflow.bank.Bank;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.IntFunction;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Base for tests that need the whole app and a real PostgreSQL. All subclasses share one
 * container and one Spring context, so tests create their own merchants instead of
 * expecting an empty database.
 */
@SpringBootTest(properties = {
        "payflow.jwt.secret=test-only-secret-that-is-long-enough-123",
        "payflow.auth.requests-per-address=1000000", // all tests come from one address
        "payflow.jobs.enabled=false"})
@AutoConfigureMockMvc
public abstract class IntegrationTest {

    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

    static {
        POSTGRES.start();
    }

    @Autowired
    protected MockMvc mvc;

    @Autowired
    protected JdbcTemplate jdbc;

    /** The real fake bank, but tests can count its calls or replace an answer. */
    @MockitoSpyBean
    protected Bank bank;

    protected record TestMerchant(UUID id, String email, String token, String apiKeyId, String apiKey) {

        public String bearer() {
            return "Bearer " + token;
        }
    }

    protected static final String PASSWORD = "correct-horse-battery";

    /** Registers a new merchant through the real API, logs in and creates an API key. */
    protected TestMerchant newMerchant() throws Exception {
        String email = UUID.randomUUID() + "@example.com";
        String merchant = postJson("/auth/register", null, """
                {"businessName":"Test Shop","email":"%s","password":"%s"}""".formatted(email, PASSWORD), 201);
        String login = postJson("/auth/login", null, """
                {"email":"%s","password":"%s"}""".formatted(email, PASSWORD), 200);
        String token = JsonPath.read(login, "$.accessToken");
        String key = postJson("/dashboard/api-keys", token, "{\"name\":\"server\"}", 201);
        return new TestMerchant(UUID.fromString(JsonPath.read(merchant, "$.id")), email, token,
                JsonPath.read(key, "$.id"), JsonPath.read(key, "$.key"));
    }

    protected String postJson(String path, String token, String body, int expectedStatus) throws Exception {
        var request = post(path).contentType(MediaType.APPLICATION_JSON).content(body);
        if (token != null) {
            request.header("Authorization", "Bearer " + token);
        }
        return mvc.perform(request).andExpect(status().is(expectedStatus))
                .andReturn().getResponse().getContentAsString();
    }

    protected record TestOrder(String id, String token) {
    }

    protected TestOrder newOrder(TestMerchant m, long amount) throws Exception {
        String body = mvc.perform(post("/api/v1/orders").header("X-Api-Key", m.apiKey())
                        .header("Idempotency-Key", UUID.randomUUID().toString())
                        .contentType(MediaType.APPLICATION_JSON).content("{\"amount\":" + amount + "}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return new TestOrder(JsonPath.read(body, "$.id"), JsonPath.read(body, "$.checkoutToken"));
    }

    protected MockHttpServletResponse pay(TestOrder order, String key, String outcome) throws Exception {
        return mvc.perform(post("/checkout/" + order.token() + "/payments").header("Idempotency-Key", key)
                        .contentType(MediaType.APPLICATION_JSON).content("{\"outcome\":\"" + outcome + "\"}"))
                .andReturn().getResponse();
    }

    /** Runs all tasks at the same moment, one thread each, and returns their results. */
    protected static <R> List<R> runTogether(int count, IntFunction<Callable<R>> task) throws Exception {
        CountDownLatch ready = new CountDownLatch(count);
        CountDownLatch go = new CountDownLatch(1);
        List<Future<R>> futures = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(count)) {
            for (int i = 0; i < count; i++) {
                Callable<R> work = task.apply(i);
                futures.add(pool.submit(() -> {
                    ready.countDown();
                    go.await();
                    return work.call();
                }));
            }
            ready.await();
            go.countDown();
        }
        List<R> results = new ArrayList<>();
        for (Future<R> future : futures) {
            results.add(future.get());
        }
        return results;
    }
}
