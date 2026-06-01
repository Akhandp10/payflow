package com.payflow.payment;

import com.payflow.bank.Bank;
import com.payflow.merchant.MerchantService;
import com.payflow.order.CheckoutOrder;
import com.payflow.order.OrderService;
import com.payflow.order.OrderStatus;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Used by customers. There is no login: the unguessable order token is the permission. */
@RestController
@RequestMapping("/checkout/{token}")
class CheckoutController {

    /** Only a test outcome. PayFlow never asks for real payment details. */
    record PayRequest(@NotNull Bank.TestOutcome outcome) {
    }

    /** @param payment the latest attempt, or null if nobody has tried to pay yet */
    record CheckoutView(UUID orderId, String receipt, String businessName, long amount, String currency,
            OrderStatus status, Instant expiresAt, CheckoutPayment payment) {
    }

    private final OrderService orders;
    private final PaymentService payments;
    private final MerchantService merchants;

    CheckoutController(OrderService orders, PaymentService payments, MerchantService merchants) {
        this.orders = orders;
        this.payments = payments;
        this.merchants = merchants;
    }

    @GetMapping
    CheckoutView view(@PathVariable String token) {
        CheckoutOrder order = orders.getByToken(token);
        return new CheckoutView(order.id(), order.receipt(), merchants.businessName(order.merchantId()),
                order.amount(), order.currency(),
                order.status(), order.expiresAt(), payments.latestFor(order.id()).orElse(null));
    }

    @PostMapping("/payments")
    @ApiResponse(responseCode = "201", description = "The payment succeeded or failed",
            content = @Content(schema = @Schema(implementation = CheckoutPayment.class)))
    @ApiResponse(responseCode = "202", description = "The bank's answer is not known yet",
            content = @Content(schema = @Schema(implementation = CheckoutPayment.class)))
    ResponseEntity<String> pay(
            @PathVariable String token,
            @RequestHeader("Idempotency-Key") String idempotencyKey,
            @Valid @RequestBody PayRequest request) {
        return payments.pay(token, idempotencyKey, request.outcome()).toResponseEntity();
    }
}
