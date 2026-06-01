package com.payflow.merchant;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param requestsPerAddress   sign-ups and logins from one network address per minute
 * @param failedLogins         wrong passwords for one email before it has to wait
 * @param failedLoginsWindow   how long that wait is
 */
@ConfigurationProperties("payflow.auth")
record AuthLimits(int requestsPerAddress, int failedLogins, Duration failedLoginsWindow) {
}
