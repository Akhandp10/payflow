package com.payflow.payment;

import com.payflow.bank.Bank;
import com.payflow.order.CheckoutOrder;
import com.payflow.order.OrderService;
import com.payflow.order.OrderStatus;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.time.Instant;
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

    record CheckoutView(long amount, String currency, OrderStatus status, Instant expiresAt) {
    }

    private final OrderService orders;
    private final PaymentService payments;

    CheckoutController(OrderService orders, PaymentService payments) {
        this.orders = orders;
        this.payments = payments;
    }

    @GetMapping
    CheckoutView view(@PathVariable String token) {
        CheckoutOrder order = orders.getByToken(token);
        return new CheckoutView(order.amount(), order.currency(), order.status(), order.expiresAt());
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
