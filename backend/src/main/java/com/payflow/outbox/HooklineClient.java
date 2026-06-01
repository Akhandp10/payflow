package com.payflow.outbox;

import java.net.http.HttpClient;
import java.util.UUID;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** Publishes events to Hookline, which delivers them to the merchant's webhook endpoints. */
@Component
@ConditionalOnProperty("payflow.hookline.enabled")
class HooklineClient implements EventPublisher {

    /** The tenant is the merchant, so Hookline can never deliver an event to another merchant. */
    private record Request(String type, UUID tenantId, JsonNode payload) {
    }

    private final RestClient http;
    private final JsonMapper json;

    HooklineClient(HooklineProperties properties, JsonMapper json) {
        this.json = json;
        HttpClient client = HttpClient.newBuilder()
                .version(HttpClient.Version.HTTP_1_1)
                .followRedirects(HttpClient.Redirect.NEVER) // never carry the API key to another address
                .connectTimeout(properties.connectTimeout())
                .build();
        JdkClientHttpRequestFactory requests = new JdkClientHttpRequestFactory(client);
        requests.setReadTimeout(properties.readTimeout());
        this.http = RestClient.builder()
                .requestFactory(requests)
                .baseUrl(properties.url())
                .defaultHeader("X-Api-Key", properties.apiKey())
                .build();
    }

    @Override
    public void publish(OutboxEvent event) {
        Request body = new Request(event.type(), event.merchantId(), json.readTree(event.payload()));
        int status = http.post()
                .uri("/events")
                .header("Idempotency-Key", event.id().toString())
                .contentType(MediaType.APPLICATION_JSON)
                .body(json.writeValueAsBytes(body))
                .exchange((request, response) -> response.getStatusCode().value());
        // 202: accepted now. 200: Hookline already had it from an earlier attempt.
        if (status != 202 && status != 200) {
            throw new IllegalStateException("Hookline answered " + status);
        }
    }
}
