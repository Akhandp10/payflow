package com.payflow;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.ConfigurableApplicationContext;

@SpringBootApplication
@ConfigurationPropertiesScan
public class PayflowApplication {
    public static void main(String[] args) {
        ConfigurableApplicationContext app = SpringApplication.run(PayflowApplication.class, args);
        // For commands such as scripts/demo-data.sh, which do their work while starting
        if (app.getEnvironment().getProperty("payflow.exit-after-start", Boolean.class, false)) {
            System.exit(SpringApplication.exit(app));
        }
    }
}
