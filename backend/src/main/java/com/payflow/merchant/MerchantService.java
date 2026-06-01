package com.payflow.merchant;

import com.payflow.common.error.ApiException;
import com.payflow.ledger.LedgerService;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MerchantService {

    private static final int BCRYPT_MAX_BYTES = 72;

    public record View(UUID id, String businessName, String email) {
    }

    private final MerchantRepository merchants;
    private final PasswordEncoder passwords;
    private final LedgerService ledger;
    private final Clock clock;
    private final String dummyHash;

    MerchantService(MerchantRepository merchants, PasswordEncoder passwords, LedgerService ledger, Clock clock) {
        this.merchants = merchants;
        this.passwords = passwords;
        this.ledger = ledger;
        this.clock = clock;
        this.dummyHash = passwords.encode("no-such-merchant");
    }

    @Transactional
    public View register(String businessName, String email, String password) {
        return create(businessName, email, hash(password));
    }

    /** For merchants who log in another way, such as with Google. */
    @Transactional
    public View registerWithoutPassword(String businessName, String email) {
        return create(businessName, email, null);
    }

    private View create(String businessName, String email, String passwordHash) {
        Merchant merchant = new Merchant(businessName.strip(), normalize(email), passwordHash, clock.instant());
        try {
            merchants.saveAndFlush(merchant);
        } catch (DataIntegrityViolationException e) {
            // The unique constraint decides, so two simultaneous sign-ups cannot both succeed
            throw ApiException.conflict("Email is already registered");
        }
        ledger.openMerchantAccount(merchant.getId());
        return viewOf(merchant);
    }

    /** Takes a similar time for an unknown email and a wrong password, so neither can be told apart. */
    @Transactional(readOnly = true)
    public Optional<UUID> findByPassword(String email, String password) {
        Optional<Merchant> merchant = merchants.findByEmail(normalize(email));
        String expected = merchant.map(Merchant::getPasswordHash).orElse(dummyHash); // also if they have no password
        boolean matches = passwords.matches(password, expected);
        return merchant.filter(m -> matches && m.getPasswordHash() != null).map(Merchant::getId);
    }

    @Transactional(readOnly = true)
    public boolean emailIsTaken(String email) {
        return merchants.findByEmail(normalize(email)).isPresent();
    }

    @Transactional(readOnly = true)
    public boolean hasPassword(UUID merchantId) {
        return find(merchantId).getPasswordHash() != null;
    }

    /** Locks the merchant until the caller's transaction ends. */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean lockAndCheckPasswordExists(UUID merchantId) {
        return merchants.lockById(merchantId).orElseThrow().getPasswordHash() != null;
    }

    @Transactional
    public void setFirstPassword(UUID merchantId, String password) {
        Merchant merchant = merchants.lockById(merchantId).orElseThrow();
        if (merchant.getPasswordHash() != null) {
            throw ApiException.conflict("You already have a password");
        }
        merchant.setPasswordHash(hash(password));
    }

    @Transactional(readOnly = true)
    public View get(UUID merchantId) {
        return viewOf(find(merchantId));
    }

    @Transactional
    View rename(UUID merchantId, String businessName) {
        Merchant merchant = find(merchantId);
        merchant.setBusinessName(businessName.strip());
        return viewOf(merchant);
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

    private String hash(String password) {
        if (password.getBytes(StandardCharsets.UTF_8).length > BCRYPT_MAX_BYTES) {
            throw ApiException.badRequest("Password must be at most 72 bytes");
        }
        return passwords.encode(password);
    }

    public static String normalize(String email) {
        return email.strip().toLowerCase(Locale.ROOT);
    }
}
