package com.payflow.auth;

import com.payflow.common.error.ApiException;
import com.payflow.common.security.RateLimiter;
import com.payflow.merchant.MerchantService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.servlet.http.HttpSession;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/auth")
class AuthController {

    record RegisterRequest(
            @NotBlank @Size(max = 200) String businessName,
            @NotBlank @Email @Size(max = 254) String email,
            @NotNull @Size(min = 10, max = 72) String password) {
    }

    record LoginRequest(@NotBlank String email, @NotNull @Size(max = 72) String password) {
    }

    record OnboardingRequest(@NotBlank @Size(max = 200) String businessName) {
    }

    enum SessionStatus {
        LOGGED_OUT,
        /** Came from Google and still has to choose a business name. */
        ONBOARDING,
        LOGGED_IN
    }

    /** @param googleEmail only during onboarding */
    record SessionView(SessionStatus status, boolean googleEnabled, String googleEmail) {
    }

    private final MerchantService merchants;
    private final PasswordLogin passwordLogin;
    private final GoogleAccounts googleAccounts;
    private final GoogleProperties google;
    private final LoginSession login;
    private final RateLimiter perAddress;

    AuthController(MerchantService merchants, PasswordLogin passwordLogin, GoogleAccounts googleAccounts,
            GoogleProperties google, LoginSession login, AuthLimits limits, Clock clock) {
        this.merchants = merchants;
        this.passwordLogin = passwordLogin;
        this.googleAccounts = googleAccounts;
        this.google = google;
        this.login = login;
        this.perAddress = new RateLimiter(limits.requestsPerAddress(), Duration.ofMinutes(1), clock);
    }

    /** The page asks this first. The answer also brings the CSRF cookie that later requests need. */
    @GetMapping("/session")
    SessionView session(HttpServletRequest http) {
        Optional<PendingSignup> signup = pendingSignup(http);
        SessionStatus status = login.merchantId(http).isPresent() ? SessionStatus.LOGGED_IN
                : signup.isPresent() ? SessionStatus.ONBOARDING : SessionStatus.LOGGED_OUT;
        return new SessionView(status, google.enabled(), signup.map(PendingSignup::email).orElse(null));
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    MerchantService.View register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        perAddress.attempt(http.getRemoteAddr());
        return merchants.register(request.businessName(), request.email(), request.password());
    }

    @PostMapping("/login")
    MerchantService.View login(
            @Valid @RequestBody LoginRequest request, HttpServletRequest http, HttpServletResponse response) {
        perAddress.attempt(http.getRemoteAddr());
        UUID merchantId = passwordLogin.check(request.email(), request.password());
        login.start(merchantId, http, response);
        return merchants.get(merchantId);
    }

    @PostMapping("/logout")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest http) {
        login.end(http);
    }

    /** The last step for a new Google user. The email comes from the session, never from the request. */
    @PostMapping("/onboarding")
    @ResponseStatus(HttpStatus.CREATED)
    MerchantService.View finishOnboarding(
            @Valid @RequestBody OnboardingRequest request, HttpServletRequest http, HttpServletResponse response) {
        PendingSignup signup = pendingSignup(http)
                .orElseThrow(() -> ApiException.unauthorized("Your sign-up has expired. Continue with Google again"));
        UUID merchantId = googleAccounts.signUp(signup, request.businessName());
        login.start(merchantId, http, response);
        return merchants.get(merchantId);
    }

    @DeleteMapping("/onboarding")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void cancelOnboarding(HttpServletRequest http) {
        if (pendingSignup(http).isPresent()) {
            login.end(http);
        }
    }

    private static Optional<PendingSignup> pendingSignup(HttpServletRequest http) {
        HttpSession session = http.getSession(false);
        return Optional.ofNullable(session)
                .map(s -> (PendingSignup) s.getAttribute(PendingSignup.IN_SESSION));
    }
}
