package io.sentineliq;

import io.sentineliq.domain.correlation.IncidentCorrelationEngine;
import io.sentineliq.domain.detector.AnomalyDetectionEngine;
import io.sentineliq.domain.model.EventEntity;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.AnomalyRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionSynchronizationUtils;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.util.Map;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class AnomalyDetectionEngineTest {

    @Mock
    private AnomalyRepository anomalyRepository;

    @Mock
    private IncidentCorrelationEngine correlationEngine;

    @Mock
    private SseBroadcasterService sseBroadcasterService;

    private AnomalyDetectionEngine detector;

    @BeforeEach
    void setUp() {
        detector = new AnomalyDetectionEngine(anomalyRepository, correlationEngine, sseBroadcasterService);
        ReflectionTestUtils.setField(detector, "detectorVersion", "v1.2.0-statistical");
        ReflectionTestUtils.setField(detector, "zScoreThreshold", 3.0);
        ReflectionTestUtils.setField(detector, "ewmaAlpha", 0.2);
        ReflectionTestUtils.setField(detector, "minSamples", 10);
        ReflectionTestUtils.setField(detector, "cooldownSeconds", 30);
    }

    @Test
    void competingObservationsWaitForPublicationAndResumeAfterEveryOutcome() throws Exception {
        EventEntity event = new EventEntity();
        event.setService("checkout");
        event.setSeverity(Severity.INFO);
        EventEntity other = new EventEntity();
        other.setService("shipping");
        other.setSeverity(Severity.INFO);
        var executor = Executors.newFixedThreadPool(2);
        try {
            detector.evaluateEvent(event, Map.of());
            for (int outcome : new int[] { TransactionSynchronization.STATUS_COMMITTED,
                    TransactionSynchronization.STATUS_ROLLED_BACK, TransactionSynchronization.STATUS_UNKNOWN }) {
                TransactionSynchronizationManager.initSynchronization();
                try {
                    detector.evaluateEvent(event, Map.of());
                    detector.evaluateEvent(event, Map.of());
                    CountDownLatch started = new CountDownLatch(1);
                    var competing = executor.submit(() -> {
                        started.countDown();
                        detector.evaluateEvent(event, Map.of());
                    });
                    assertTrue(started.await(5, TimeUnit.SECONDS));
                    executor.submit(() -> detector.evaluateEvent(other, Map.of())).get(5, TimeUnit.SECONDS);
                    assertThrows(TimeoutException.class, () -> competing.get(100, TimeUnit.MILLISECONDS));
                    if (outcome == TransactionSynchronization.STATUS_COMMITTED) {
                        TransactionSynchronizationUtils.triggerAfterCommit();
                        assertFalse(competing.isDone());
                    }
                    // Completion need not run on the same thread that evaluated the event.
                    var callbacks = TransactionSynchronizationManager.getSynchronizations();
                    executor.submit(() -> TransactionSynchronizationUtils.invokeAfterCompletion(callbacks, outcome))
                            .get(5, TimeUnit.SECONDS);
                    competing.get(5, TimeUnit.SECONDS);
                } finally {
                    TransactionSynchronizationManager.clearSynchronization();
                }
            }
        } finally {
            executor.shutdownNow();
            assertTrue(executor.awaitTermination(5, TimeUnit.SECONDS));
        }
    }

    @Test
    void shouldWarmUpBeforeFlaggingAnomalies() {
        EventEntity normalEvent = new EventEntity();
        normalEvent.setService("payment-service");
        normalEvent.setSeverity(Severity.INFO);
        normalEvent.setOccurredAt(Instant.now());

        // Feed 5 samples (less than minSamples = 10)
        for (int i = 0; i < 5; i++) {
            detector.evaluateEvent(normalEvent, Map.of("latencyMs", 50.0));
        }

        verify(anomalyRepository, never()).save(any());
    }

    @Test
    void shouldDetectStatisticalAnomalyWhenZScoreSpikes() {
        EventEntity event = new EventEntity();
        event.setEventId("evt-spike");
        event.setService("payment-service");
        event.setSeverity(Severity.INFO);
        event.setOccurredAt(Instant.now());

        // Baseline: 12 events with normal ~50ms latency
        for (int i = 0; i < 12; i++) {
            detector.evaluateEvent(event, Map.of("latencyMs", 50.0 + (i % 3)));
        }

        // Spike: 3500ms latency!
        detector.evaluateEvent(event, Map.of("latencyMs", 3500.0));

        // Should detect anomaly and persist
        verify(anomalyRepository, atLeastOnce()).save(any());
        verify(sseBroadcasterService, atLeastOnce()).broadcast(eq("ANOMALY_DETECTED"), anyString(), any());
        verify(correlationEngine, atLeastOnce()).correlateAnomaly(any(), any());
    }

    @Test
    void sparseTimeoutsUseAllRequestsAsDenominator() {
        EventEntity event = new EventEntity();
        event.setService("sparse");
        event.setEventType("http_request");
        event.setOccurredAt(Instant.now());
        event.setSeverity(Severity.INFO);
        for (int i = 1; i <= 200; i++) {
            detector.evaluateEvent(event, Map.of("httpStatus", i % 20 == 0 ? 504 : 200));
        }
        // At the first timeout the z-score fires, but the observed rate is 1 / 20.
        verify(anomalyRepository).save(argThat(a -> "timeout_rate".equals(a.getMetric())
                && a.getObserved() == 5.0));
        verify(anomalyRepository, never()).save(argThat(a -> "timeout_rate".equals(a.getMetric())
                && a.getObserved() > 5.0));
    }
}
