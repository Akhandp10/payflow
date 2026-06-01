package com.payflow.order;

import com.payflow.common.security.MerchantId;
import com.payflow.idempotency.IdempotencyService;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
class OrderController {

    /** Amount in paise, up to 10,00,000 rupees. */
    record CreateOrderRequest(
            @NotNull @Min(1) @Max(100_000_000) Long amount,
            @Size(max = 100) String receipt) {
    }

    private final OrderService orders;
    private final IdempotencyService idempotency;

    OrderController(OrderService orders, IdempotencyService idempotency) {
        this.orders = orders;
        this.idempotency = idempotency;
    }

    @PostMapping({"/api/v1/orders", "/dashboard/orders"})
    @ApiResponse(responseCode = "201", content = @Content(schema = @Schema(implementation = OrderView.class)))
    ResponseEntity<String> create(
            @MerchantId UUID merchantId,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody CreateOrderRequest request) {
        return idempotency.execute(merchantId, "orders.create", idempotencyKey, request, () -> {
            OrderView order = orders.create(merchantId, request.amount(), request.receipt());
            return new IdempotencyService.Result(order.id(), HttpStatus.CREATED.value(), order);
        }).toResponseEntity();
    }

    @GetMapping("/api/v1/orders/{id}")
    OrderView get(@MerchantId UUID merchantId, @PathVariable UUID id) {
        return orders.get(merchantId, id);
    }

    @GetMapping({"/api/v1/orders", "/dashboard/orders"})
    OrderService.OrderPage list(
            @MerchantId UUID merchantId,
            @RequestParam(defaultValue = "0") @Min(0) @Max(10_000) int page,
            @RequestParam(defaultValue = "20") @Min(1) @Max(100) int size) {
        return orders.list(merchantId, page, size);
    }
}
