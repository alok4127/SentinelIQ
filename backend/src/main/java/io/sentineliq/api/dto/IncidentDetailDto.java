package io.sentineliq.api.dto;

import io.sentineliq.application.service.IncidentIntelligence;
import io.sentineliq.domain.model.Anomaly;
import io.sentineliq.domain.model.AuditLog;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.Severity;
import java.time.Instant;
import java.util.List;

public class IncidentDetailDto {
    private String id;
    private String title;
    private Severity severity;
    private IncidentStatus status;
    private Instant startedAt;
    private Instant acknowledgedAt;
    private Instant resolvedAt;
    private String summary;
    private String rootCauseHypothesis;
    private List<String> affectedServices;
    private List<IncidentEvidenceDto> evidence;
    private List<AuditLog> auditTrail;
    private List<EventEnvelopeDto> relatedEvents;
    private List<Anomaly> relatedAnomalies;
    public List<Anomaly> getRelatedAnomalies() { return relatedAnomalies; }
    public void setRelatedAnomalies(List<Anomaly> value) { relatedAnomalies = value; }
    private IncidentIntelligence.Analysis analysis;
    public IncidentIntelligence.Analysis getAnalysis() { return analysis; }
    public void setAnalysis(IncidentIntelligence.Analysis value) { analysis = value; }
    private boolean moreEvidence;
    private boolean moreHistory;
    public boolean isMoreEvidence() { return moreEvidence; }
    public void setMoreEvidence(boolean value) { moreEvidence = value; }
    public boolean isMoreHistory() { return moreHistory; }
    public void setMoreHistory(boolean value) { moreHistory = value; }
    private Instant updatedAt;

    public IncidentDetailDto() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }

    public Severity getSeverity() { return severity; }
    public void setSeverity(Severity severity) { this.severity = severity; }

    public IncidentStatus getStatus() { return status; }
    public void setStatus(IncidentStatus status) { this.status = status; }

    public Instant getStartedAt() { return startedAt; }
    public void setStartedAt(Instant startedAt) { this.startedAt = startedAt; }

    public Instant getAcknowledgedAt() { return acknowledgedAt; }
    public void setAcknowledgedAt(Instant acknowledgedAt) { this.acknowledgedAt = acknowledgedAt; }

    public Instant getResolvedAt() { return resolvedAt; }
    public void setResolvedAt(Instant resolvedAt) { this.resolvedAt = resolvedAt; }

    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }

    public String getRootCauseHypothesis() { return rootCauseHypothesis; }
    public void setRootCauseHypothesis(String rootCauseHypothesis) { this.rootCauseHypothesis = rootCauseHypothesis; }

    public List<String> getAffectedServices() { return affectedServices; }
    public void setAffectedServices(List<String> affectedServices) { this.affectedServices = affectedServices; }

    public List<IncidentEvidenceDto> getEvidence() { return evidence; }
    public void setEvidence(List<IncidentEvidenceDto> evidence) { this.evidence = evidence; }

    public List<AuditLog> getAuditTrail() { return auditTrail; }
    public void setAuditTrail(List<AuditLog> auditTrail) { this.auditTrail = auditTrail; }

    public List<EventEnvelopeDto> getRelatedEvents() { return relatedEvents; }
    public void setRelatedEvents(List<EventEnvelopeDto> relatedEvents) { this.relatedEvents = relatedEvents; }

    public Instant getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(Instant updatedAt) { this.updatedAt = updatedAt; }
}
