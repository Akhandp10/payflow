package com.payflow.merchant;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.repository.Repository;

interface MerchantRepository extends Repository<Merchant, UUID> {

    Merchant saveAndFlush(Merchant merchant);

    Optional<Merchant> findById(UUID id);

    Optional<Merchant> findByEmail(String email);
}
