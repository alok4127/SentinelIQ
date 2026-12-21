package io.sentineliq.api.dto;

import io.sentineliq.domain.model.Severity;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.Map;

public class EventEnvelopeDto {

    @NotBlank(message = "eventId is required")
    @Size(max = 64)
    private String eventId;

    @NotBlank(message = "schemaVersion is required")
    @Size(max = 16)
    private String schemaVersion = "1.0";

    @NotNull(message = "occurredAt is required")
    private Instant occurredAt;

    private Instant receivedAt;

    @NotBlank(message = "source is required")
    @Size(max = 128)
    private String source;

    @NotBlank(message = "service is required")
    @Size(max = 128)
    private String service;

    @NotBlank(message = "environment is required")
    @Size(max = 64)
    private String environment = "production";

    @NotBlank(message = "eventType is required")
    @Size(max = 64)
    private String eventType;

    @NotNull(message = "severity is required")
    private Severity severity = Severity.INFO;

    @Size(max = 64)
    private String traceId;
    @Size(max = 64)
    private String requestId;
    @Size(max = 64)
    private String hostId;

    @NotBlank(message = "message is required")
    private String message;

    private Map<String, Object> attributes;

    // Apply field defaults for optional keys omitted by external producers.
    @com.fasterxml.jackson.annotation.JsonCreator
    public EventEnvelopeDto() {}

    public EventEnvelopeDto(String eventId, String schemaVersion, Instant occurredAt, Instant receivedAt,
                            String source, String service, String environment, String eventType,
                            Severity severity, String traceId, String requestId, String hostId,
                            String message, Map<String, Object> attributes) {
        this.eventId = eventId;
        this.schemaVersion = schemaVersion;
        this.occurredAt = occurredAt;
        this.receivedAt = receivedAt;
        this.source = source;
        this.service = service;
        this.environment = environment;
        this.eventType = eventType;
        this.severity = severity;
        this.traceId = traceId;
        this.requestId = requestId;
        this.hostId = hostId;
        this.message = message;
        this.attributes = attributes;
    }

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

    public Map<String, Object> getAttributes() { return attributes; }
    public void setAttributes(Map<String, Object> attributes) { this.attributes = attributes; }
}
