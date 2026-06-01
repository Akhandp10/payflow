package com.payflow.idempotency;

import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

public record SavedResponse(int status, String body, boolean replayed) {

    public ResponseEntity<String> toResponseEntity() {
        ResponseEntity.BodyBuilder response = ResponseEntity.status(status).contentType(MediaType.APPLICATION_JSON);
        if (replayed) {
            response.header("Idempotent-Replayed", "true");
        }
        return response.body(body);
    }
}
