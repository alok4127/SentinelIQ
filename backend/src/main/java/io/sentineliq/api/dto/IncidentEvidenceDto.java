package io.sentineliq.api.dto;

import io.sentineliq.domain.model.EvidenceType;
import java.time.Instant;

public class IncidentEvidenceDto {
    private String id;
    private String incidentId;
    private String eventId;
    private String anomalyId;
    private EvidenceType type;
    private Double weight;
    private String explanation;
    private Instant createdAt;

    public IncidentEvidenceDto() {}

    public IncidentEvidenceDto(String id, String incidentId, String eventId, String anomalyId,
                               EvidenceType type, Double weight, String explanation, Instant createdAt) {
        this.id = id;
        this.incidentId = incidentId;
        this.eventId = eventId;
        this.anomalyId = anomalyId;
        this.type = type;
        this.weight = weight;
        this.explanation = explanation;
        this.createdAt = createdAt;
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public String getIncidentId() { return incidentId; }
    public void setIncidentId(String incidentId) { this.incidentId = incidentId; }

    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }

    public String getAnomalyId() { return anomalyId; }
    public void setAnomalyId(String anomalyId) { this.anomalyId = anomalyId; }

    public EvidenceType getType() { return type; }
    public void setType(EvidenceType type) { this.type = type; }

    public Double getWeight() { return weight; }
    public void setWeight(Double weight) { this.weight = weight; }

    public String getExplanation() { return explanation; }
    public void setExplanation(String explanation) { this.explanation = explanation; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
