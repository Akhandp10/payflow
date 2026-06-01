package com.payflow.idempotency;

import com.payflow.common.Secrets;
import com.payflow.common.error.ApiException;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Makes a repeated request return the first response instead of doing the work again. */
@Service
public class IdempotencyService {

    private static final int MAX_KEY_LENGTH = 255;

    /** What the work produced: the new record's ID and the response to send and save. */
    public record Result(UUID resourceId, int status, Object body) {
    }

    private final IdempotencyStore store;
    private final JsonMapper json;

    IdempotencyService(IdempotencyStore store, JsonMapper json) {
        this.store = store;
        this.json = json;
    }

    /**
     * Runs the work at most once per merchant, operation and key.
     *
     * <p>The key, the work and the saved response share one transaction. If the work fails or
     * the server crashes, all of it rolls back and the same key can be used again. So the work
     * must only touch the database: it must not call the bank or any other service.
     */
    @Transactional
    public SavedResponse execute(
            UUID merchantId, String operation, String key, Object request, Supplier<Result> work) {
        if (key.isBlank() || key.length() > MAX_KEY_LENGTH) {
            throw ApiException.badRequest("Idempotency-Key must be 1-" + MAX_KEY_LENGTH + " characters");
        }
        // Hash the parsed request, so spacing and field order in the JSON do not matter
        String requestHash = Secrets.sha256(json.writeValueAsString(request));

        // If another transaction is using this key right now, the insert waits until it ends
        if (!store.insertIfAbsent(merchantId, operation, key, requestHash)) {
            return replay(store.find(merchantId, operation, key), requestHash);
        }

        Result result = work.get();
        String body = json.writeValueAsString(result.body());
        store.saveResponse(merchantId, operation, key, result.resourceId(), result.status(), body);
        return new SavedResponse(result.status(), body, false);
    }

    private static SavedResponse replay(IdempotencyStore.Row row, String requestHash) {
        if (!row.requestHash().equals(requestHash)) {
            throw ApiException.conflict("Idempotency-Key was already used with a different request");
        }
        return new SavedResponse(row.responseStatus(), row.responseBody(), true);
    }
}
