package com.payflow.ledger;

import com.payflow.common.security.MerchantId;
import java.util.UUID;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
class BalanceController {

    /** Paise. Can be negative, because the fee is not returned when a payment is refunded. */
    record BalanceResponse(long balance, String currency) {
    }

    private final LedgerService ledger;

    BalanceController(LedgerService ledger) {
        this.ledger = ledger;
    }

    @GetMapping("/dashboard/balance")
    BalanceResponse balance(@MerchantId UUID merchantId) {
        return new BalanceResponse(ledger.balance(Account.merchantPayable(merchantId)), "INR");
    }
}
