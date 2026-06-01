package com.payflow.outbox;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.web.client.ResourceAccessException;
import tools.jackson.databind.json.JsonMapper;

/** Talks to a small mock of Hookline over real HTTP. */
class HooklineClientTest {

    private record Received(String method, String path, String apiKey, String key, String contentType, String body) {
    }

    private final List<Received> received = new CopyOnWriteArrayList<>();
    private final JsonMapper json = new JsonMapper();
    private final OutboxEvent event = new OutboxEvent(UUID.randomUUID(), UUID.randomUUID(), "payment.succeeded",
            "{\"paymentId\":\"p1\",\"amount\":10000}", 1);

    private HttpServer server;
    private volatile int status = 202;
    private volatile long delayMillis = 0;

    @BeforeEach
    void startServer() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", exchange -> {
            var headers = exchange.getRequestHeaders();
            received.add(new Received(exchange.getRequestMethod(), exchange.getRequestURI().toString(),
                    headers.getFirst("X-Api-Key"), headers.getFirst("Idempotency-Key"),
                    headers.getFirst("Content-Type"),
                    new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8)));
            try {
                Thread.sleep(delayMillis);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            exchange.getResponseHeaders().add("Location", "/elsewhere"); // only matters for redirects
            exchange.sendResponseHeaders(status, -1);
            exchange.close();
        });
        server.start();
    }

    @AfterEach
    void stopServer() {
        server.stop(0);
    }

    private HooklineClient client() {
        String url = "http://localhost:" + server.getAddress().getPort() + "/api/v1";
        return new HooklineClient(new HooklineProperties(
                true, url, "hk_test", Duration.ofSeconds(1), Duration.ofMillis(300)), json);
    }

    @Test
    void sendsExactlyWhatHooklineExpects() {
        client().publish(event);

        assertThat(received).singleElement().satisfies(r -> {
            assertThat(r.method()).isEqualTo("POST");
            assertThat(r.path()).isEqualTo("/api/v1/events");
            assertThat(r.apiKey()).isEqualTo("hk_test");
            assertThat(r.key()).isEqualTo(event.id().toString());
            assertThat(r.contentType()).startsWith("application/json");
            assertThat(json.readTree(r.body())).isEqualTo(json.readTree("""
                    {"type":"payment.succeeded","tenantId":"%s","payload":{"paymentId":"p1","amount":10000}}
                    """.formatted(event.merchantId())));
        });
    }

    @ParameterizedTest
    @ValueSource(ints = {200, 202})
    void newAndRepeatedEventsAreBothSuccess(int accepted) {
        status = accepted;
        assertThatCode(() -> client().publish(event)).doesNotThrowAnyException();
    }

    @ParameterizedTest
    @ValueSource(ints = {201, 302, 307, 400, 401, 409, 429, 500, 503})
    void everyOtherAnswerIsAFailure(int rejected) {
        status = rejected;
        assertThatThrownBy(() -> client().publish(event)).hasMessage("Hookline answered " + rejected);
        assertThat(received).as("redirects are not followed").hasSize(1);
    }

    @Test
    void slowAnswerAndRefusedConnectionAreFailures() {
        delayMillis = 1_000;
        assertThatThrownBy(() -> client().publish(event)).isInstanceOf(ResourceAccessException.class);

        HooklineClient client = client();
        server.stop(0);
        assertThatThrownBy(() -> client.publish(event)).isInstanceOf(ResourceAccessException.class);
    }

    @Test
    void enablingNeedsUrlAndKeyAndTheKeyIsNeverPrinted() {
        Duration t = Duration.ofSeconds(1);
        assertThatThrownBy(() -> new HooklineProperties(true, "", "key", t, t)).hasMessageContaining("HOOKLINE_URL");
        assertThatThrownBy(() -> new HooklineProperties(true, "http://x", " ", t, t))
                .hasMessageContaining("HOOKLINE_API_KEY");
        assertThatCode(() -> new HooklineProperties(false, "", "", t, t)).doesNotThrowAnyException();
        assertThat(new HooklineProperties(true, "http://x", "hk_secret", t, t).toString()).doesNotContain("hk_secret");
    }
}
