package com.payflow.auth;

import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
class IdentityStore {

    private final JdbcClient jdbc;

    IdentityStore(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    Optional<UUID> findMerchant(String googleSubject) {
        return jdbc.sql("""
                SELECT merchant_id FROM auth_identities
                WHERE provider = 'GOOGLE' AND provider_subject = :subject
                """)
                .param("subject", googleSubject)
                .query(UUID.class)
                .optional();
    }

    boolean hasGoogle(UUID merchantId) {
        return jdbc.sql("SELECT count(*) FROM auth_identities WHERE provider = 'GOOGLE' AND merchant_id = :merchantId")
                .param("merchantId", merchantId)
                .query(Integer.class)
                .single() > 0;
    }

    /** Returns false if the Google account or the merchant is already linked. */
    boolean insertGoogle(UUID merchantId, String googleSubject) {
        return jdbc.sql("""
                INSERT INTO auth_identities (merchant_id, provider, provider_subject)
                VALUES (:merchantId, 'GOOGLE', :subject)
                ON CONFLICT DO NOTHING
                """)
                .param("merchantId", merchantId)
                .param("subject", googleSubject)
                .update() == 1;
    }

    void deleteGoogle(UUID merchantId) {
        jdbc.sql("DELETE FROM auth_identities WHERE provider = 'GOOGLE' AND merchant_id = :merchantId")
                .param("merchantId", merchantId)
                .update();
    }
}
