package io.sentineliq.application.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.AnalyticsOverviewDto;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.AnomalyRepository;
import io.sentineliq.domain.repository.EventRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.TextStyle;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class AnalyticsService {

    private final EventRepository eventRepository;
    private final IncidentRepository incidentRepository;
    private final AnomalyRepository anomalyRepository;
    private final ServiceCatalogService serviceCatalogService;
    private final ObjectMapper objectMapper;
    private final InvestigationMetrics metrics;

    public AnalyticsService(
            EventRepository eventRepository,
            IncidentRepository incidentRepository,
            AnomalyRepository anomalyRepository,
            ServiceCatalogService serviceCatalogService,
            ObjectMapper objectMapper, InvestigationMetrics metrics) {
        this.metrics = metrics;
        this.eventRepository = eventRepository;
        this.incidentRepository = incidentRepository;
        this.anomalyRepository = anomalyRepository;
        this.serviceCatalogService = serviceCatalogService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public AnalyticsOverviewDto getOverview() {
        return getOverview("1h");
    }

    @Transactional(readOnly = true)
    public AnalyticsOverviewDto getOverview(String windowParam) {
        AnalyticsOverviewDto dto = new AnalyticsOverviewDto();

        Instant now = Instant.now();
        String window = (windowParam != null && !windowParam.isBlank()) ? windowParam.trim().toLowerCase() : "1h";

        long windowMinutes;
        int bucketCount;
        switch (window) {
            case "15m":
                windowMinutes = 15;
                bucketCount = 15; // 1 min per bucket
                break;
            case "6h":
                windowMinutes = 360;
                bucketCount = 12; // 30 min per bucket
                break;
            case "24h":
                windowMinutes = 1440;
                bucketCount = 12; // 2 hours per bucket
                break;
            case "1h":
                windowMinutes = 60;
                bucketCount = 12; // 5 min per bucket
                break;
            default:
                throw new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.BAD_REQUEST, "Supported windows are 15m, 1h, 6h and 24h");
        }

        Instant windowStart = now.minus(windowMinutes, ChronoUnit.MINUTES);
        dto.setInvestigation(metrics.measure(windowStart, now));
        Instant oneHourAgo = now.minus(1, ChronoUnit.HOURS);
        Instant oneMinAgo = now.minus(1, ChronoUnit.MINUTES);

        // 1. Ingestion Volume & Live Rate
        long totalEventsAllTime = eventRepository.count();
        dto.setTotalEventsCount(totalEventsAllTime);

        long totalAnomalies = anomalyRepository.count();
        dto.setDetectedAnomaliesCount(totalAnomalies);

        var catalog = serviceCatalogService.getAllServices();
        int totalServices = catalog.size();
        dto.setMonitoredServicesCount(totalServices);

        var recent = eventRepository.recentCounts(oneHourAgo, oneMinAgo, now);
        dto.setTotalEventsLastHour(recent.getTotal());

        long recentMinuteCount = recent.getRecent();
        double rps = Math.round((recentMinuteCount / 60.0) * 10.0) / 10.0;
        dto.setLiveEventRateRps(Math.max(0.0, rps));

        // 2. Query events in the requested window for real metrics
        long bucketSeconds = windowMinutes * 60 / bucketCount;
        long[] counts = new long[bucketCount];
        long[] errors = new long[bucketCount];
        List<List<Double>> latencies = new ArrayList<>();
        for (int i = 0; i < bucketCount; i++) latencies.add(new ArrayList<>());
        try (var samples = eventRepository.windowSamples(windowStart, now)) {
            samples.forEach(row -> {
                int bucket = (int)(java.time.Duration.between(windowStart, row.getOccurredAt()).getSeconds() / bucketSeconds);
                // The repository excludes the upper bound. Clamp to absorb database timestamp rounding.
                bucket = Math.min(bucket, bucketCount - 1);
                counts[bucket]++;
                if (row.getSeverity() == Severity.ERROR || row.getSeverity() == Severity.CRITICAL) errors[bucket]++;
                Double latency = extractLatency(row.getAttributes());
                if (latency != null && Double.isFinite(latency) && latency >= 0) latencies.get(bucket).add(latency);
            });
        }
        long total = Arrays.stream(counts).sum();
        dto.setErrorRatePercent(total == 0 ? 0 : Math.round(Arrays.stream(errors).sum() * 10000.0 / total) / 100.0);

        // 4. Active & Critical Incidents
        long activeIncidents = incidentRepository.countByStatus(IncidentStatus.OPEN)
                + incidentRepository.countByStatus(IncidentStatus.ACKNOWLEDGED)
                + incidentRepository.countByStatus(IncidentStatus.INVESTIGATING);
        dto.setActiveIncidentsCount(activeIncidents);

        long criticalIncidents = incidentRepository.countBySeverityAndStatusNot(Severity.CRITICAL, IncidentStatus.RESOLVED);
        dto.setCriticalIncidentsCount(criticalIncidents);

        // 5. Real MTTR Calculation from resolved incidents
        Double mttr = incidentRepository.meanResolutionMinutes();
        dto.setAvgMttrMinutes(mttr == null ? 0 : Math.round(mttr * 10.0) / 10.0);

        // 6. Overall Percentiles from Real Latencies
        List<Double> allLatencies = new ArrayList<>();
        latencies.forEach(allLatencies::addAll);
        dto.setLatencySamples(allLatencies.size());

        if (!allLatencies.isEmpty()) {
            Collections.sort(allLatencies);
            dto.setP50LatencyMs(calculatePercentile(allLatencies, 50));
            dto.setP95LatencyMs(calculatePercentile(allLatencies, 95));
            dto.setP99LatencyMs(calculatePercentile(allLatencies, 99));
        } else {
            dto.setP50LatencyMs(0.0);
            dto.setP95LatencyMs(0.0);
            dto.setP99LatencyMs(0.0);
        }

        // 7. Time Series Bucketing (Real data aggregation per bucket)
        List<Map<String, Object>> timeSeriesLatency = new ArrayList<>();
        List<Map<String, Object>> timeSeriesVolume = new ArrayList<>();

        long bucketDurationSeconds = (windowMinutes * 60) / bucketCount;

        for (int i = bucketCount - 1; i >= 0; i--) {
            Instant bucketStart = now.minus((i + 1) * bucketDurationSeconds, ChronoUnit.SECONDS);


            String timeLabel = bucketStart.atZone(ZoneId.systemDefault()).toLocalTime().toString().substring(0, 5);

            int index = bucketCount - 1 - i;
            List<Double> bucketLatencies = latencies.get(index);
            long bucketTotal = counts[index];
            long bucketErrors = errors[index];
            Collections.sort(bucketLatencies);

            Map<String, Object> latPoint = new LinkedHashMap<>();
            latPoint.put("time", timeLabel);
            latPoint.put("bucketStart", bucketStart.toString());
            latPoint.put("samples", bucketLatencies.size());
            latPoint.put("p50", calculatePercentile(bucketLatencies, 50));
            latPoint.put("p95", calculatePercentile(bucketLatencies, 95));
            latPoint.put("p99", calculatePercentile(bucketLatencies, 99));
            timeSeriesLatency.add(latPoint);

            Map<String, Object> volPoint = new LinkedHashMap<>();
            volPoint.put("time", timeLabel);
            volPoint.put("bucketStart", bucketStart.toString());
            volPoint.put("events", bucketTotal);
            volPoint.put("errors", bucketErrors);
            timeSeriesVolume.add(volPoint);
        }

        dto.setTimeSeriesLatency(timeSeriesLatency);
        dto.setTimeSeriesVolume(timeSeriesVolume);

        // 8. Service Health Summary (From Service Catalog)
        List<Map<String, Object>> svcSummary = new ArrayList<>();
        catalog.forEach(s -> {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("service", s.getName());
            map.put("tier", s.getTier());
            map.put("health", s.getHealthStatus().name());
            map.put("throughput", s.getThroughputRps());
            map.put("errorRate", s.getErrorRatePercent());
            map.put("p95", s.getP95LatencyMs());
            svcSummary.add(map);
        });
        dto.setServiceHealthSummary(svcSummary);

        // 9. Real Incident Frequency by Day (Past 7 Days)
        ZonedDateTime todayZdt = now.atZone(ZoneId.systemDefault());
        List<Map<String, Object>> freq = new ArrayList<>();
        for (int d = 6; d >= 0; d--) {
            ZonedDateTime day = todayZdt.minusDays(d);
            DayOfWeek dow = day.getDayOfWeek();
            String dayName = dow.getDisplayName(TextStyle.SHORT, Locale.ENGLISH);

            Map<String, Object> dayMap = new LinkedHashMap<>();
            dayMap.put("day", dayName);
            dayMap.put("incidents", incidentRepository.countByStartedAtGreaterThanEqualAndStartedAtLessThan(
                    day.toLocalDate().atStartOfDay(day.getZone()).toInstant(),
                    d == 0 ? now : day.toLocalDate().plusDays(1).atStartOfDay(day.getZone()).toInstant()));
            freq.add(dayMap);
        }
        dto.setIncidentFrequencyByDay(freq);

        return dto;
    }

    private double calculatePercentile(List<Double> sortedValues, int percentile) {
        if (sortedValues == null || sortedValues.isEmpty()) return 0.0;
        int index = (int) Math.ceil((percentile / 100.0) * sortedValues.size()) - 1;
        index = Math.max(0, Math.min(index, sortedValues.size() - 1));
        return Math.round(sortedValues.get(index) * 10.0) / 10.0;
    }

    private Double extractLatency(String attributesJson) {
        if (attributesJson == null || attributesJson.isBlank()) return null;
        try {
            Map<String, Object> map = objectMapper.readValue(attributesJson, new TypeReference<Map<String, Object>>() {});
            Object val = map.get("latencyMs");
            if (val == null) val = map.get("latency_ms");
            if (val instanceof Number) return ((Number) val).doubleValue();
        } catch (Exception ignored) {}
        return null;
    }
}
