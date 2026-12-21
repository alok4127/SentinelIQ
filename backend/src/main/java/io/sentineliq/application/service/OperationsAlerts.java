package io.sentineliq.application.service;

import java.util.*;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

@Profile("prod")
@Component
final class OperationsAlerts {
    private final SystemHealthService service;
    private final org.slf4j.Logger log = org.slf4j.LoggerFactory.getLogger(OperationsAlerts.class);
    private Set<String> active = Set.of();
    OperationsAlerts(SystemHealthService service) { this.service = service; }
    @Scheduled(initialDelay=30000, fixedDelay=30000)
    void check() {
        Set<String> issues = new TreeSet<>();
        try {
            var health = service.getHealth();
            var metrics = health.getMetrics();
            if (!Boolean.TRUE.equals(metrics.get("databaseWriteReady"))) issues.add("database_write");
            if (!"UP".equals(health.getRedis().getStatus())) issues.add("redis");
            if (Boolean.TRUE.equals(metrics.get("kafkaEnabled"))) {
                if (!"UP".equals(health.getKafka().getStatus())) issues.add("broker");
                if (!"UP".equals(health.getConsumers().getStatus())) issues.add("consumer_assignment");
            }
            if (!Boolean.TRUE.equals(metrics.get("outboxCountsAvailable"))) {
                issues.add("outbox_counts");
                active.stream().filter(k -> k.startsWith("outbox")).forEach(issues::add);
            } else {
                for (String key : List.of("outboxPendingRetried","outboxOverdue","outboxDeadLettersPending"))
                    if (metrics.get(key) instanceof Number n && n.longValue() > 0) issues.add(key);
            }
        } catch (RuntimeException unavailable) {
            issues.addAll(active);
            issues.add("monitor");
        }
        issues.stream().filter(k -> !active.contains(k)).forEach(k -> log.warn("ALERT component={} state=degraded", k));
        active.stream().filter(k -> !issues.contains(k)).forEach(k -> log.info("RECOVERY component={} state=restored", k));
        active = issues;
    }
}
