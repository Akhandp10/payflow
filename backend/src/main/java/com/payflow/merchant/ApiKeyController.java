package com.payflow.merchant;

import com.payflow.common.security.MerchantId;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/dashboard/api-keys")
class ApiKeyController {

    record CreateRequest(@NotBlank @Size(max = 100) String name) {
    }

    private final ApiKeyService apiKeys;

    ApiKeyController(ApiKeyService apiKeys) {
        this.apiKeys = apiKeys;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    ApiKeyService.Created create(@MerchantId UUID merchantId, @Valid @RequestBody CreateRequest request) {
        return apiKeys.create(merchantId, request.name());
    }

    @GetMapping
    List<ApiKeyService.View> list(@MerchantId UUID merchantId) {
        return apiKeys.list(merchantId);
    }

    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void revoke(@MerchantId UUID merchantId, @PathVariable UUID id) {
        apiKeys.revoke(merchantId, id);
    }
}
