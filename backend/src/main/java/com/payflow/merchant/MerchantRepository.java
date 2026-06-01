package com.payflow.merchant;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

interface MerchantRepository extends Repository<Merchant, UUID> {

    Merchant saveAndFlush(Merchant merchant);

    Optional<Merchant> findById(UUID id);

    /** SELECT ... FOR UPDATE. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select m from Merchant m where m.id = :id")
    Optional<Merchant> lockById(UUID id);

    Optional<Merchant> findByEmail(String email);
}
