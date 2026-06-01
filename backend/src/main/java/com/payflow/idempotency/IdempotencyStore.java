package com.payflow.idempotency;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class IdempotencyStore {

    /** The response is null while the work is unfinished. */
    record Row(String requestHash, UUID resourceId, SavedResponse savedResponse) {
    }

    private final JdbcClient jdbc;

    IdempotencyStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** Returns false if the key already exists. */
    boolean insertIfAbsent(UUID merchantId, String operation, String key, String requestHash) {
        return jdbc.sql("""
                INSERT INTO idempotency_keys (merchant_id, operation, idempotency_key, request_hash)
                VALUES (:merchantId, :operation, :key, :requestHash)
                ON CONFLICT DO NOTHING
                """)
                .param("merchantId", merchantId)
                .param("operation", operation)
                .param("key", key)
                .param("requestHash", requestHash)
                .update() == 1;
    }

    Row find(UUID merchantId, String operation, String key) {
        return jdbc.sql("""
                SELECT request_hash, resource_id, response_status, response_body
                FROM idempotency_keys
                WHERE merchant_id = :merchantId AND operation = :operation AND idempotency_key = :key
                """)
                .param("merchantId", merchantId)
                .param("operation", operation)
                .param("key", key)
                .query((rs, row) -> {
                    String body = rs.getString("response_body");
                    return new Row(
                            rs.getString("request_hash"),
                            rs.getObject("resource_id", UUID.class),
                            body == null ? null : new SavedResponse(rs.getInt("response_status"), body, true));
                })
                .single();
    }

    SavedResponse findResponse(UUID resourceId) {
        return jdbc.sql("SELECT response_status, response_body FROM idempotency_keys WHERE resource_id = :resourceId")
                .param("resourceId", resourceId)
                .query((rs, row) -> new SavedResponse(
                        rs.getInt("response_status"), rs.getString("response_body"), true))
                .single();
    }

    void saveResource(UUID merchantId, String operation, String key, UUID resourceId) {
        jdbc.sql("""
                UPDATE idempotency_keys SET resource_id = :resourceId
                WHERE merchant_id = :merchantId AND operation = :operation AND idempotency_key = :key
                """)
                .param("resourceId", resourceId)
                .param("merchantId", merchantId)
                .param("operation", operation)
                .param("key", key)
                .update();
    }

    void saveResponse(UUID resourceId, int status, String body) {
        int rows = jdbc.sql("""
                UPDATE idempotency_keys SET response_status = :status, response_body = :body
                WHERE resource_id = :resourceId
                """)
                .param("status", status)
                .param("body", body)
                .param("resourceId", resourceId)
                .update();
        if (rows != 1) {
            throw new IllegalStateException("No idempotency key belongs to " + resourceId);
        }
    }
}
