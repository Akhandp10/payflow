package com.payflow.merchant;

import com.payflow.common.security.JwtService;
import com.payflow.common.security.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Clock;
import java.time.Duration;
import org.springframework.http.HttpStatus;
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

    record LoginResponse(String accessToken, String tokenType, long expiresInSeconds) {
    }

    private final MerchantService merchants;
    private final RateLimiter perAddress;

    AuthController(MerchantService merchants, AuthLimits limits, Clock clock) {
        this.merchants = merchants;
        this.perAddress = new RateLimiter(limits.requestsPerAddress(), Duration.ofMinutes(1), clock);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    MerchantService.View register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        perAddress.attempt(http.getRemoteAddr());
        return merchants.register(request.businessName(), request.email(), request.password());
    }

    @PostMapping("/login")
    LoginResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        perAddress.attempt(http.getRemoteAddr());
        JwtService.Token token = merchants.login(request.email(), request.password());
        return new LoginResponse(token.value(), "Bearer", token.expiresInSeconds());
    }
}
