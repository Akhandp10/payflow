package com.payflow.idempotency;

import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class IdempotencyStore {

    record Row(String requestHash, Integer responseStatus, String responseBody) {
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
                SELECT request_hash, response_status, response_body
                FROM idempotency_keys
                WHERE merchant_id = :merchantId AND operation = :operation AND idempotency_key = :key
                """)
                .param("merchantId", merchantId)
                .param("operation", operation)
                .param("key", key)
                .query((rs, row) -> new Row(
                        rs.getString("request_hash"),
                        rs.getObject("response_status", Integer.class),
                        rs.getString("response_body")))
                .single();
    }

    void saveResponse(UUID merchantId, String operation, String key, UUID resourceId, int status, String body) {
        jdbc.sql("""
                UPDATE idempotency_keys
                SET resource_id = :resourceId, response_status = :status, response_body = :body
                WHERE merchant_id = :merchantId AND operation = :operation AND idempotency_key = :key
                """)
                .param("resourceId", resourceId)
                .param("status", status)
                .param("body", body)
                .param("merchantId", merchantId)
                .param("operation", operation)
                .param("key", key)
                .update();
    }
}
