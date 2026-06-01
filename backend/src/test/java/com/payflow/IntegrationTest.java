package com.payflow;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Base for tests that need the whole app and a real PostgreSQL. All subclasses share one
 * container and one Spring context, so tests create their own merchants instead of
 * expecting an empty database.
 */
@SpringBootTest(properties = "payflow.jwt.secret=test-only-secret-that-is-long-enough-123")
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
}
