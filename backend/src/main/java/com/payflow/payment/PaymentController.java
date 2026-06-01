package com.payflow.payment;

import com.payflow.common.security.MerchantId;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping({"/api/v1/payments", "/dashboard/payments"})
class PaymentController {

    private final PaymentService payments;

    PaymentController(PaymentService payments) {
        this.payments = payments;
    }

    @GetMapping("/{id}")
    PaymentView get(@MerchantId UUID merchantId, @PathVariable UUID id) {
        return payments.get(merchantId, id);
    }

    @GetMapping
    PaymentService.PaymentPage list(
            @MerchantId UUID merchantId,
            @RequestParam(defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return payments.list(merchantId, page, size);
    }
}
