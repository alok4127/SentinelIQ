package io.sentineliq.api.dto;

import io.sentineliq.domain.model.HealthStatus;
import java.time.Instant;
import java.util.List;

public class ServiceDto {
    private String id;
    private String name;
    private String environment;
    private String tier;
    private String description;
    private List<String> dependencies;
    private HealthStatus healthStatus;
    private double throughputRps;
    private Double p50LatencyMs;
    private Double p95LatencyMs;
    private Double p99LatencyMs;
    private double errorRatePercent;
    private int activeIncidentsCount;
    private int recentAnomaliesCount;
    private Instant updatedAt;

    public ServiceDto() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getName() { return name; }
    public void setName(String name) { this.name = name; }

    public String getEnvironment() { return environment; }
    public void setEnvironment(String environment) { this.environment = environment; }

    public String getTier() { return tier; }
    public void setTier(String tier) { this.tier = tier; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public List<String> getDependencies() { return dependencies; }
    public void setDependencies(List<String> dependencies) { this.dependencies = dependencies; }

    public HealthStatus getHealthStatus() { return healthStatus; }
    public void setHealthStatus(HealthStatus healthStatus) { this.healthStatus = healthStatus; }

    public double getThroughputRps() { return throughputRps; }
    public void setThroughputRps(double throughputRps) { this.throughputRps = throughputRps; }

    public Double getP50LatencyMs() { return p50LatencyMs; }
    public void setP50LatencyMs(Double p50LatencyMs) { this.p50LatencyMs = p50LatencyMs; }

    public Double getP95LatencyMs() { return p95LatencyMs; }
    public void setP95LatencyMs(Double p95LatencyMs) { this.p95LatencyMs = p95LatencyMs; }

    public Double getP99LatencyMs() { return p99LatencyMs; }
    public void setP99LatencyMs(Double p99LatencyMs) { this.p99LatencyMs = p99LatencyMs; }

    public double getErrorRatePercent() { return errorRatePercent; }
    public void setErrorRatePercent(double errorRatePercent) { this.errorRatePercent = errorRatePercent; }

    public int getActiveIncidentsCount() { return activeIncidentsCount; }
    public void setActiveIncidentsCount(int activeIncidentsCount) { this.activeIncidentsCount = activeIncidentsCount; }

    public int getRecentAnomaliesCount() { return recentAnomaliesCount; }
    public void setRecentAnomaliesCount(int recentAnomaliesCount) { this.recentAnomaliesCount = recentAnomaliesCount; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
