package com.payflow.common;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityRequirement;
import io.swagger.v3.oas.models.security.SecurityScheme;
import org.springdoc.core.customizers.OpenApiCustomizer;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

@Configuration
class OpenApiConfig {

    @Bean
    OpenAPI payflowApi() {
        return new OpenAPI()
                .info(new Info().title("PayFlow").version("v1")
                        .description("Simulated payment gateway. No real money. Amounts are in paise."))
                .components(new Components()
                        .addSecuritySchemes("apiKey", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.HEADER).name("X-Api-Key"))
                        .addSecuritySchemes("login", new SecurityScheme()
                                .type(SecurityScheme.Type.APIKEY).in(SecurityScheme.In.COOKIE).name("payflow_session")));
    }

    /** Shows the right credential for each path, matching the security chains. */
    @Bean
    OpenApiCustomizer credentialPerPath() {
        return api -> api.getPaths().forEach((path, item) -> {
            String scheme = path.startsWith("/api/v1/") ? "apiKey" : path.startsWith("/dashboard/") ? "login" : null;
            if (scheme != null) {
                item.readOperations().forEach(o -> o.addSecurityItem(new SecurityRequirement().addList(scheme)));
            }
        });
    }
}
