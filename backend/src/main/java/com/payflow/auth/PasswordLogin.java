package com.payflow.auth;

import com.payflow.common.error.ApiException;
import com.payflow.common.security.RateLimiter;
import com.payflow.merchant.MerchantService;
import java.time.Clock;
import java.util.UUID;
import org.springframework.stereotype.Service;

@Service
class PasswordLogin {

    private final MerchantService merchants;
    private final RateLimiter failedLogins;

    PasswordLogin(MerchantService merchants, AuthLimits limits, Clock clock) {
        this.merchants = merchants;
        this.failedLogins = new RateLimiter(limits.failedLogins(), limits.failedLoginsWindow(), clock);
    }

    /**
     * Every attempt is counted before the slow password check, so many guesses at once cannot
     * slip past the limit.
     */
    UUID check(String email, String password) {
        String address = MerchantService.normalize(email);
        failedLogins.attempt(address);
        UUID merchantId = merchants.findByPassword(address, password)
                .orElseThrow(() -> ApiException.unauthorized("Wrong email or password"));
        failedLogins.clear(address);
        return merchantId;
    }
}
