package io.sentineliq.application.service;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.api.dto.IncidentDetailDto;
import io.sentineliq.api.dto.IncidentEvidenceDto;
import io.sentineliq.api.dto.IncidentResponseDto;
import io.sentineliq.application.pipeline.CommitActions;
import io.sentineliq.domain.model.*;
import io.sentineliq.domain.repository.EventRepository;
import io.sentineliq.domain.repository.IncidentEvidenceRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import java.time.Instant;
import java.util.*;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

@Service
public class IncidentLifecycleService {

    private static final Logger log = LoggerFactory.getLogger(IncidentLifecycleService.class);

    private final IncidentRepository incidentRepository;
    private final IncidentEvidenceRepository evidenceRepository;
    private final EventRepository eventRepository;
    private final AuditService auditService;
    private final SseBroadcasterService sseBroadcasterService;
    private final ObjectMapper objectMapper;
    private final IncidentIntelligence intelligence;

    public IncidentLifecycleService(
            IncidentRepository incidentRepository,
            IncidentEvidenceRepository evidenceRepository,
            EventRepository eventRepository,
            AuditService auditService,
            SseBroadcasterService sseBroadcasterService,
            ObjectMapper objectMapper, IncidentIntelligence intelligence) {
        this.intelligence = intelligence;
        this.incidentRepository = incidentRepository;
        this.evidenceRepository = evidenceRepository;
        this.eventRepository = eventRepository;
        this.auditService = auditService;
        this.sseBroadcasterService = sseBroadcasterService;
        this.objectMapper = objectMapper;
    }

    @Transactional(readOnly = true)
    public Page<IncidentResponseDto> getIncidents(IncidentStatus status, Severity severity, Pageable pageable) {
        return getIncidents(status, severity, null, null, null, pageable);
    }

    @Transactional(readOnly = true)
    public Page<IncidentResponseDto> getIncidents(IncidentStatus status, Severity severity, String service, Instant from, Instant to, Pageable pageable) {
        return getIncidents(status, severity, service, from, to, pageable, false, null);
    }

    @Transactional(readOnly = true)
    public Page<IncidentResponseDto> getIncidents(IncidentStatus status, Severity severity, String service,
            Instant from, Instant to, Pageable pageable, boolean active, String search) {
        Page<Incident> result = incidentRepository.findFiltered(status, severity, service, from, to, pageable, active, search);
        var counts = new HashMap<String, Long>();
        if (result.hasContent()) evidenceRepository.countsForIncidents(result.getContent().stream().map(Incident::getId).toList())
                .forEach(row -> counts.put(row.getId(), row.getTotal()));
        return result.map(i -> toResponseDto(i, counts.getOrDefault(i.getId(), 0L)));
    }

    @Transactional(readOnly = true)
    public IncidentDetailDto getIncidentDetail(String id) {
        return getIncidentDetail(id, 0, 0);
    }

    @Transactional(readOnly = true)
    public IncidentDetailDto getIncidentDetail(String id, int evidencePage, int historyPage) {
        if (Math.min(evidencePage, historyPage) < 0 || Math.max(evidencePage, historyPage) > Integer.MAX_VALUE / 100) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Invalid page");
        }
        Incident incident = incidentRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found with ID: " + id));

        IncidentDetailDto dto = new IncidentDetailDto();
        dto.setId(incident.getId());
        dto.setTitle(incident.getTitle());
        dto.setSeverity(incident.getSeverity());
        dto.setStatus(incident.getStatus());
        dto.setStartedAt(incident.getStartedAt());
        dto.setAcknowledgedAt(incident.getAcknowledgedAt());
        dto.setResolvedAt(incident.getResolvedAt());
        dto.setSummary(incident.getSummary());
        dto.setRootCauseHypothesis(incident.getRootCauseHypothesis());
        dto.setAffectedServices(parseJsonList(incident.getAffectedServices()));
        dto.setUpdatedAt(incident.getUpdatedAt());

        // Attach Evidence
        var evidence = evidenceRepository.findByIncidentIdOrderByCreatedAtDescIdAsc(id, PageRequest.of(evidencePage, 100));
        var evidenceList = evidence.getContent();
        dto.setMoreEvidence(evidence.hasNext());
        dto.setAnalysis(intelligence.analyze(id));
        dto.setEvidence(evidenceList.stream().map(e -> new IncidentEvidenceDto(
                e.getId(), e.getIncident().getId(), e.getEventId(), e.getAnomalyId(),
                e.getType(), e.getWeight(), e.getExplanation(), e.getCreatedAt()
        )).collect(Collectors.toList()));

        // Attach Audit Trail
        var history = auditService.getHistoryForEntity("Incident", id, PageRequest.of(historyPage, 100));
        dto.setAuditTrail(history.getContent());
        dto.setMoreHistory(history.hasNext());

        Set<String> eventIds = new HashSet<>();
        Set<String> anomalyIds = new HashSet<>();
        for (var row : evidenceList) {
            if (row.getEventId() != null) eventIds.add(row.getEventId());
            if (row.getAnomalyId() != null) anomalyIds.add(row.getAnomalyId());
        }
        dto.setRelatedEvents(eventIds.isEmpty() ? List.of() : eventRepository.findAllById(eventIds).stream()
                .sorted(Comparator.comparing(EventEntity::getOccurredAt).thenComparing(EventEntity::getEventId))
                .map(this::toEventDto).toList());
        dto.setRelatedAnomalies(anomalyIds.isEmpty() ? List.of() : evidenceRepository.linkedAnomalies(anomalyIds));

        return dto;
    }

    @Transactional
    public IncidentDetailDto acknowledgeIncident(String id, String actor) {
        incidentRepository.lockCorrelationDecision();
        Incident incident = incidentRepository.lockForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found with ID: " + id));

        if (incident.getStatus() == IncidentStatus.RESOLVED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot acknowledge an already resolved incident. Reopen it first.");
        }

        String user = (actor != null && !actor.isBlank()) ? actor.trim() : "unauthenticated";
        IncidentStatus previousStatus = incident.getStatus();
        if (previousStatus == IncidentStatus.ACKNOWLEDGED ||
                (previousStatus == IncidentStatus.INVESTIGATING && incident.getAcknowledgedAt() != null)) {
            return getIncidentDetail(id);
        }
        if (previousStatus == IncidentStatus.OPEN) incident.setStatus(IncidentStatus.ACKNOWLEDGED);
        if (incident.getAcknowledgedAt() == null) incident.setAcknowledgedAt(Instant.now());
        incident.setUpdatedAt(Instant.now());
        incidentRepository.save(incident);

        auditService.record(user, "ACKNOWLEDGE_INCIDENT", "Incident", id,
                "Status transitioned from " + previousStatus + " to " + incident.getStatus() + " by " + user);

        notifyAfterCommit("INCIDENT_ACKNOWLEDGED", incident);
        log.info("Incident {} ACKNOWLEDGED", id.replaceAll("[\\r\\n]", "_"));

        return getIncidentDetail(id);
    }

    @Transactional
    public IncidentDetailDto investigateIncident(String id, String actor) {
        incidentRepository.lockCorrelationDecision();
        Incident incident = incidentRepository.lockForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found with ID: " + id));

        if (incident.getStatus() == IncidentStatus.RESOLVED) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Cannot investigate an already resolved incident. Reopen it first.");
        }

        String user = (actor != null && !actor.isBlank()) ? actor.trim() : "unauthenticated";
        IncidentStatus previousStatus = incident.getStatus();
        if (previousStatus == IncidentStatus.INVESTIGATING) return getIncidentDetail(id);
        incident.setStatus(IncidentStatus.INVESTIGATING);
        incident.setUpdatedAt(Instant.now());
        incidentRepository.save(incident);

        auditService.record(user, "INVESTIGATE_INCIDENT", "Incident", id,
                "Status transitioned from " + previousStatus + " to INVESTIGATING by " + user);

        notifyAfterCommit("INCIDENT_INVESTIGATING", incident);
        log.info("Incident {} marked as INVESTIGATING", id.replaceAll("[\\r\\n]", "_"));

        return getIncidentDetail(id);
    }

    @Transactional
    public IncidentDetailDto resolveIncident(String id, String actor) {
        incidentRepository.lockCorrelationDecision();
        Incident incident = incidentRepository.lockForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found with ID: " + id));

        if (incident.getStatus() == IncidentStatus.RESOLVED) {
            return getIncidentDetail(id);
        }

        String user = (actor != null && !actor.isBlank()) ? actor.trim() : "unauthenticated";
        IncidentStatus previousStatus = incident.getStatus();
        incident.setStatus(IncidentStatus.RESOLVED);
        incident.setResolvedAt(Instant.now());
        incident.setUpdatedAt(Instant.now());
        incidentRepository.save(incident);

        auditService.record(user, "RESOLVE_INCIDENT", "Incident", id,
                "Status transitioned from " + previousStatus + " to RESOLVED by " + user);

        notifyAfterCommit("INCIDENT_RESOLVED", incident);
        log.info("Incident {} RESOLVED", id.replaceAll("[\\r\\n]", "_"));

        return getIncidentDetail(id);
    }

    @Transactional
    public IncidentDetailDto reopenIncident(String id, String actor) {
        incidentRepository.lockCorrelationDecision();
        Incident incident = incidentRepository.lockForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found with ID: " + id));

        if (incident.getStatus() != IncidentStatus.RESOLVED) {
            return getIncidentDetail(id);
        }

        String user = (actor != null && !actor.isBlank()) ? actor.trim() : "unauthenticated";
        incident.setStatus(IncidentStatus.OPEN);
        incident.setResolvedAt(null);
        incident.setUpdatedAt(Instant.now());
        incidentRepository.save(incident);

        auditService.record(user, "REOPEN_INCIDENT", "Incident", id,
                "Incident reopened by " + user + ". Status transitioned from RESOLVED to OPEN");

        notifyAfterCommit("INCIDENT_REOPENED", incident);
        log.info("Incident {} REOPENED", id.replaceAll("[\\r\\n]", "_"));

        return getIncidentDetail(id);
    }

    public enum NoteType { EVIDENCE_REVIEW, HYPOTHESIS, RESOLUTION_SUMMARY, POST_INCIDENT_REVIEW }

    @Transactional
    public IncidentDetailDto addNote(String id, NoteType type, String text, String actor) {
        if (type == null || text == null || text.isBlank() || text.length() > 2000) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Choose a note type and enter 1 to 2000 characters");
        }
        incidentRepository.lockCorrelationDecision();
        Incident incident = incidentRepository.lockForUpdate(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Incident not found"));
        if (type == NoteType.POST_INCIDENT_REVIEW && incident.getStatus() != IncidentStatus.RESOLVED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Post-incident reviews require a resolved incident");
        }
        auditService.record(actor, "NOTE_" + type.name(), "Incident", id, text.strip());
        incident.setUpdatedAt(Instant.now());
        notifyAfterCommit("INCIDENT_UPDATED", incident);
        return getIncidentDetail(id);
    }

    private void notifyAfterCommit(String type, Incident incident) {
        IncidentResponseDto payload = toResponseDto(incident);
        CommitActions.afterCommit(() -> sseBroadcasterService.broadcast(type, incident.getId(), payload));
    }

    public IncidentResponseDto toResponseDto(Incident incident) {
        return toResponseDto(incident, evidenceRepository.countByIncidentId(incident.getId()));
    }

    private IncidentResponseDto toResponseDto(Incident incident, long evidenceCount) {
        IncidentResponseDto dto = new IncidentResponseDto();
        dto.setId(incident.getId());
        dto.setTitle(incident.getTitle());
        dto.setSeverity(incident.getSeverity());
        dto.setStatus(incident.getStatus());
        dto.setStartedAt(incident.getStartedAt());
        dto.setAcknowledgedAt(incident.getAcknowledgedAt());
        dto.setResolvedAt(incident.getResolvedAt());
        dto.setSummary(incident.getSummary());
        dto.setRootCauseHypothesis(incident.getRootCauseHypothesis());
        dto.setAffectedServices(parseJsonList(incident.getAffectedServices()));
        dto.setEvidenceCount(Math.toIntExact(evidenceCount));
        dto.setUpdatedAt(incident.getUpdatedAt());
        return dto;
    }

    private EventEnvelopeDto toEventDto(EventEntity e) {
        Map<String, Object> attrs = null;
        if (e.getAttributes() != null) {
            try {
                attrs = objectMapper.readValue(e.getAttributes(), new TypeReference<Map<String, Object>>() {});
            } catch (Exception ignored) {}
        }
        return new EventEnvelopeDto(
                e.getEventId(), e.getSchemaVersion(), e.getOccurredAt(), e.getReceivedAt(),
                e.getSource(), e.getService(), e.getEnvironment(), e.getEventType(),
                e.getSeverity(), e.getTraceId(), e.getRequestId(), e.getHostId(),
                e.getMessage(), attrs
        );
    }

    private List<String> parseJsonList(String json) {
        return List.copyOf(ServiceNames.decode(json, objectMapper));
    }
}
