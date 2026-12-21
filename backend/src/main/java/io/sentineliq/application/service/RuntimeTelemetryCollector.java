package io.sentineliq.application.service;

import io.sentineliq.api.dto.BatchIngestRequestDto;
import io.sentineliq.api.dto.EventEnvelopeDto;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.lang.management.ManagementFactory;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Component
@ConditionalOnProperty(name = "sentineliq.telemetry.enabled", matchIfMissing = true)
public class RuntimeTelemetryCollector {
    private final JdbcTemplate database;
    private final EventIngestionService ingestion;
    private final String environment;

    public RuntimeTelemetryCollector(JdbcTemplate database, EventIngestionService ingestion,
                                     @Value("${spring.profiles.active:local}") String environment) {
        this.database = database;
        this.ingestion = ingestion;
        this.environment = environment;
    }

    @Scheduled(initialDelay = 1000, fixedDelay = 5000)
    public void collect() {
        long start = System.nanoTime();
        try {
            database.queryForObject("SELECT 1", Integer.class);
        } catch (org.springframework.dao.DataAccessException unavailable) {
            return; // Never turn a failed probe into a latency reading.
        }
        double latencyMs = (System.nanoTime() - start) / 1_000_000.0;
        long heapMiB = ManagementFactory.getMemoryMXBean().getHeapMemoryUsage().getUsed() / (1024 * 1024);

        EventEnvelopeDto sample = new EventEnvelopeDto();
        sample.setEventId(UUID.randomUUID().toString());
        sample.setOccurredAt(Instant.now());
        sample.setSource("runtime-probe");
        sample.setService("sentineliq-backend");
        sample.setEnvironment(environment);
        sample.setEventType("runtime_sample");
        sample.setMessage(String.format(Locale.ROOT, "Database %.2f ms · JVM heap %d MiB", latencyMs, heapMiB));
        sample.setAttributes(Map.of("latencyMs", latencyMs, "heapUsedMiB", heapMiB));
        try {
            ingestion.ingestBatch(new BatchIngestRequestDto(List.of(sample)));
        } catch (org.springframework.dao.DataAccessException unavailable) {
            // The scheduled write-readiness check tracks outages independently.
        }
    }
}
