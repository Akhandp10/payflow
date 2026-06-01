package com.payflow.merchant;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.repository.Repository;

/** Extends the bare Repository on purpose: there is no findById that ignores the merchant. */
interface ApiKeyRepository extends Repository<ApiKey, UUID> {

    ApiKey save(ApiKey apiKey);

    List<ApiKey> findByMerchantIdOrderByCreatedAtDesc(UUID merchantId);

    Optional<ApiKey> findByIdAndMerchantId(UUID id, UUID merchantId);

    Optional<ApiKey> findByKeyHashAndRevokedAtIsNull(String keyHash);
}
