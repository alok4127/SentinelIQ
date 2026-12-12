package io.sentineliq.config;

import org.apache.kafka.clients.admin.Admin;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.core.KafkaAdmin;

@Configuration(proxyBeanMethods = false)
@ConditionalOnProperty(name = "sentineliq.kafka.enabled", havingValue = "true")
public class KafkaHealthConfig {
    @Bean(destroyMethod = "close")
    Admin healthBrokerAdmin(KafkaAdmin config) {
        return Admin.create(config.getConfigurationProperties());
    }
}
