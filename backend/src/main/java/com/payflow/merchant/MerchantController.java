package com.payflow.merchant;

import com.payflow.common.security.MerchantId;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class MerchantController {

    private final MerchantService merchants;

    MerchantController(MerchantService merchants) {
        this.merchants = merchants;
    }

    @GetMapping("/dashboard/me")
    MerchantService.View me(@MerchantId UUID merchantId) {
        return merchants.get(merchantId);
    }
}
