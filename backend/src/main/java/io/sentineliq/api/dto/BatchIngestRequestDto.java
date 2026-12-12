package io.sentineliq.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import java.util.List;

public class BatchIngestRequestDto {

    @NotEmpty(message = "Events list must not be empty")
    @Valid
    private List<EventEnvelopeDto> events;

    public BatchIngestRequestDto() {}

    public BatchIngestRequestDto(List<EventEnvelopeDto> events) {
        this.events = events;
    }

    public List<EventEnvelopeDto> getEvents() { return events; }
    public void setEvents(List<EventEnvelopeDto> events) { this.events = events; }
}
