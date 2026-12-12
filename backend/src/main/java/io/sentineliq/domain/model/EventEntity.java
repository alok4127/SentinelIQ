package io.sentineliq.domain.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "events", indexes = {
    @Index(name = "idx_events_service", columnList = "service"),
    @Index(name = "idx_events_occurred_at", columnList = "occurred_at"),
    @Index(name = "idx_events_trace_id", columnList = "trace_id"),
    @Index(name = "idx_events_severity", columnList = "severity")
})
public class EventEntity {

    @Id
    @Column(name = "event_id", length = 64)
    private String eventId;

    @Column(name = "schema_version", length = 16, nullable = false)
    private String schemaVersion;

    @Column(name = "occurred_at", nullable = false)
    private Instant occurredAt;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    @Column(name = "source", length = 128, nullable = false)
    private String source;

    @Column(name = "service", length = 128, nullable = false)
    private String service;

    @Column(name = "environment", length = 64, nullable = false)
    private String environment;

    @Column(name = "event_type", length = 64, nullable = false)
    private String eventType;

    @Enumerated(EnumType.STRING)
    @Column(name = "severity", length = 32, nullable = false)
    private Severity severity;

    @Column(name = "trace_id", length = 64)
    private String traceId;

    @Column(name = "request_id", length = 64)
    private String requestId;

    @Column(name = "host_id", length = 64)
    private String hostId;

    @Column(name = "message", columnDefinition = "TEXT", nullable = false)
    private String message;

    @Column(name = "attributes", columnDefinition = "TEXT")
    private String attributes; // JSON string of attributes

    @Column(name = "normalized")
    private Boolean normalized = true;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt = Instant.now();

    public EventEntity() {}

    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }

    public String getSchemaVersion() { return schemaVersion; }
    public void setSchemaVersion(String schemaVersion) { this.schemaVersion = schemaVersion; }

    public Instant getOccurredAt() { return occurredAt; }
    public void setOccurredAt(Instant occurredAt) { this.occurredAt = occurredAt; }

    public Instant getReceivedAt() { return receivedAt; }
    public void setReceivedAt(Instant receivedAt) { this.receivedAt = receivedAt; }

    public String getSource() { return source; }
    public void setSource(String source) { this.source = source; }

    public String getService() { return service; }
    public void setService(String service) { this.service = service; }

    public String getEnvironment() { return environment; }
    public void setEnvironment(String environment) { this.environment = environment; }

    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }

    public Severity getSeverity() { return severity; }
    public void setSeverity(Severity severity) { this.severity = severity; }

    public String getTraceId() { return traceId; }
    public void setTraceId(String traceId) { this.traceId = traceId; }

    public String getRequestId() { return requestId; }
    public void setRequestId(String requestId) { this.requestId = requestId; }

    public String getHostId() { return hostId; }
    public void setHostId(String hostId) { this.hostId = hostId; }

    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }

    public String getAttributes() { return attributes; }
    public void setAttributes(String attributes) { this.attributes = attributes; }

    public Boolean getNormalized() { return normalized; }
    public void setNormalized(Boolean normalized) { this.normalized = normalized; }

    public Instant getCreatedAt() { return createdAt; }
    public void setCreatedAt(Instant createdAt) { this.createdAt = createdAt; }
}
