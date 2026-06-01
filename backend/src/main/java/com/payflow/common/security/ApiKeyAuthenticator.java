package com.payflow.common.security;

import java.util.Optional;
import java.util.UUID;

/** Implemented by the merchant module, so this package does not depend on it. */
public interface ApiKeyAuthenticator {

    /** Returns the owner of an active key, or empty if the key is unknown or revoked. */
    Optional<UUID> findMerchantId(String apiKey);
}
