package io.sentineliq;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.api.dto.IncidentDetailDto;
import io.sentineliq.application.service.AuditService;
import io.sentineliq.application.service.IncidentLifecycleService;
import io.sentineliq.domain.model.Incident;
import io.sentineliq.domain.model.IncidentStatus;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.EventRepository;
import io.sentineliq.domain.repository.IncidentEvidenceRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.time.Instant;
import java.util.Collections;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class IncidentLifecycleServiceTest {

    @Mock
    private IncidentRepository incidentRepository;

    @Mock
    private IncidentEvidenceRepository evidenceRepository;

    @Mock
    private EventRepository eventRepository;

    @Mock
    private AuditService auditService;

    @Mock
    private SseBroadcasterService sseBroadcasterService;

    private IncidentLifecycleService lifecycleService;

    @BeforeEach
    void setUp() {
        lifecycleService = new IncidentLifecycleService(
                incidentRepository,
                evidenceRepository,
                eventRepository,
                auditService,
                sseBroadcasterService,
                new ObjectMapper(), mock(io.sentineliq.application.service.IncidentIntelligence.class)
        );
    }

    @Test
    void shouldTransitionOpenToAcknowledgedAndResolved() {
        Incident incident = new Incident(
                "inc-test", "Payment Gateway Cascade", Severity.CRITICAL, IncidentStatus.OPEN,
                Instant.now(), "Summary", "Root Cause", "[\"payment-service\"]"
        );

        when(incidentRepository.findById("inc-test")).thenReturn(Optional.of(incident));
        when(incidentRepository.lockForUpdate("inc-test")).thenReturn(Optional.of(incident));
        when(evidenceRepository.findByIncidentIdOrderByCreatedAtDescIdAsc(eq("inc-test"), any()))
                .thenReturn(new org.springframework.data.domain.SliceImpl<>(Collections.emptyList()));
        when(auditService.getHistoryForEntity(eq("Incident"), eq("inc-test"), any()))
                .thenReturn(new org.springframework.data.domain.SliceImpl<>(Collections.emptyList()));

        // 1. Acknowledge
        IncidentDetailDto acked = lifecycleService.acknowledgeIncident("inc-test", "sre-lead");
        assertEquals(IncidentStatus.ACKNOWLEDGED, acked.getStatus());
        verify(auditService, times(1)).record(eq("sre-lead"), eq("ACKNOWLEDGE_INCIDENT"), eq("Incident"), eq("inc-test"), anyString());
        verify(sseBroadcasterService, times(1)).broadcast(eq("INCIDENT_ACKNOWLEDGED"), eq("inc-test"), any());

        assertEquals(acked.getAcknowledgedAt(), lifecycleService.acknowledgeIncident("inc-test", "other").getAcknowledgedAt());
        verify(auditService, times(1)).record(anyString(), eq("ACKNOWLEDGE_INCIDENT"), anyString(), anyString(), anyString());
        assertThrows(org.springframework.web.server.ResponseStatusException.class, () ->
                lifecycleService.addNote("inc-test", IncidentLifecycleService.NoteType.POST_INCIDENT_REVIEW, "review", "unauthenticated"));
        // 2. Resolve
        IncidentDetailDto resolved = lifecycleService.resolveIncident("inc-test", "sre-lead");
        assertEquals(IncidentStatus.RESOLVED, resolved.getStatus());
        verify(auditService, times(1)).record(eq("sre-lead"), eq("RESOLVE_INCIDENT"), eq("Incident"), eq("inc-test"), anyString());
        verify(sseBroadcasterService, times(1)).broadcast(eq("INCIDENT_RESOLVED"), eq("inc-test"), any());
    }
}
