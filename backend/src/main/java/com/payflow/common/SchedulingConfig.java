package com.payflow.common;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Starts the background jobs. Tests turn this off and call the jobs' methods directly. */
@Configuration
@EnableScheduling
@ConditionalOnProperty("payflow.jobs.enabled")
class SchedulingConfig {
}
