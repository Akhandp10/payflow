package com.payflow.auth;

import com.payflow.common.error.ApiException;
import com.payflow.common.security.MerchantId;
import com.payflow.merchant.MerchantService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** How a merchant can log in. There is always at least one way left. */
@RestController
@RequestMapping("/dashboard/login-methods")
class LoginMethodsController {

    record View(boolean password, boolean google, boolean googleAvailable) {
    }

    record PasswordRequest(@NotNull @Size(min = 10, max = 72) String password) {
    }

    private final GoogleAccounts googleAccounts;
    private final GoogleProperties google;
    private final MerchantService merchants;

    LoginMethodsController(GoogleAccounts googleAccounts, GoogleProperties google, MerchantService merchants) {
        this.googleAccounts = googleAccounts;
        this.google = google;
        this.merchants = merchants;
    }

    @GetMapping
    View view(@MerchantId UUID merchantId) {
        return new View(merchants.hasPassword(merchantId), googleAccounts.isLinked(merchantId), google.enabled());
    }

    /**
     * Allows the next visit to Google to add it to this merchant. A plain link could not do this
     * safely: another website could open it for a logged-in merchant.
     */
    @PostMapping("/google")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void requestGoogleLink(@MerchantId UUID merchantId, HttpServletRequest http) {
        if (!google.enabled()) {
            throw ApiException.conflict("Google login is not set up");
        }
        GoogleLoginStart.requestLink(http.getSession(), merchantId);
    }

    @DeleteMapping("/google")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void unlinkGoogle(@MerchantId UUID merchantId) {
        googleAccounts.unlink(merchantId);
    }

    /** Only for merchants who signed up with Google and have no password yet. */
    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void setPassword(@MerchantId UUID merchantId, @Valid @RequestBody PasswordRequest request) {
        merchants.setFirstPassword(merchantId, request.password());
    }
}
