package io.sentineliq.domain.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "incident_evidence", indexes = {
    @Index(name = "idx_evidence_incident", columnList = "incident_id")
})
public class IncidentEvidence {

    @Id
    @Column(name = "id", length = 64)
    private String id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "incident_id", nullable = false)
    @JsonIgnore
    private Incident incident;

    @Column(name = "event_id", length = 64)
    private String eventId;

    @Column(name = "anomaly_id", length = 64)
    private String anomalyId;

    @Enumerated(EnumType.STRING)
    @Column(name = "type", length = 64, nullable = false)
    private EvidenceType type;

    @Column(name = "weight", nullable = false)
    private Double weight;

    @Column(name = "explanation", columnDefinition = "TEXT", nullable = false)
    private String explanation;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public IncidentEvidence() {}

    public IncidentEvidence(String id, Incident incident, String eventId, String anomalyId,
                            EvidenceType type, Double weight, String explanation) {
        this.id = id;
        this.incident = incident;
        this.eventId = eventId;
        this.anomalyId = anomalyId;
        this.type = type;
        this.weight = weight;
        this.explanation = explanation;
        this.createdAt = Instant.now();
    }

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }

    public Incident getIncident() { return incident; }
    public void setIncident(Incident incident) { this.incident = incident; }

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
