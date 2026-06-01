package com.payflow.merchant;

import com.payflow.common.error.ApiException;
import com.payflow.common.security.JwtService;
import com.payflow.common.security.RateLimiter;
import com.payflow.ledger.LedgerService;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MerchantService {

    private static final int BCRYPT_MAX_BYTES = 72;

    record View(UUID id, String businessName, String email) {
    }

    private final MerchantRepository merchants;
    private final PasswordEncoder passwords;
    private final JwtService jwt;
    private final LedgerService ledger;
    private final Clock clock;
    private final RateLimiter failedLogins;
    private final String dummyHash;

    MerchantService(MerchantRepository merchants, PasswordEncoder passwords, JwtService jwt,
            LedgerService ledger, AuthLimits limits, Clock clock) {
        this.merchants = merchants;
        this.passwords = passwords;
        this.jwt = jwt;
        this.ledger = ledger;
        this.clock = clock;
        this.failedLogins = new RateLimiter(limits.failedLogins(), limits.failedLoginsWindow(), clock);
        this.dummyHash = passwords.encode("no-such-merchant");
    }

    @Transactional
    View register(String businessName, String email, String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) {
            throw ApiException.badRequest("Password must be at most 72 bytes");
        }
        Merchant merchant =
                new Merchant(businessName.strip(), normalize(email), passwords.encode(password), clock.instant());
        try {
            merchants.saveAndFlush(merchant);
        } catch (DataIntegrityViolationException e) {
            // The unique constraint decides, so two simultaneous sign-ups cannot both succeed
            throw ApiException.conflict("Email is already registered");
        }
        ledger.openMerchantAccount(merchant.getId());
        return viewOf(merchant);
    }

    @Transactional(readOnly = true)
    View get(UUID merchantId) {
        return viewOf(find(merchantId));
    }

    /** The name customers see on the checkout page. */
    @Transactional(readOnly = true)
    public String businessName(UUID merchantId) {
        return find(merchantId).getBusinessName();
    }

    private Merchant find(UUID merchantId) {
        return merchants.findById(merchantId).orElseThrow(() -> ApiException.notFound("Merchant not found"));
    }

    private static View viewOf(Merchant merchant) {
        return new View(merchant.getId(), merchant.getBusinessName(), merchant.getEmail());
    }

    /**
     * Unknown email and wrong password give the same error and take similar time. Every attempt is
     * counted before the slow password check, so many guesses at once cannot slip past the limit.
     */
    JwtService.Token login(String email, String password) {
        String address = normalize(email);
        failedLogins.attempt(address);
        Optional<Merchant> merchant = merchants.findByEmail(address);
        boolean matches = passwords.matches(password, merchant.map(Merchant::getPasswordHash).orElse(dummyHash));
        if (merchant.isEmpty() || !matches) {
            throw ApiException.unauthorized("Wrong email or password");
        }
        failedLogins.clear(address);
        return jwt.issue(merchant.get().getId());
    }

    private static String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }
}
