package com.payflow.outbox;

import java.util.UUID;

/**
 * An event that a worker has claimed.
 *
 * @param payload JSON text
 * @param attempt which try this is, starting at 1
 */
record OutboxEvent(UUID id, UUID merchantId, String type, String payload, int attempt) {
}
