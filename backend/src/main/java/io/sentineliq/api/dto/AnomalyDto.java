package io.sentineliq.api.dto;

import java.time.Instant;

public class AnomalyDto {
    private String id;
    private String service;
    private String metric;
    private Double observed;
    private Double baseline;
    private Double score;
    private String detectorVersion;
    private String thresholdConfig;
    private Instant windowStart;
    private Instant windowEnd;
    private Instant createdAt;

    public AnomalyDto() {}

    public AnomalyDto(String id, String service, String metric, Double observed, Double baseline, Double score,
                      String detectorVersion, String thresholdConfig, Instant windowStart, Instant windowEnd, Instant createdAt) {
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
        this.createdAt = createdAt;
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
