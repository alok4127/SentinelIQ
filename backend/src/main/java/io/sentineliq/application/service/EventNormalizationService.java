package io.sentineliq.application.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.application.pipeline.CommitActions;
import io.sentineliq.domain.detector.AnomalyDetectionEngine;
import io.sentineliq.domain.model.*;
import io.sentineliq.domain.repository.EventRepository;
import io.sentineliq.domain.repository.ProcessingRecordRepository;
import io.sentineliq.domain.repository.ServiceRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EventNormalizationService {

    private static final Logger log = LoggerFactory.getLogger(EventNormalizationService.class);

    private final EventRepository eventRepository;
    private final ServiceRepository serviceRepository;
    private final ProcessingRecordRepository processingRecordRepository;
    private final AnomalyDetectionEngine anomalyDetectionEngine;
    private final ObjectMapper objectMapper;
    private final SseBroadcasterService stream;

    public EventNormalizationService(
            EventRepository eventRepository,
            ServiceRepository serviceRepository,
            ProcessingRecordRepository processingRecordRepository,
            @Lazy AnomalyDetectionEngine anomalyDetectionEngine,
            ObjectMapper objectMapper,
            SseBroadcasterService stream) {
        this.eventRepository = eventRepository;
        this.serviceRepository = serviceRepository;
        this.processingRecordRepository = processingRecordRepository;
        this.anomalyDetectionEngine = anomalyDetectionEngine;
        this.objectMapper = objectMapper;
        this.stream = stream;
    }

    @Transactional
    public void normalizeAndProcess(EventEnvelopeDto dto) {
        String eventId = dto.getEventId();

        // Check if already normalized (Idempotency)
        if (!processingRecordRepository.claimStage(eventId, ProcessingStage.NORMALIZED)) {
            log.debug("Event {} already normalized, skipping", eventId);
            return;
        }

        try {
            // Auto-register service in catalog if unknown
            ensureServiceExists(dto.getService(), dto.getEnvironment());

            // Create and persist EventEntity
            EventEntity entity = new EventEntity();
            entity.setEventId(eventId);
            entity.setSchemaVersion(dto.getSchemaVersion() != null ? dto.getSchemaVersion() : "1.0");
            entity.setOccurredAt(dto.getOccurredAt());
            entity.setReceivedAt(dto.getReceivedAt() != null ? dto.getReceivedAt() : Instant.now());
            entity.setSource(dto.getSource().trim().toLowerCase(Locale.ROOT));
            entity.setService(ServiceNames.identity(dto.getService()));
            entity.setEnvironment(dto.getEnvironment().trim().toLowerCase(Locale.ROOT));
            entity.setEventType(dto.getEventType().trim().toLowerCase(Locale.ROOT));
            entity.setSeverity(dto.getSeverity() != null ? dto.getSeverity() : Severity.INFO);
            entity.setTraceId(dto.getTraceId());
            entity.setRequestId(dto.getRequestId());
            entity.setHostId(dto.getHostId());
            entity.setMessage(dto.getMessage().trim());
            entity.setNormalized(true);

            if (dto.getAttributes() != null && !dto.getAttributes().isEmpty()) {
                entity.setAttributes(objectMapper.writeValueAsString(dto.getAttributes()));
            }

            eventRepository.save(entity);

            // Forward to Anomaly Detection Engine
            anomalyDetectionEngine.evaluateEvent(entity, dto.getAttributes());
            var notification = Map.of("service", entity.getService(), "source", entity.getSource(),
                    "eventType", entity.getEventType());
            CommitActions.afterCommit(() -> stream.broadcast("EVENT_NORMALIZED", eventId, notification));

        } catch (JsonProcessingException e) {
            throw new IllegalArgumentException("Cannot serialize attributes for " + eventId, e);
        }
    }

    private void ensureServiceExists(String serviceName, String environment) {
        String cleanName = ServiceNames.identity(serviceName);
        if (serviceRepository.existsByName(cleanName)) return;
        String id = cleanName.length() <= 60 ? "srv-" + cleanName : "srv-" + UUID.randomUUID();
        String env = environment != null ? environment : "production";
        int inserted = serviceRepository.registerDiscovered(id, cleanName, env);
        if (inserted == 0 && !serviceRepository.existsByName(cleanName)) {
            // The preferred ID belongs to a different catalog entry. Keep that entry intact.
            inserted = serviceRepository.registerDiscovered("srv-" + UUID.randomUUID(), cleanName, env);
            if (inserted == 0 && !serviceRepository.existsByName(cleanName)) {
                throw new IllegalStateException("Unable to register discovered service");
            }
        }
        if (inserted == 1) log.info("Auto-registered discovered service: {}", cleanName);
    }
}
