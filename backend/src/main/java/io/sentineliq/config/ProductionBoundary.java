package io.sentineliq.config;

import java.util.Map;
import org.springframework.context.annotation.Profile;
import org.springframework.core.env.Environment;
import org.springframework.stereotype.Component;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.kafka.core.*;

@Component
@Profile("prod")
final class ProductionBoundary {
    ProductionBoundary(Environment env, ObjectProvider<KafkaAdmin> admin,
            ObjectProvider<ProducerFactory<?,?>> producers, ObjectProvider<ConsumerFactory<?,?>> consumers) {
        int management = env.getRequiredProperty("management.server.port", Integer.class);
        int port = env.getRequiredProperty("server.port", Integer.class);
        if (!env.getProperty("server.ssl.enabled", Boolean.class, false)
                || !"need".equalsIgnoreCase(env.getProperty("server.ssl.client-auth"))
                || !"none".equalsIgnoreCase(env.getProperty("server.forward-headers-strategy"))
                || !env.getRequiredProperty("server.ssl.enabled-protocols").matches("TLSv1\\.[23](,TLSv1\\.[23])*"))
            throw new IllegalStateException("Production requires direct mutual TLS 1.2 or 1.3");
        if (management != -1 && (management != 8081 || port == management ||
                !"127.0.0.1".equals(env.getProperty("management.server.address")) ||
                !"health".equals(env.getProperty("management.endpoints.web.exposure.include")) ||
                !"never".equals(env.getProperty("management.endpoint.health.show-details"))))
            throw new IllegalStateException("Management must be loopback health only or disabled");
        String url = env.getRequiredProperty("spring.datasource.url");
        boolean kafka = env.getProperty("sentineliq.kafka.enabled", Boolean.class, false);
        if ((url.startsWith("jdbc:h2:mem:") || url.startsWith("jdbc:h2:file:")) && !kafka &&
                management == -1 && port == 0 && "127.0.0.1".equals(env.getProperty("server.address"))) return;
        if (!url.startsWith("jdbc:postgresql://") || !kafka || !env.getProperty("sentineliq.redis.tls", Boolean.class,false)
                || env.getProperty("sentineliq.redis.ca-file","").isBlank()
                || env.getProperty("sentineliq.redis.user","").isBlank()
                || env.getProperty("sentineliq.redis.password-file","").isBlank())
            throw new IllegalStateException("Production requires PostgreSQL, Kafka and an authenticated TLS Redis probe");
        validate(admin.getObject().getConfigurationProperties());
        validate(producers.getObject().getConfigurationProperties());
        validate(consumers.getObject().getConfigurationProperties());
    }
    static void validate(Map<String,Object> properties) {
        if (!"SSL".equals(properties.get("security.protocol")) ||
                !"https".equalsIgnoreCase(String.valueOf(properties.getOrDefault("ssl.endpoint.identification.algorithm","https"))) ||
                java.util.stream.Stream.of("ssl.keystore.location","ssl.truststore.location")
                        .anyMatch(k -> properties.get(k) == null || properties.get(k).toString().isBlank()))
            throw new IllegalStateException("Kafka requires TLS client stores and hostname verification");
    }
}
