package io.sentineliq;

import com.fasterxml.jackson.databind.ObjectMapper;
import io.sentineliq.application.service.AuditService;
import io.sentineliq.domain.correlation.IncidentCorrelationEngine;
import io.sentineliq.domain.model.*;
import io.sentineliq.domain.repository.IncidentEvidenceRepository;
import io.sentineliq.domain.repository.IncidentRepository;
import io.sentineliq.domain.repository.ServiceRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.Instant;
import java.util.List;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class IncidentCorrelationEngineTest {

    @Mock
    private IncidentRepository incidentRepository;

    @Mock
    private IncidentEvidenceRepository evidenceRepository;

    @Mock
    private ServiceRepository serviceRepository;

    @Mock
    private AuditService auditService;

    @Mock
    private SseBroadcasterService sseBroadcasterService;

    private IncidentCorrelationEngine correlationEngine;

    private IncidentRepository.ActiveIncident projection(Incident incident) {
        return new org.springframework.data.projection.SpelAwareProxyProjectionFactory()
                .createProjection(IncidentRepository.ActiveIncident.class, incident);
    }

    @BeforeEach
    void setUp() {
        correlationEngine = new IncidentCorrelationEngine(
                incidentRepository,
                evidenceRepository,
                serviceRepository,
                auditService,
                sseBroadcasterService,
                new ObjectMapper()
        );
        ReflectionTestUtils.setField(correlationEngine, "correlationWindowSeconds", 120);
        ReflectionTestUtils.setField(correlationEngine, "minEvidenceWeight", 0.60);
        ReflectionTestUtils.setField(correlationEngine, "dedupWindowSeconds", 300);
    }

    @Test
    void shouldCreateNewIncidentWhenNoActiveIncidentsExist() {
        when(incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED)).thenReturn(java.util.stream.Stream.empty());
        when(incidentRepository.save(any())).thenAnswer(invocation -> invocation.getArgument(0));

        Anomaly anomaly = new Anomaly(
                "anom-1", "payment-service", "latency_ms", 3500.0, 52.0, 4.2,
                "v1.2.0-statistical", "{}", Instant.now().minusSeconds(60), Instant.now()
        );

        EventEntity triggeringEvent = new EventEntity();
        triggeringEvent.setEventId("evt-trigger");
        triggeringEvent.setTraceId("trace-cascade-101");
        triggeringEvent.setService("payment-service");
        triggeringEvent.setSeverity(Severity.CRITICAL);

        correlationEngine.correlateAnomaly(anomaly, triggeringEvent);

        verify(incidentRepository, times(1)).save(any());
        verify(evidenceRepository, atLeastOnce()).save(any());
        verify(auditService, times(1)).record(anyString(), eq("CREATE_INCIDENT"), eq("Incident"), anyString(), anyString());
        verify(sseBroadcasterService, times(1)).broadcast(eq("INCIDENT_CREATED"), anyString(), any());
    }

    @Test
    void retainsSuppressedAnomalyAndIgnoresTextResemblingTraceEvidence() {
        Incident open = new Incident("i1", "failure", Severity.ERROR, IncidentStatus.OPEN,
                Instant.now(), "trace-PAY", "", "[\" Payments \"]");
        when(incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED)).thenReturn(java.util.stream.Stream.of(projection(open)));
        when(incidentRepository.lockForUpdate(open.getId())).thenReturn(java.util.Optional.of(open));
        EventEntity event = new EventEntity();
        event.setEventId("event"); event.setTraceId("trace-PAY");
        var anomaly = new Anomaly("a", "payments", "latency", 90d, 10d, 1d, "v", "{}", Instant.now(), Instant.now());
        correlationEngine.correlateAnomaly(anomaly, event);
        verify(evidenceRepository).save(argThat(e -> e.getIncident() == open && e.getType() == EvidenceType.SERVICE_MATCH
                && "event".equals(e.getEventId()) && "a".equals(e.getAnomalyId())));
        verify(sseBroadcasterService).broadcast(eq("INCIDENT_UPDATED"), eq(open.getId()), argThat(payload ->
                payload instanceof IncidentCorrelationEngine.IncidentNotification message &&
                message.id().equals(open.getId()) && message.affectedServices().contains("Payments")));
    }

    @Test
    void serviceSubstringAndSummaryTraceCannotJoinUnrelatedIncidents() {
        Incident unrelated = new Incident("i1", "failure", Severity.ERROR, IncidentStatus.OPEN,
                Instant.now(), "shared trace-x", "", "[\"prepayments\"]");
        when(incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED)).thenReturn(java.util.stream.Stream.of(projection(unrelated)));
        when(incidentRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        EventEntity event = new EventEntity(); event.setEventId("e"); event.setTraceId("trace-x"); event.setSeverity(Severity.ERROR);
        correlationEngine.correlateAnomaly(new Anomaly("a", "payments", "latency", 9d, 1d, 5d, "v", "{}", Instant.now(), Instant.now()), event);
        verify(sseBroadcasterService).broadcast(eq("INCIDENT_CREATED"), anyString(), any());
        verify(evidenceRepository, never()).save(argThat(e -> e.getIncident() == unrelated || e.getType() == EvidenceType.TRACE_MATCH));
    }

    @Test
    void exactConfiguredNeighborCanLinkButPrefixAloneCannot() {
        Incident incident = new Incident("i", "existing", Severity.ERROR, IncidentStatus.OPEN,
                Instant.now(), "", "", "[\"gateway\"]");
        ServiceEntity gateway = new ServiceEntity("g", "gateway", "prod", "1", "", "[\"Payments-v2\",\"NOTIFY\"]");
        when(incidentRepository.activeForCorrelation(IncidentStatus.RESOLVED))
                .thenAnswer(invocation -> java.util.stream.Stream.of(projection(incident)));
        when(incidentRepository.lockForUpdate(incident.getId())).thenReturn(java.util.Optional.of(incident));
        when(serviceRepository.findNeighborsOf(anyString())).thenReturn(List.of(gateway));
        when(incidentRepository.save(any())).thenAnswer(i -> i.getArgument(0));
        for (String name : List.of("payments", "notify")) {
            EventEntity event = new EventEntity();
            event.setEventId(name); event.setSeverity(Severity.ERROR);
            correlationEngine.correlateAnomaly(new Anomaly(name, name, "rate", 9d, 1d, 4d, "v", "{}", Instant.now(), Instant.now()), event);
        }
        verify(evidenceRepository, never()).save(argThat(e -> incident == e.getIncident() && "payments".equals(e.getAnomalyId())));
        verify(evidenceRepository).save(argThat(e -> incident == e.getIncident() && e.getType() == EvidenceType.DEPENDENCY_IMPACT));
    }
}
