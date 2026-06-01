package com.payflow.auth;

import com.payflow.common.error.ApiException;
import com.payflow.merchant.MerchantService;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Which Google account belongs to which merchant. */
@Service
class GoogleAccounts {

    enum LinkResult {
        LINKED,
        USED_BY_ANOTHER_MERCHANT,
        MERCHANT_HAS_ANOTHER_GOOGLE_ACCOUNT
    }

    private final IdentityStore identities;
    private final MerchantService merchants;

    GoogleAccounts(IdentityStore identities, MerchantService merchants) {
        this.identities = identities;
        this.merchants = merchants;
    }

    @Transactional(readOnly = true)
    Optional<UUID> findMerchant(String googleSubject) {
        return identities.findMerchant(googleSubject);
    }

    @Transactional(readOnly = true)
    boolean isLinked(UUID merchantId) {
        return identities.hasGoogle(merchantId);
    }

    /** Creates the merchant and its Google login together, or neither. */
    @Transactional
    UUID signUp(PendingSignup google, String businessName) {
        UUID merchantId = merchants.registerWithoutPassword(businessName, google.email()).id();
        if (!identities.insertGoogle(merchantId, google.subject())) {
            throw ApiException.conflict("This Google account is already in use. Log in with it instead");
        }
        return merchantId;
    }

    @Transactional
    LinkResult link(UUID merchantId, String googleSubject) {
        if (identities.insertGoogle(merchantId, googleSubject)) {
            return LinkResult.LINKED;
        }
        Optional<UUID> owner = identities.findMerchant(googleSubject);
        if (owner.isEmpty()) {
            return LinkResult.MERCHANT_HAS_ANOTHER_GOOGLE_ACCOUNT;
        }
        return owner.get().equals(merchantId) ? LinkResult.LINKED : LinkResult.USED_BY_ANOTHER_MERCHANT;
    }

    /** The merchant row stays locked, so the password cannot change between the check and the delete. */
    @Transactional
    void unlink(UUID merchantId) {
        if (!merchants.lockAndCheckPasswordExists(merchantId)) {
            throw ApiException.conflict("Google is your only way to log in. Set a password first");
        }
        identities.deleteGoogle(merchantId);
    }
}
