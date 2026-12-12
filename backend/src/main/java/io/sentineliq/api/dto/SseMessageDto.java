package io.sentineliq.api.dto;

import java.time.Instant;

public class SseMessageDto {
    private String eventId;
    private String type; // EVENT_INGESTED, ANOMALY_DETECTED, INCIDENT_CREATED, INCIDENT_UPDATED, HEARTBEAT
    private Instant timestamp;
    private Object payload;

    public SseMessageDto() {
        this.timestamp = Instant.now();
    }

    public SseMessageDto(String eventId, String type, Object payload) {
        this.eventId = eventId;
        this.type = type;
        this.timestamp = Instant.now();
        this.payload = payload;
    }

    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }

    public String getType() { return type; }
    public void setType(String type) { this.type = type; }

    public Instant getTimestamp() { return timestamp; }
    public void setTimestamp(Instant timestamp) { this.timestamp = timestamp; }

    public Object getPayload() { return payload; }
    public void setPayload(Object payload) { this.payload = payload; }
}
