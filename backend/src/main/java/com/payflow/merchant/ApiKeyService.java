package com.payflow.merchant;

import com.payflow.common.Secrets;
import com.payflow.common.error.ApiException;
import com.payflow.common.security.ApiKeyAuthenticator;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
class ApiKeyService implements ApiKeyAuthenticator {

    private static final String KEY_START = "pf_test_";
    private static final int PREFIX_LENGTH = KEY_START.length() + 6;

    record View(UUID id, String name, String prefix, Instant createdAt, Instant revokedAt) {

        static View of(ApiKey key) {
            return new View(key.getId(), key.getName(), key.getPrefix(), key.getCreatedAt(), key.getRevokedAt());
        }
    }

    /** The only object that ever holds the full key. */
    record Created(UUID id, String name, String prefix, Instant createdAt, String key) {
    }

    private final ApiKeyRepository apiKeys;
    private final Clock clock;

    ApiKeyService(ApiKeyRepository apiKeys, Clock clock) {
        this.apiKeys = apiKeys;
        this.clock = clock;
    }

    @Transactional
    Created create(UUID merchantId, String name) {
        String key = KEY_START + Secrets.randomToken();
        ApiKey saved = apiKeys.save(new ApiKey(
                merchantId, name, key.substring(0, PREFIX_LENGTH), Secrets.sha256(key), clock.instant()));
        return new Created(saved.getId(), saved.getName(), saved.getPrefix(), saved.getCreatedAt(), key);
    }

    @Transactional(readOnly = true)
    List<View> list(UUID merchantId) {
        return apiKeys.findByMerchantIdOrderByCreatedAtDesc(merchantId).stream().map(View::of).toList();
    }

    @Transactional
    void revoke(UUID merchantId, UUID apiKeyId) {
        apiKeys.findByIdAndMerchantId(apiKeyId, merchantId)
                .orElseThrow(() -> ApiException.notFound("API key not found"))
                .revoke(clock.instant());
    }

    /**
     * A fast hash is enough because the key is 256 random bits, so guessing is hopeless.
     * Passwords are guessable, which is why they use the slow BCrypt instead.
     */
    @Override
    @Transactional(readOnly = true)
    public Optional<UUID> findMerchantId(String apiKey) {
        return apiKeys.findByKeyHashAndRevokedAtIsNull(Secrets.sha256(apiKey)).map(ApiKey::getMerchantId);
    }
}
