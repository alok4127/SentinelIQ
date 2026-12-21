package io.sentineliq.application.service;

import io.sentineliq.api.dto.SystemHealthDto;
import io.sentineliq.application.pipeline.EventPipelineDispatcher;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.apache.kafka.clients.admin.Admin;
import org.apache.kafka.clients.admin.DescribeClusterOptions;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.SpringBootVersion;
import org.springframework.boot.health.contributor.Health;
import org.springframework.boot.health.contributor.Status;
import org.springframework.scheduling.annotation.Scheduled;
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
    @Value("${sentineliq.redis.tls:false}") private boolean redisTls;
    @Value("${sentineliq.redis.ca-file:}") private String redisCa;
    @Value("${sentineliq.redis.user:}") private String redisUser;
    @Value("${sentineliq.redis.password-file:}") private String redisSecret;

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

    // Dashboard GETs only read this snapshot. Actuator readiness still probes on demand.
    private record Probe(Health result, long elapsedMs, long completedAt) {}
    private volatile Probe lastProbe;

    @Scheduled(fixedDelay = 10000)
    void refreshDatabaseHealth() {
        long start = System.nanoTime();
        Health result = database.health();
        long end = System.nanoTime();
        lastProbe = new Probe(result, (end - start) / 1_000_000, end);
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
        Probe probe = lastProbe;
        boolean fresh = probe != null && System.nanoTime() - probe.completedAt() < 30_000_000_000L;
        var result = fresh ? probe.result() : Health.unknown().withDetail("storage", "Database").build();
        var details = result.getDetails();
        boolean writable = Status.UP.equals(result.getStatus());
        boolean connected = Boolean.TRUE.equals(details.get("connected"));
        String detectedDb = (String) details.get("storage");
        String dbMessage = !fresh ? "Waiting for a current readiness check" : writable ? "Receipt insert and rollback succeeded"
                : connected ? "Connected; receipt write check failed" : "Connectivity check failed";
        health.setPostgresql(new SystemHealthDto.ComponentStatus(writable ? "UP" : "DOWN",
                detectedDb + " - " + dbMessage, fresh ? probe.elapsedMs() : null));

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
                (reachable ? (redisTls ? "Authenticated TLS PING succeeded" : "PING succeeded") : "Redis PING unavailable")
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

        if (backendUp && dbUp && kafkaOk && (!redisTls || reachable)) {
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
                        SELECT count(*) AS pending, count(CASE WHEN attempts > 0 THEN 1 END) AS retried,
                            count(CASE WHEN kind='DLQ' THEN 1 END) AS dlq,
                            count(CASE WHEN available_at < CURRENT_TIMESTAMP - INTERVAL '5' MINUTE THEN 1 END) AS overdue
                        FROM event_outbox WHERE completed=false
                        """);
                metrics.put("outboxCountsAvailable", true);
                metrics.put("outboxOverdue", counts.get("overdue"));
                metrics.put("outboxDeadLettersPending", counts.get("dlq"));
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
        if (!redisTls && (!redisUser.isBlank() || !redisSecret.isBlank())) return false;
        try (Socket transport = new Socket()) {
            transport.connect(new InetSocketAddress(redisHost, redisPort), 800);
            transport.setSoTimeout(800);
            if (!redisTls) return exchange(transport);
            var trust = java.security.KeyStore.getInstance("PKCS12");
            trust.load(null, null);
            try (var input = java.nio.file.Files.newInputStream(java.nio.file.Path.of(redisCa))) {
                int index = 0;
                for (var cert : java.security.cert.CertificateFactory.getInstance("X.509").generateCertificates(input))
                    trust.setCertificateEntry("ca-" + index++, cert);
                if (index == 0) return false;
            }
            var managers = javax.net.ssl.TrustManagerFactory.getInstance(javax.net.ssl.TrustManagerFactory.getDefaultAlgorithm());
            managers.init(trust);
            var context = javax.net.ssl.SSLContext.getInstance("TLS");
            context.init(null, managers.getTrustManagers(), null);
            try (var tls = (javax.net.ssl.SSLSocket)context.getSocketFactory().createSocket(transport,redisHost,redisPort,true)) {
                var params = tls.getSSLParameters();
                params.setEndpointIdentificationAlgorithm("HTTPS");
                tls.setSSLParameters(params);
                tls.startHandshake();
                return exchange(tls);
            }
        } catch (java.io.IOException | java.security.GeneralSecurityException | IllegalArgumentException unavailable) {
            return false;
        }
    }

    private boolean exchange(Socket socket) throws java.io.IOException {
        var out = socket.getOutputStream();
        var in = socket.getInputStream();
        if (redisTls) {
            var password = java.nio.file.Files.readString(java.nio.file.Path.of(redisSecret)).stripTrailing();
            if (password.isBlank() || redisUser.isBlank()) return false;
            out.write("*3\r\n".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            for (String value : java.util.List.of("AUTH",redisUser,password)) {
                byte[] data = value.getBytes(java.nio.charset.StandardCharsets.UTF_8);
                out.write(("$" + data.length + "\r\n").getBytes(java.nio.charset.StandardCharsets.US_ASCII));
                out.write(data);
                out.write(new byte[]{13,10});
            }
            out.flush();
            if (!"+OK\r\n".equals(new String(in.readNBytes(5),java.nio.charset.StandardCharsets.US_ASCII))) return false;
        }
        out.write("*1\r\n$4\r\nPING\r\n".getBytes(java.nio.charset.StandardCharsets.US_ASCII));
        out.flush();
        return "+PONG\r\n".equals(new String(in.readNBytes(7),java.nio.charset.StandardCharsets.US_ASCII));
    }
}
