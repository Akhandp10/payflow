package com.payflow.refund;

import com.payflow.common.security.MerchantId;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class RefundController {

    /** Amount in paise. It may be less than the payment (partial refund). */
    record RefundRequest(@NotNull @Min(1) Long amount) {
    }

    private final RefundService refunds;

    RefundController(RefundService refunds) {
        this.refunds = refunds;
    }

    @PostMapping({"/api/v1/payments/{paymentId}/refunds", "/dashboard/payments/{paymentId}/refunds"})
    @ApiResponse(responseCode = "201", description = "The refund succeeded or failed",
            content = @Content(schema = @Schema(implementation = RefundView.class)))
    @ApiResponse(responseCode = "202", description = "The bank's answer is not known yet",
            content = @Content(schema = @Schema(implementation = RefundView.class)))
    ResponseEntity<String> create(
            @MerchantId UUID merchantId,
            @PathVariable UUID paymentId,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody RefundRequest request) {
        return refunds.refund(merchantId, paymentId, idempotencyKey, request.amount()).toResponseEntity();
    }

    @GetMapping({"/api/v1/payments/{paymentId}/refunds", "/dashboard/payments/{paymentId}/refunds"})
    List<RefundView> list(@MerchantId UUID merchantId, @PathVariable UUID paymentId) {
        return refunds.list(merchantId, paymentId);
    }

    @GetMapping("/dashboard/refunds")
    RefundService.RefundPage listAll(
            @MerchantId UUID merchantId,
            @RequestParam(defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return refunds.listAll(merchantId, page, size);
    }
}
