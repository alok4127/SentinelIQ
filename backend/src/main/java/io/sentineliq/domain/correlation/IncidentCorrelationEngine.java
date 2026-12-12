package io.sentineliq.domain.correlation;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.application.service.AuditService;
import io.sentineliq.domain.model.*;
import io.sentineliq.domain.repository.IncidentEvidenceRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.domain.repository.ServiceRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import io.sentineliq.application.pipeline.CommitActions;
import java.time.Instant;
import java.util.*;

@Service
public class IncidentCorrelationEngine {

    private static final Logger log = LoggerFactory.getLogger(IncidentCorrelationEngine.class);

    private final IncidentRepository incidentRepository;
    private final IncidentEvidenceRepository evidenceRepository;
    private final ServiceRepository serviceRepository;
    private final AuditService auditService;
    private final SseBroadcasterService sseBroadcasterService;
    private final ObjectMapper objectMapper;

    @Value("${sentineliq.correlation.window-seconds:120}")
    private int correlationWindowSeconds;

    @Value("${sentineliq.correlation.min-evidence-weight:0.60}")
    private double minEvidenceWeight;

    @Value("${sentineliq.correlation.dedup-window-seconds:300}")
    private int dedupWindowSeconds;

    public IncidentCorrelationEngine(
            IncidentRepository incidentRepository,
            IncidentEvidenceRepository evidenceRepository,
            ServiceRepository serviceRepository,
            AuditService auditService,
            SseBroadcasterService sseBroadcasterService,
            ObjectMapper objectMapper) {
        this.incidentRepository = incidentRepository;
        this.evidenceRepository = evidenceRepository;
        this.serviceRepository = serviceRepository;
        this.auditService = auditService;
        this.sseBroadcasterService = sseBroadcasterService;
        this.objectMapper = objectMapper;
    }

    @Transactional
    public void correlateAnomaly(Anomaly anomaly, EventEntity triggeringEvent) {
        log.info("Correlating anomaly {} from service {}...", anomaly.getId(), anomaly.getService());

        // Serialize the cross-service match-or-create decision, including the empty-candidate case.
        incidentRepository.lockCorrelationDecision();
        if (evidenceRepository.existsByAnomalyId(anomaly.getId())) return;
        String service = identity(anomaly.getService());
        Set<String> neighbors = new HashSet<>();
        for (var configured : serviceRepository.findNeighborsOf(service)) {
            if (identity(configured.getName()).equals(service)) {
                parseJsonList(configured.getDependencies()).stream().map(this::identity).forEach(neighbors::add);
            } else if (namesContain(parseJsonList(configured.getDependencies()), service)) {
                neighbors.add(identity(configured.getName()));
            }
        }
        String recentMatch = null;
        Instant cutoff = Instant.now().minusSeconds(dedupWindowSeconds);
        String bestMatch = null;
        double bestWeight = 0.0;
        List<Reason> evaluatedEvidence = new ArrayList<>();

        Set<String> traceMatches = triggeringEvent == null || triggeringEvent.getTraceId() == null
                || triggeringEvent.getTraceId().isBlank() ? Set.of()
                : evidenceRepository.incidentsSharingTrace(triggeringEvent.getEventId(), triggeringEvent.getTraceId());
        try (var active = incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED)) {
            var iterator = active.iterator();
            while (iterator.hasNext()) {
                var incident = iterator.next();
                Set<String> affected = parseJsonList(incident.getAffectedServices());
                boolean sameService = namesContain(affected, service);
                boolean adjacent = affected.stream().map(this::identity).anyMatch(neighbors::contains);
                boolean sharedTrace = traceMatches.contains(incident.getId());
                if (!sameService && !adjacent && !sharedTrace) continue;
                if (sameService && incident.getStartedAt().isAfter(cutoff) && recentMatch == null) {
                    recentMatch = incident.getId();
                }
                var reasons = new ArrayList<Reason>();
                if (sharedTrace) reasons.add(new Reason(EvidenceType.TRACE_MATCH, 0.35,
                        "Two distinct persisted events in the same environment share trace " + triggeringEvent.getTraceId()));
                if (sameService) reasons.add(new Reason(EvidenceType.SERVICE_MATCH, 0.25,
                        "Anomaly on an already affected service: " + anomaly.getService()));
                else if (adjacent) {
                    var linked = affected.stream().filter(name -> neighbors.contains(identity(name))).sorted().toList();
                    reasons.add(new Reason(EvidenceType.DEPENDENCY_IMPACT, 0.25,
                            "Direct catalog dependency between " + anomaly.getService() + " and " + String.join(", ", linked)));
                }
                long seconds = Math.abs(anomaly.getWindowEnd().getEpochSecond() - incident.getStartedAt().getEpochSecond());
                if (seconds <= correlationWindowSeconds) reasons.add(new Reason(EvidenceType.TEMPORAL_PROXIMITY, 0.20,
                        "Detector window ended within " + seconds + " seconds of incident detection"));
                if (anomaly.getScore() >= 3.0) reasons.add(new Reason(EvidenceType.ANOMALY_SEVERITY, 0.10,
                        anomaly.getMetric() + " detector score: " + anomaly.getScore()));
                if (triggeringEvent != null && (triggeringEvent.getSeverity() == Severity.ERROR ||
                        triggeringEvent.getSeverity() == Severity.CRITICAL)) reasons.add(new Reason(EvidenceType.ERROR_SIGNATURE, 0.10,
                        "Triggering event severity: " + triggeringEvent.getSeverity()));
                double weight = reasons.stream().mapToDouble(Reason::weight).sum();
                if (weight >= minEvidenceWeight && (weight > bestWeight ||
                        (weight == bestWeight && bestMatch != null && incident.getId().compareTo(bestMatch) < 0))) {
                    bestWeight = weight;
                    bestMatch = incident.getId();
                    evaluatedEvidence = reasons;
                }
            }
        }

        if (bestMatch == null && recentMatch == null) {
            createNewIncident(anomaly, triggeringEvent);
            return;
        }
        if (bestMatch == null) {
            bestMatch = recentMatch;
            evaluatedEvidence = List.of(new Reason(EvidenceType.SERVICE_MATCH, 0.25,
                    "Same service in the incident deduplication window: " + anomaly.getService()));
        }
        var incident = incidentRepository.lockForUpdate(bestMatch).orElseThrow();
        for (Reason reason : evaluatedEvidence) {
            evidenceRepository.save(new IncidentEvidence("ev-" + UUID.randomUUID(), incident,
                    triggeringEvent == null ? null : triggeringEvent.getEventId(), anomaly.getId(),
                    reason.type(), reason.weight(), reason.explanation()));
        }
        Set<String> services = new LinkedHashSet<>(parseJsonList(incident.getAffectedServices()));
        if (!namesContain(services, anomaly.getService())) services.add(anomaly.getService());
        incident.setAffectedServices(toJsonString(services));
        updateIncident(incident, anomaly);
    }

    private record Reason(EvidenceType type, double weight, String explanation) {}

    private void createNewIncident(Anomaly anomaly, EventEntity triggeringEvent) {
        String incidentId = "inc-" + UUID.randomUUID();
        Severity severity = anomaly.getScore() >= 4.0 ? Severity.CRITICAL : Severity.ERROR;
        String title = String.format("Degradation and anomalous %s in %s", anomaly.getMetric(), anomaly.getService());
        String summary = String.format("Statistical detector %s flagged %s in %s at %.2f (baseline: %.2f, detector score: %.2f)",
                anomaly.getDetectorVersion(), anomaly.getMetric(), anomaly.getService(),
                anomaly.getObserved(), anomaly.getBaseline(), anomaly.getScore());

        String rootCause = String.format("Initial anomaly observed in '%s' exhibiting anomalous %s",
                anomaly.getService(), anomaly.getMetric());

        Set<String> affected = new HashSet<>();
        affected.add(anomaly.getService());

        Incident incident = new Incident(
                incidentId,
                title,
                severity,
                IncidentStatus.OPEN,
                Instant.now(),
                summary,
                rootCause,
                toJsonString(affected)
        );

        incident = incidentRepository.save(incident);

        // Save initial evidence
        IncidentEvidence primaryEvidence = new IncidentEvidence(
                "ev-" + UUID.randomUUID(),
                incident,
                triggeringEvent != null ? triggeringEvent.getEventId() : null,
                anomaly.getId(),
                EvidenceType.ANOMALY_SEVERITY,
                0.85,
                String.format("Initial incident trigger: metric %s observed value %.2f diverged from baseline %.2f with score %.2f",
                        anomaly.getMetric(), anomaly.getObserved(), anomaly.getBaseline(), anomaly.getScore())
        );
        evidenceRepository.save(primaryEvidence);

        // Append Audit Log
        auditService.record(
                "system:correlation-engine",
                "CREATE_INCIDENT",
                "Incident",
                incident.getId(),
                "Incident declared from anomaly in " + anomaly.getService() + " (detector score: " + anomaly.getScore() + ")"
        );

        log.info("NEW INCIDENT CREATED: [{}] {} - Severity: {}", incident.getId(), incident.getTitle(), incident.getSeverity());

        broadcastAfterCommit("INCIDENT_CREATED", incident);
    }

    private void broadcastAfterCommit(String type, Incident incident) {
        var payload = new IncidentNotification(incident.getId(), incident.getTitle(), incident.getSeverity(),
                incident.getStatus(), incident.getStartedAt(), incident.getAcknowledgedAt(), incident.getResolvedAt(),
                incident.getSummary(), incident.getRootCauseHypothesis(), incident.getAffectedServices(),
                incident.getCreatedAt(), incident.getUpdatedAt());
        CommitActions.afterCommit(() -> sseBroadcasterService.broadcast(type, payload.id(), payload));
    }

    private void updateIncident(Incident incident, Anomaly anomaly) {
        if (anomaly.getScore() >= 4.0 && incident.getSeverity() != Severity.CRITICAL) {
            auditService.record("system:correlation-engine", "SEVERITY_CHANGED", "Incident", incident.getId(),
                    incident.getSeverity() + " to CRITICAL after anomaly " + anomaly.getId());
            incident.setSeverity(Severity.CRITICAL);
        }
        incident.setUpdatedAt(Instant.now());
        incidentRepository.save(incident);
        broadcastAfterCommit("INCIDENT_UPDATED", incident);
    }

    public record IncidentNotification(String id, String title, Severity severity, IncidentStatus status,
            Instant startedAt, Instant acknowledgedAt, Instant resolvedAt, String summary,
            String rootCauseHypothesis, String affectedServices, Instant createdAt, Instant updatedAt) {}

    private String identity(String name) { return ServiceNames.identity(name); }

    private boolean namesContain(Set<String> names, String name) {
        return names != null && names.stream().filter(Objects::nonNull).map(this::identity).anyMatch(identity(name)::equals);
    }

    private Set<String> parseJsonList(String json) {
        return ServiceNames.decode(json, objectMapper);
    }

    private String toJsonString(Object obj) {
        try {
            return objectMapper.writeValueAsString(obj);
        } catch (Exception e) {
            throw new IllegalStateException("Cannot persist incident service membership", e);
        }
    }
}
