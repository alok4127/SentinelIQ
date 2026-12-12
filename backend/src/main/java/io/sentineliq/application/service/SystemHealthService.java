package io.sentineliq.application.service;

import io.sentineliq.api.dto.SystemHealthDto;
import io.sentineliq.application.pipeline.EventPipelineDispatcher;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.DescribeClusterOptions;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.SpringBootVersion;
import org.springframework.boot.actuate.health.Status;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.lang.management.ManagementFactory;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

@Service
public class SystemHealthService {

    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    private final IngestionWriteHealthIndicator database;
    private final ObjectProvider<Admin> brokerAdmin;
    private final ObjectProvider<KafkaListenerEndpointRegistry> listeners;
    private final EventPipelineDispatcher pipelineDispatcher;
    private final SseBroadcasterService sseBroadcasterService;

    @Value("${spring.profiles.active:local}")
    private String activeProfile;

    @Value("${sentineliq.detector.version:v1.2.0-statistical}")
    private String detectorVersion;

    @Value("${sentineliq.detector.z-score-threshold:3.0}")
    private double zScoreThreshold;

    @Value("${sentineliq.detector.ewma-alpha:0.2}")
    private double ewmaAlpha;

    @Value("${sentineliq.detector.min-samples:10}")
    private int minSamples;

    @Value("${REDIS_HOST:localhost}")
    private String redisHost;

    @Value("${REDIS_PORT:6379}")
    private int redisPort;

    public SystemHealthService(org.springframework.jdbc.core.JdbcTemplate jdbc, IngestionWriteHealthIndicator database, ObjectProvider<Admin> brokerAdmin,
            ObjectProvider<KafkaListenerEndpointRegistry> listeners, EventPipelineDispatcher pipelineDispatcher,
            SseBroadcasterService sseBroadcasterService) {
        this.jdbc = jdbc;
        this.database = database;
        this.brokerAdmin = brokerAdmin;
        this.listeners = listeners;
        this.pipelineDispatcher = pipelineDispatcher;
        this.sseBroadcasterService = sseBroadcasterService;
    }

    public SystemHealthDto getHealth() {
        SystemHealthDto health = new SystemHealthDto();
        Instant now = Instant.now();
        health.setTimestamp(now);

        // 1. Backend Status
        long uptimeMs = ManagementFactory.getRuntimeMXBean().getUptime();
        health.setBackend(new SystemHealthDto.ComponentStatus(
                "UP",
                "Spring Boot " + SpringBootVersion.getVersion() + " (JVM Uptime: " + (uptimeMs / 1000) + "s, Profile: " + activeProfile + ")",
                null
        ));

        // 2. Active Database Status (Detect H2 vs PostgreSQL)
        long dbStart = System.currentTimeMillis();
        var result = database.health();
        var details = result.getDetails();
        boolean writable = Status.UP.equals(result.getStatus());
        boolean connected = Boolean.TRUE.equals(details.get("connected"));
        String detectedDb = (String) details.get("storage");
        String dbMessage = writable ? "Receipt insert and rollback succeeded"
                : connected ? "Connected; receipt write check failed" : "Connectivity check failed";
        health.setPostgresql(new SystemHealthDto.ComponentStatus(writable ? "UP" : "DOWN",
                detectedDb + " - " + dbMessage, System.currentTimeMillis() - dbStart));

        boolean isKafka = pipelineDispatcher.isKafkaEnabled();
        if (isKafka) {
            long start = System.currentTimeMillis();
            boolean available = brokerResponds();
            health.setKafka(new SystemHealthDto.ComponentStatus(available ? "UP" : "DOWN",
                    available ? "Broker returned cluster metadata" : "Kafka metadata probe failed",
                    System.currentTimeMillis() - start));
            var registry = listeners.getIfAvailable();
            boolean assigned = available && registry != null && registry.getListenerContainers().stream()
                    .filter(container -> container.isRunning())
                    .map(container -> container.getAssignedPartitions())
                    .anyMatch(partitions -> partitions != null && !partitions.isEmpty());
            health.setConsumers(new SystemHealthDto.ComponentStatus(assigned ? "UP" : "DEGRADED",
                    assigned ? "Local listener has assigned partitions" : "No confirmed partition assignment", null));
        } else {
            health.setKafka(new SystemHealthDto.ComponentStatus("DISABLED", "Local processing selected", null));
            health.setConsumers(new SystemHealthDto.ComponentStatus("IDLE", "Local scheduled outbox relay configured", null));
        }

        long redisStart = System.currentTimeMillis();
        boolean reachable = probeRedis();
        health.setRedis(new SystemHealthDto.ComponentStatus(reachable ? "UP" : "OPTIMIZATION_FALLBACK",
                "Infrastructure TCP endpoint " + redisHost + ":" + redisPort + (reachable ? " reachable" : " unavailable")
                        + ". Application caching is not configured.", System.currentTimeMillis() - redisStart));

        // 5. Detector Status
        health.setDetector(new SystemHealthDto.ComponentStatus(
                "UP",
                "Detector " + detectorVersion + " active (Z-Score threshold: " + zScoreThreshold + "σ, EWMA α=" + ewmaAlpha + ", minSamples=" + minSamples + ")",
                null
        ));

        // 6. SSE Real-time Gateway
        int sseClients = sseBroadcasterService.getActiveClientCount();
        health.setSse(new SystemHealthDto.ComponentStatus(
                "UP",
                sseClients + " active subscriber(s) connected (Heartbeat interval: 15s)",
                null
        ));

        // Global status evaluation
        boolean backendUp = "UP".equals(health.getBackend().getStatus());
        boolean dbUp = "UP".equals(health.getPostgresql().getStatus());
        boolean kafkaOk = !isKafka || ("UP".equals(health.getKafka().getStatus())
                && "UP".equals(health.getConsumers().getStatus()));

        if (backendUp && dbUp && kafkaOk) {
            health.setStatus("UP");
        } else if (backendUp && dbUp) {
            health.setStatus("DEGRADED");
        } else {
            health.setStatus("DOWN");
        }

        Map<String, Object> metrics = new LinkedHashMap<>();
        metrics.put("activeProfile", activeProfile);
        metrics.put("databaseType", detectedDb.startsWith("H2") ? "H2" : detectedDb);
        metrics.put("databaseConnected", connected);
        metrics.put("databaseWriteReady", writable);
        metrics.put("outboxCountsAvailable", false);
        if (connected) {
            try {
                var counts = jdbc.queryForMap("""
                        SELECT count(*) AS pending, count(CASE WHEN attempts > 0 THEN 1 END) AS retried
                        FROM event_outbox WHERE completed=false
                        """);
                metrics.put("outboxCountsAvailable", true);
                metrics.put("outboxPending", counts.get("pending"));
                metrics.put("outboxPendingRetried", counts.get("retried"));
            } catch (org.springframework.dao.DataAccessException unavailable) {
                metrics.put("outboxCountsAvailable", false);
            }
        }
        metrics.put("kafkaEnabled", isKafka);
        metrics.put("activeSseClients", sseClients);
        metrics.put("jvmMemoryUsedMb", (Runtime.getRuntime().totalMemory() - Runtime.getRuntime().freeMemory()) / (1024 * 1024));
        metrics.put("jvmMemoryMaxMb", Runtime.getRuntime().maxMemory() / (1024 * 1024));
        metrics.put("availableProcessors", Runtime.getRuntime().availableProcessors());
        metrics.put("lastChecked", now.toString());

        health.setMetrics(metrics);
        return health;
    }

    private boolean brokerResponds() {
        Admin admin = brokerAdmin.getIfAvailable();
        if (admin == null) return false;
        try {
            var nodes = admin.describeCluster(new DescribeClusterOptions().timeoutMs(1000)).nodes();
            return !nodes.get(1200, TimeUnit.MILLISECONDS).isEmpty();
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            return false;
        } catch (ExecutionException | TimeoutException | org.apache.kafka.common.KafkaException unavailable) {
            return false;
        }
    }

    private boolean probeRedis() {
        try (Socket socket = new Socket()) {
            socket.connect(new InetSocketAddress(redisHost, redisPort), 400);
            return true;
        } catch (java.io.IOException unavailable) {
            return false;
        }
    }
}
