package com.payflow.order;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties("payflow.order")
record OrderProperties(Duration expiresAfter) {
}
