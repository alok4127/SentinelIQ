package io.sentineliq.application.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.ServiceDto;
import io.sentineliq.domain.model.HealthStatus;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.ServiceEntity;
import io.sentineliq.domain.model.ServiceNames;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.AnomalyRepository;
import io.sentineliq.domain.repository.EventRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.domain.repository.ServiceRepository;
import jakarta.annotation.PostConstruct;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class ServiceCatalogService {

    private static final Logger log = LoggerFactory.getLogger(ServiceCatalogService.class);

    private final ServiceRepository serviceRepository;
    private final EventRepository eventRepository;
    private final AnomalyRepository anomalyRepository;
    private final IncidentRepository incidentRepository;
    private final ObjectMapper objectMapper;

    public ServiceCatalogService(
            ServiceRepository serviceRepository,
            EventRepository eventRepository,
            AnomalyRepository anomalyRepository,
            IncidentRepository incidentRepository,
            ObjectMapper objectMapper) {
        this.serviceRepository = serviceRepository;
        this.eventRepository = eventRepository;
        this.anomalyRepository = anomalyRepository;
        this.incidentRepository = incidentRepository;
        this.objectMapper = objectMapper;
    }

    @Value("${sentineliq.catalog.seed-examples:false}")
    private boolean seedExamples;

    @PostConstruct
    public void seedTopology() {
        if (seedExamples && serviceRepository.count() == 0) {
            log.info("Seeding initial distributed service catalog topology...");
            List<ServiceEntity> defaultServices = List.of(
                    new ServiceEntity("srv-api-gateway", "api-gateway", "production", "Tier 1",
                            "Edge reverse proxy and ingress routing gateway", "[\"auth-service\",\"order-service\"]"),
                    new ServiceEntity("srv-auth-service", "auth-service", "production", "Tier 1",
                            "OAuth2 / JWT token issuance and session validation", "[]"),
                    new ServiceEntity("srv-order-service", "order-service", "production", "Tier 1",
                            "Checkout orchestration, cart aggregation, and order lifecycle", "[\"payment-service\",\"inventory-service\"]"),
                    new ServiceEntity("srv-payment-service", "payment-service", "production", "Tier 1",
                            "Payment authorization, PSP adapter, and settlement processing", "[\"notification-service\"]"),
                    new ServiceEntity("srv-inventory-service", "inventory-service", "production", "Tier 2",
                            "Stock reservation, warehouse allocation, and SKU tracking", "[]"),
                    new ServiceEntity("srv-notification-service", "notification-service", "production", "Tier 3",
                            "Asynchronous transactional email, push notification, and SMS dispatcher", "[]")
            );
            serviceRepository.saveAll(defaultServices);
            log.info("Service catalog successfully seeded with 6 distributed services.");
        }
    }

    @Transactional(readOnly = true)
    public List<ServiceDto> getAllServices() {
        return enrichServices(serviceRepository.findAll());
    }

    @Transactional(readOnly = true)
    public ServiceDto getServiceByName(String name) {
        ServiceEntity entity = serviceRepository.findByName(ServiceNames.identity(name))
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Service not found: " + name));
        return enrichServices(List.of(entity)).get(0);
    }

    private static class Samples {
        int events;
        int errors;
        final List<Double> latencies = new ArrayList<>();
    }

    private List<ServiceDto> enrichServices(List<ServiceEntity> services) {
        if (services.isEmpty()) return List.of();
        Instant until = Instant.now(), start = until.minusSeconds(300);
        Set<String> names = services.stream().map(ServiceEntity::getName).collect(Collectors.toSet());
        Map<String, Samples> telemetry = new HashMap<>();
        try (var rows = eventRepository.serviceSamples(start, until, names)) {
            rows.forEach(row -> {
                Samples sample = telemetry.computeIfAbsent(row.getService(), key -> new Samples());
                sample.events++;
                if (row.getSeverity() == Severity.ERROR || row.getSeverity() == Severity.CRITICAL) sample.errors++;
                Double latency = extractLatency(row.getAttributes());
                if (latency != null && Double.isFinite(latency) && latency >= 0) sample.latencies.add(latency);
            });
        }
        Map<String, Integer> anomalies = new HashMap<>();
        anomalyRepository.catalogCounts(start, until, names).forEach(a -> anomalies.put(a.getService(), a.getTotal()));
        Map<String, Integer> active = new HashMap<>();
        try (var rows = incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED)) {
            rows.forEach(i -> parseJsonList(i.getAffectedServices()).stream().filter(Objects::nonNull)
                    .map(s -> s.trim().toLowerCase(Locale.ROOT)).distinct().forEach(s -> active.merge(s, 1, Integer::sum)));
        }
        return services.stream().map(s -> enrichServiceDto(s, telemetry.getOrDefault(s.getName(), new Samples()),
                anomalies.getOrDefault(s.getName(), 0), active.getOrDefault(s.getName().trim().toLowerCase(Locale.ROOT), 0))).toList();
    }

    private ServiceDto enrichServiceDto(ServiceEntity s, Samples samples, int recentAnomalies, int activeIncidents) {
        ServiceDto dto = new ServiceDto();
        dto.setId(s.getId());
        dto.setName(s.getName());
        dto.setEnvironment(s.getEnvironment());
        dto.setTier(s.getTier());
        dto.setDescription(s.getDescription());
        dto.setDependencies(parseJsonList(s.getDependencies()));
        dto.setUpdatedAt(s.getUpdatedAt());

        // Calculate metrics over last 5 minutes
        double rps = Math.round(samples.events * 100.0 / 300) / 100.0;
        dto.setThroughputRps(rps);
        double errRate = samples.events == 0 ? 0 : Math.round(samples.errors * 10000.0 / samples.events) / 100.0;
        dto.setErrorRatePercent(errRate);
        List<Double> latencies = samples.latencies;
        if (!latencies.isEmpty()) {
            Collections.sort(latencies);
            dto.setP50LatencyMs(getPercentile(latencies, 50));
            dto.setP95LatencyMs(getPercentile(latencies, 95));
            dto.setP99LatencyMs(getPercentile(latencies, 99));
        }

        dto.setRecentAnomaliesCount(recentAnomalies);
        dto.setActiveIncidentsCount(activeIncidents);

        // Health calculation
        if (activeIncidents > 0 || errRate > 15.0 || (dto.getP99LatencyMs() != null && dto.getP99LatencyMs() > 1500.0)) {
            dto.setHealthStatus(HealthStatus.CRITICAL);
        } else if (recentAnomalies > 0 || errRate > 2.0 || (dto.getP95LatencyMs() != null && dto.getP95LatencyMs() > 400.0)) {
            dto.setHealthStatus(HealthStatus.DEGRADED);
        } else {
            dto.setHealthStatus(HealthStatus.HEALTHY);
        }

        return dto;
    }

    private double getPercentile(List<Double> sortedValues, int percentile) {
        if (sortedValues.isEmpty()) return 0.0;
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

    private List<String> parseJsonList(String json) {
        return List.copyOf(ServiceNames.decode(json, objectMapper));
    }
}
