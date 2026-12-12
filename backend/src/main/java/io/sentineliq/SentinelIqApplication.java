package io.sentineliq;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@SpringBootApplication
@EnableScheduling
public class SentinelIqApplication {

    public static void main(String[] args) {
        SpringApplication.run(SentinelIqApplication.class, args);
    }
}
