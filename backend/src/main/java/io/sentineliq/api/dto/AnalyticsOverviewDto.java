package io.sentineliq.api.dto;

import io.sentineliq.application.service.InvestigationMetrics;
import java.util.List;
import java.util.Map;

public class AnalyticsOverviewDto {
    private long totalEventsCount;
    private long detectedAnomaliesCount;
    private int monitoredServicesCount;
    private double liveEventRateRps;
    private double errorRatePercent;
    private long totalEventsLastHour;
    private long activeIncidentsCount;
    private long criticalIncidentsCount;
    private double avgMttrMinutes;
    private int latencySamples;
    public int getLatencySamples() { return latencySamples; }
    public void setLatencySamples(int count) { latencySamples = count; }
    private double p50LatencyMs;
    private double p95LatencyMs;
    private double p99LatencyMs;
    private List<Map<String, Object>> timeSeriesLatency;
    private List<Map<String, Object>> timeSeriesVolume;
    private List<Map<String, Object>> serviceHealthSummary;
    private List<Map<String, Object>> incidentFrequencyByDay;

    private InvestigationMetrics.Window investigation;
    public InvestigationMetrics.Window getInvestigation() { return investigation; }
    public void setInvestigation(InvestigationMetrics.Window value) { investigation = value; }

    public AnalyticsOverviewDto() {}

    public long getTotalEventsCount() { return totalEventsCount; }
    public void setTotalEventsCount(long totalEventsCount) { this.totalEventsCount = totalEventsCount; }

    public long getDetectedAnomaliesCount() { return detectedAnomaliesCount; }
    public void setDetectedAnomaliesCount(long detectedAnomaliesCount) { this.detectedAnomaliesCount = detectedAnomaliesCount; }

    public int getMonitoredServicesCount() { return monitoredServicesCount; }
    public void setMonitoredServicesCount(int monitoredServicesCount) { this.monitoredServicesCount = monitoredServicesCount; }

    public double getLiveEventRateRps() { return liveEventRateRps; }
    public void setLiveEventRateRps(double liveEventRateRps) { this.liveEventRateRps = liveEventRateRps; }

    public double getErrorRatePercent() { return errorRatePercent; }
    public void setErrorRatePercent(double errorRatePercent) { this.errorRatePercent = errorRatePercent; }

    public long getTotalEventsLastHour() { return totalEventsLastHour; }
    public void setTotalEventsLastHour(long totalEventsLastHour) { this.totalEventsLastHour = totalEventsLastHour; }

    public long getActiveIncidentsCount() { return activeIncidentsCount; }
    public void setActiveIncidentsCount(long activeIncidentsCount) { this.activeIncidentsCount = activeIncidentsCount; }

    public long getCriticalIncidentsCount() { return criticalIncidentsCount; }
    public void setCriticalIncidentsCount(long criticalIncidentsCount) { this.criticalIncidentsCount = criticalIncidentsCount; }

    public double getAvgMttrMinutes() { return avgMttrMinutes; }
    public void setAvgMttrMinutes(double avgMttrMinutes) { this.avgMttrMinutes = avgMttrMinutes; }

    public double getP50LatencyMs() { return p50LatencyMs; }
    public void setP50LatencyMs(double p50LatencyMs) { this.p50LatencyMs = p50LatencyMs; }

    public double getP95LatencyMs() { return p95LatencyMs; }
    public void setP95LatencyMs(double p95LatencyMs) { this.p95LatencyMs = p95LatencyMs; }

    public double getP99LatencyMs() { return p99LatencyMs; }
    public void setP99LatencyMs(double p99LatencyMs) { this.p99LatencyMs = p99LatencyMs; }

    public List<Map<String, Object>> getTimeSeriesLatency() { return timeSeriesLatency; }
    public void setTimeSeriesLatency(List<Map<String, Object>> timeSeriesLatency) { this.timeSeriesLatency = timeSeriesLatency; }

    public List<Map<String, Object>> getTimeSeriesVolume() { return timeSeriesVolume; }
    public void setTimeSeriesVolume(List<Map<String, Object>> timeSeriesVolume) { this.timeSeriesVolume = timeSeriesVolume; }

    public List<Map<String, Object>> getServiceHealthSummary() { return serviceHealthSummary; }
    public void setServiceHealthSummary(List<Map<String, Object>> serviceHealthSummary) { this.serviceHealthSummary = serviceHealthSummary; }

    public List<Map<String, Object>> getIncidentFrequencyByDay() { return incidentFrequencyByDay; }
    public void setIncidentFrequencyByDay(List<Map<String, Object>> incidentFrequencyByDay) { this.incidentFrequencyByDay = incidentFrequencyByDay; }
}
