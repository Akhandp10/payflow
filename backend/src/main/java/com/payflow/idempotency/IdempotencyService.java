package com.payflow.idempotency;

import com.payflow.common.Secrets;
import com.payflow.common.error.ApiException;
import java.util.UUID;
import java.util.function.Supplier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Makes a repeated request return the first response instead of doing the work again. */
@Service
public class IdempotencyService {

    private static final int MAX_KEY_LENGTH = 255;

    /** What the work produced: the new record's ID and the response to send and save. */
    public record Result(UUID resourceId, int status, Object body) {
    }

    /**
     * @param resourceId    the new record, or the one created by the first request
     * @param isNew         true only for the request that must do the work
     * @param savedResponse the final response, or null while the work is unfinished
     */
    public record Started(UUID resourceId, boolean isNew, SavedResponse savedResponse) {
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
        requireValid(key);
        String requestHash = hash(request);

        // If another transaction is using this key right now, the insert waits until it ends
        if (!store.insertIfAbsent(merchantId, operation, key, requestHash)) {
            return findExisting(merchantId, operation, key, requestHash).savedResponse();
        }

        Result result = work.get();
        String body = json.writeValueAsString(result.body());
        store.saveResource(merchantId, operation, key, result.resourceId());
        store.saveResponse(result.resourceId(), result.status(), body);
        return new SavedResponse(result.status(), body, false);
    }

    /**
     * First half of work that cannot fit in one transaction, because it calls the bank in between.
     * The key and the new record are committed together before that call, so a repeat finds the
     * record even if the server crashed.
     *
     * @param create inserts the record and returns its ID
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public Started begin(UUID merchantId, String operation, String key, Object request, Supplier<UUID> create) {
        requireValid(key);
        String requestHash = hash(request);
        if (!store.insertIfAbsent(merchantId, operation, key, requestHash)) {
            IdempotencyStore.Row row = findExisting(merchantId, operation, key, requestHash);
            return new Started(row.resourceId(), false, row.savedResponse());
        }
        UUID resourceId = create.get();
        store.saveResource(merchantId, operation, key, resourceId);
        return new Started(resourceId, true, null);
    }

    /** Second half: saves the final response in the same transaction as the final result. */
    @Transactional(propagation = Propagation.MANDATORY)
    public SavedResponse complete(UUID resourceId, int status, Object body) {
        String text = json.writeValueAsString(body);
        store.saveResponse(resourceId, status, text);
        return new SavedResponse(status, text, false);
    }

    /** The final response saved for a record that is already complete. */
    @Transactional(readOnly = true)
    public SavedResponse savedResponse(UUID resourceId) {
        return store.findResponse(resourceId);
    }

    /** A response for work that is still unfinished. It is not saved, because it will change. */
    public SavedResponse unfinished(Object body) {
        return new SavedResponse(HttpStatus.ACCEPTED.value(), json.writeValueAsString(body), false);
    }

    private IdempotencyStore.Row findExisting(UUID merchantId, String operation, String key, String requestHash) {
        IdempotencyStore.Row row = store.find(merchantId, operation, key);
        if (!row.requestHash().equals(requestHash)) {
            throw ApiException.conflict("Idempotency-Key was already used with a different request");
        }
        return row;
    }

    private static void requireValid(String key) {
        if (key.isBlank() || key.length() > MAX_KEY_LENGTH) {
            throw ApiException.badRequest("Idempotency-Key must be 1-" + MAX_KEY_LENGTH + " characters");
        }
    }

    /** Hashes the parsed request, so spacing and field order in the JSON do not matter. */
    private String hash(Object request) {
        return Secrets.sha256(json.writeValueAsString(request));
    }
}
