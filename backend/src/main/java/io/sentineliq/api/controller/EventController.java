package io.sentineliq.api.controller;

import io.sentineliq.config.access.RequiresAccess;
import static io.sentineliq.config.access.RequiresAccess.Capability.*;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.api.dto.PageResponse;
import io.sentineliq.domain.model.EventEntity;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.EventRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.Map;

@RestController
@RequestMapping("/api/events")
public class EventController {

    private final EventRepository eventRepository;
    private final ObjectMapper objectMapper;

    public EventController(EventRepository eventRepository, ObjectMapper objectMapper) {
        this.eventRepository = eventRepository;
        this.objectMapper = objectMapper;
    }

    @RequiresAccess(READ)
    @GetMapping
    public ResponseEntity<PageResponse<EventEnvelopeDto>> getEvents(
            @RequestParam(required = false) String service,
            @RequestParam(required = false) Severity severity,
            @RequestParam(required = false) String eventType,
            @RequestParam(required = false) String search,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {

        if (size < 1) throw new org.springframework.web.server.ResponseStatusException(
                org.springframework.http.HttpStatus.BAD_REQUEST, "size must be positive");
        PageRequest pageRequest = PageRequest.of(Math.max(0, page), Math.min(size, 100), Sort.by(Sort.Direction.DESC, "occurredAt", "eventId"));
        String cleanSearch = (search != null && !search.isBlank()) ? search.trim() : null;
        String cleanEventType = (eventType != null && !eventType.isBlank()) ? eventType.trim().toLowerCase() : null;
        String cleanService = (service != null && !service.isBlank()) ? service.trim().toLowerCase() : null;

        Page<EventEnvelopeDto> results = eventRepository.findFiltered(cleanService, severity, cleanEventType, cleanSearch, from, to, pageRequest)
                .map(this::toDto);
        return ResponseEntity.ok(PageResponse.from(results));
    }

    @RequiresAccess(READ)
    @GetMapping("/{id}")
    public ResponseEntity<EventEnvelopeDto> getEventById(@PathVariable String id) {
        EventEntity entity = eventRepository.findById(id)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Event not found with ID: " + id));
        return ResponseEntity.ok(toDto(entity));
    }

    private EventEnvelopeDto toDto(EventEntity e) {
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
}
