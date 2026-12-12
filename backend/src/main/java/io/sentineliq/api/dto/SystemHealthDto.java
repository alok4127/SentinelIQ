package io.sentineliq.api.dto;

import java.time.Instant;
import java.util.Map;

public class SystemHealthDto {
    private String status; // UP, DEGRADED, DOWN
    private Instant timestamp;
    private ComponentStatus backend;
    private ComponentStatus postgresql;
    private ComponentStatus kafka;
    private ComponentStatus redis;
    private ComponentStatus consumers;
    private ComponentStatus detector;
    private ComponentStatus sse;
    private Map<String, Object> metrics;

    public SystemHealthDto() {
        this.timestamp = Instant.now();
    }

    public static class ComponentStatus {
        private String status; // UP, DOWN, OPTIMIZATION_FALLBACK, IDLE
        private String details;
        private Long latencyMs;

        public ComponentStatus() {}

        public ComponentStatus(String status, String details) {
            this.status = status;
            this.details = details;
        }

        public ComponentStatus(String status, String details, Long latencyMs) {
            this.status = status;
            this.details = details;
            this.latencyMs = latencyMs;
        }

        public String getStatus() { return status; }
        public void setStatus(String status) { this.status = status; }

        public String getDetails() { return details; }
        public void setDetails(String details) { this.details = details; }

        public Long getLatencyMs() { return latencyMs; }
        public void setLatencyMs(Long latencyMs) { this.latencyMs = latencyMs; }
    }

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

    public Instant getTimestamp() { return timestamp; }
    public void setTimestamp(Instant timestamp) { this.timestamp = timestamp; }

    public ComponentStatus getBackend() { return backend; }
    public void setBackend(ComponentStatus backend) { this.backend = backend; }

    public ComponentStatus getPostgresql() { return postgresql; }
    public void setPostgresql(ComponentStatus postgresql) { this.postgresql = postgresql; }

    public ComponentStatus getKafka() { return kafka; }
    public void setKafka(ComponentStatus kafka) { this.kafka = kafka; }

    public ComponentStatus getRedis() { return redis; }
    public void setRedis(ComponentStatus redis) { this.redis = redis; }

    public ComponentStatus getConsumers() { return consumers; }
    public void setConsumers(ComponentStatus consumers) { this.consumers = consumers; }

    public ComponentStatus getDetector() { return detector; }
    public void setDetector(ComponentStatus detector) { this.detector = detector; }

    public ComponentStatus getSse() { return sse; }
    public void setSse(ComponentStatus sse) { this.sse = sse; }

    public Map<String, Object> getMetrics() { return metrics; }
    public void setMetrics(Map<String, Object> metrics) { this.metrics = metrics; }
}
