package io.sentineliq.domain.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "anomalies", indexes = {
    @Index(name = "idx_anomalies_service", columnList = "service"),
    @Index(name = "idx_anomalies_metric", columnList = "metric"),
    @Index(name = "idx_anomalies_created", columnList = "created_at")
})
public class Anomaly {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @Column(name = "service", length = 128, nullable = false)
    private String service;

    @Column(name = "metric", length = 64, nullable = false)
    private String metric;

    @Column(name = "observed", nullable = false)
    private Double observed;

    @Column(name = "baseline", nullable = false)
    private Double baseline;

    @Column(name = "score", nullable = false)
    private Double score; // z-score or anomaly score

    @Column(name = "detector_version", length = 32, nullable = false)
    private String detectorVersion;

    @Column(name = "threshold_config", columnDefinition = "TEXT")
    private String thresholdConfig;

    @Column(name = "window_start", nullable = false)
    private Instant windowStart;

    @Column(name = "window_end", nullable = false)
    private Instant windowEnd;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public Anomaly() {}

    public Anomaly(String id, String service, String metric, Double observed, Double baseline, Double score,
                   String detectorVersion, String thresholdConfig, Instant windowStart, Instant windowEnd) {
        this.id = id;
        this.service = service;
        this.metric = metric;
        this.observed = observed;
        this.baseline = baseline;
        this.score = score;
        this.detectorVersion = detectorVersion;
        this.thresholdConfig = thresholdConfig;
        this.windowStart = windowStart;
        this.windowEnd = windowEnd;
        this.createdAt = Instant.now();
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getService() { return service; }
    public void setService(String service) { this.service = service; }

    public String getMetric() { return metric; }
    public void setMetric(String metric) { this.metric = metric; }

    public Double getObserved() { return observed; }
    public void setObserved(Double observed) { this.observed = observed; }

    public Double getBaseline() { return baseline; }
    public void setBaseline(Double baseline) { this.baseline = baseline; }

    public Double getScore() { return score; }
    public void setScore(Double score) { this.score = score; }

    public String getDetectorVersion() { return detectorVersion; }
    public void setDetectorVersion(String detectorVersion) { this.detectorVersion = detectorVersion; }

    public String getThresholdConfig() { return thresholdConfig; }
    public void setThresholdConfig(String thresholdConfig) { this.thresholdConfig = thresholdConfig; }

    public Instant getWindowStart() { return windowStart; }
    public void setWindowStart(Instant windowStart) { this.windowStart = windowStart; }

    public Instant getWindowEnd() { return windowEnd; }
    public void setWindowEnd(Instant windowEnd) { this.windowEnd = windowEnd; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
