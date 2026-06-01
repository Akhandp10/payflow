package com.payflow.merchant;

import com.payflow.common.security.MerchantId;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MerchantController {

    record UpdateRequest(@NotBlank @Size(max = 200) String businessName) {
    }

    private final MerchantService merchants;

    MerchantController(MerchantService merchants) {
        this.merchants = merchants;
    }

    @GetMapping("/dashboard/me")
    MerchantService.View me(@MerchantId UUID merchantId) {
        return merchants.get(merchantId);
    }

    @PatchMapping("/dashboard/me")
    MerchantService.View update(@MerchantId UUID merchantId, @Valid @RequestBody UpdateRequest request) {
        return merchants.rename(merchantId, request.businessName());
    }
}
