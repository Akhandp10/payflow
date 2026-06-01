package com.payflow.outbox;

import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Saves events in the same transaction as the change they describe. Sending them over HTTP right
 * away would not be safe: a crash in between would lose the event, or announce a change that was
 * rolled back.
 */
@Service
public class OutboxService {

    private final OutboxStore store;
    private final JsonMapper json;

    OutboxService(OutboxStore store, JsonMapper json) {
        this.store = store;
        this.json = json;
    }

    /** MANDATORY: fails unless the caller already has a transaction. */
    @Transactional(propagation = Propagation.MANDATORY)
    public void append(UUID merchantId, EventType type, Object payload) {
        store.insert(UUID.randomUUID(), merchantId, type.wireName(), json.writeValueAsString(payload));
    }
}
