package io.sentineliq.domain.detector;

import io.sentineliq.domain.correlation.IncidentCorrelationEngine;
import io.sentineliq.domain.model.Anomaly;
import io.sentineliq.domain.model.EventEntity;
import io.sentineliq.domain.model.Severity;
import io.sentineliq.domain.repository.AnomalyRepository;
import io.sentineliq.infrastructure.sse.SseBroadcasterService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import io.sentineliq.application.pipeline.CommitActions;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ConcurrentLinkedDeque;

@Service
public class AnomalyDetectionEngine {

    private static final Logger log = LoggerFactory.getLogger(AnomalyDetectionEngine.class);

    private final AnomalyRepository anomalyRepository;
    private final IncidentCorrelationEngine correlationEngine;
    private final SseBroadcasterService sseBroadcasterService;

    @Value("${sentineliq.detector.version:v1.2.0-statistical}")
    private String detectorVersion;

    @Value("${sentineliq.detector.z-score-threshold:3.0}")
    private double zScoreThreshold;

    @Value("${sentineliq.detector.ewma-alpha:0.2}")
    private double ewmaAlpha;

    @Value("${sentineliq.detector.min-samples:10}")
    private int minSamples;

    @Value("${sentineliq.detector.cooldown-seconds:30}")
    private int cooldownSeconds;

    // In-memory sliding windows: service+metric -> sliding history of values
    private final Map<String, SlidingMetricTracker> metricTrackers = new ConcurrentHashMap<>();
    private final Map<String, Instant> lastAnomalyDeclared = new ConcurrentHashMap<>();

    private final Map<String, ServiceWindow> serviceWindows = new ConcurrentHashMap<>();

    public AnomalyDetectionEngine(
            AnomalyRepository anomalyRepository,
            @Lazy IncidentCorrelationEngine correlationEngine,
            SseBroadcasterService sseBroadcasterService) {
        this.anomalyRepository = anomalyRepository;
        this.correlationEngine = correlationEngine;
        this.sseBroadcasterService = sseBroadcasterService;
    }

    public void evaluateEvent(EventEntity event, Map<String, Object> attributes) {
        String service = event.getService();
        serviceWindows.computeIfAbsent(service, ignored -> new ServiceWindow())
                .evaluate(() -> observe(event, attributes, service));
    }

    // The JVM monitor only protects evaluation and the pending count. No lock is
    // handed off to Spring or held by the caller after this method returns.
    private static final class ServiceWindow {
        private Thread publisher;
        private int pending;

        synchronized void evaluate(Runnable observation) {
            while (pending > 0 && publisher != Thread.currentThread()) {
                try {
                    wait();
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("Interrupted waiting for metric publication", interrupted);
                }
            }
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                // Register first. A registration failure cannot strand a waiting service.
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCompletion(int status) { complete(); }
                });
                publisher = Thread.currentThread();
                pending++;
            }
            observation.run();
        }

        private synchronized void complete() {
            if (--pending == 0) {
                publisher = null;
                notifyAll();
            }
        }
    }

    private void observe(EventEntity event, Map<String, Object> attributes, String service) {
        Instant now = event.getOccurredAt() != null ? event.getOccurredAt() : Instant.now();

        // 1. Evaluate Latency Metric
        Double latency = extractLatency(attributes);
        if (latency != null) {
            evaluateMetric(service, "latency_ms", latency, now, event);
        }

        // 2. Evaluate Error Rate Metric
        double errorValue = (event.getSeverity() == Severity.ERROR || event.getSeverity() == Severity.CRITICAL) ? 1.0 : 0.0;
        evaluateMetric(service, "error_rate", errorValue, now, event);

        // 3. Evaluate Timeout Metric if applicable
        boolean timeout = isTimeout(event, attributes);
        if (timeout || (attributes != null && attributes.containsKey("httpStatus"))
                || "http_request".equals(event.getEventType()) || "downstream_call".equals(event.getEventType())) {
            evaluateMetric(service, "timeout_rate", timeout ? 1.0 : 0.0, now, event);
        }
    }

    private void evaluateMetric(String service, String metric, double value, Instant timestamp, EventEntity triggeringEvent) {
        String key = service + "::" + metric;
        // Publish the next window only after the event transaction commits.
        SlidingMetricTracker previous = metricTrackers.get(key);
        SlidingMetricTracker tracker = previous == null
                ? new SlidingMetricTracker(minSamples, ewmaAlpha) : new SlidingMetricTracker(previous);
        CommitActions.afterCommit(() -> metricTrackers.put(key, tracker));

        tracker.addObservation(value, timestamp);

        if (!tracker.isWarmedUp()) {
            return; // Warm-up period not yet satisfied
        }

        double mean = tracker.getMean();
        double stdDev = tracker.getStdDev();
        double score = tracker.calculateZScore(value);

        // For error_rate and timeout_rate, calculate proportion over window
        if ("error_rate".equals(metric)) {
            double ratePercent = tracker.getRateOverWindow() * 100.0;
            // Declare anomaly if error rate exceeds 15% or score > threshold
            if (ratePercent >= 15.0 || score >= zScoreThreshold) {
                checkAndTriggerAnomaly(service, metric, ratePercent, mean * 100.0, score, tracker.getWindowStart(), timestamp, triggeringEvent);
            }
        } else if ("timeout_rate".equals(metric)) {
            double timeoutRate = tracker.getRateOverWindow() * 100.0;
            if (timeoutRate >= 10.0 || score >= zScoreThreshold) {
                checkAndTriggerAnomaly(service, metric, timeoutRate, mean * 100.0, score, tracker.getWindowStart(), timestamp, triggeringEvent);
            }
        } else {
            // General z-score check for continuous metrics (latency)
            if (score >= zScoreThreshold && value > mean) {
                checkAndTriggerAnomaly(service, metric, value, mean, score, tracker.getWindowStart(), timestamp, triggeringEvent);
            }
        }
    }

    private void checkAndTriggerAnomaly(
            String service, String metric, double observed, double baseline, double score,
            Instant windowStart, Instant windowEnd, EventEntity triggeringEvent) {

        String cooldownKey = service + "::" + metric;
        Instant lastDeclared = lastAnomalyDeclared.get(cooldownKey);
        if (lastDeclared != null && lastDeclared.plusSeconds(cooldownSeconds).isAfter(Instant.now())) {
            // In cooldown period to suppress alert storm
            log.debug("Cooldown active for {}::{}, skipping alert declaration", service, metric);
            return;
        }

        // Declare Anomaly
        String anomalyId = "anom-" + UUID.randomUUID().toString().substring(0, 8);
        String thresholdConfig = String.format("{\"zScoreThreshold\":%.1f,\"minSamples\":%d,\"ewmaAlpha\":%.2f,\"cooldown\":%ds}",
                zScoreThreshold, minSamples, ewmaAlpha, cooldownSeconds);

        Anomaly anomaly = new Anomaly(
                anomalyId,
                service,
                metric,
                Math.round(observed * 100.0) / 100.0,
                Math.round(baseline * 100.0) / 100.0,
                Math.round(score * 100.0) / 100.0,
                detectorVersion,
                thresholdConfig,
                windowStart != null ? windowStart : windowEnd.minusSeconds(60),
                windowEnd
        );

        anomalyRepository.save(anomaly);
        CommitActions.afterCommit(() -> lastAnomalyDeclared.put(cooldownKey, Instant.now()));

        log.warn("ANOMALY DETECTED [{}]: service={}, metric={}, observed={}, baseline={}, z-score={}",
                anomalyId, service, metric, anomaly.getObserved(), anomaly.getBaseline(), anomaly.getScore());

        // Broadcast to SSE clients
        CommitActions.afterCommit(() -> sseBroadcasterService.broadcast("ANOMALY_DETECTED", anomaly.getId(), anomaly));

        // Correlate into Incident
        correlationEngine.correlateAnomaly(anomaly, triggeringEvent);
    }

    private Double extractLatency(Map<String, Object> attributes) {
        if (attributes == null) return null;
        Object val = attributes.get("latencyMs");
        if (val == null) val = attributes.get("latency_ms");
        if (val == null) val = attributes.get("durationMs");
        if (val == null) val = attributes.get("duration_ms");

        if (val instanceof Number) {
            return ((Number) val).doubleValue();
        } else if (val instanceof String) {
            try {
                return Double.parseDouble((String) val);
            } catch (NumberFormatException ignored) {}
        }
        return null;
    }

    private boolean isTimeout(EventEntity event, Map<String, Object> attributes) {
        if (event.getMessage() != null && event.getMessage().toLowerCase().contains("timeout")) {
            return true;
        }
        if (attributes != null) {
            Object status = attributes.get("httpStatus");
            if (status != null && (status.equals(504) || "504".equals(status.toString()))) {
                return true;
            }
            Object error = attributes.get("error");
            if (error != null && error.toString().toLowerCase().contains("timeout")) {
                return true;
            }
        }
        return false;
    }

    public static class SlidingMetricTracker {
        private final int minSamples;
        private final double ewmaAlpha;
        private final Deque<Observation> window = new ConcurrentLinkedDeque<>();
        private double ewma = Double.NaN;

        public SlidingMetricTracker(int minSamples, double ewmaAlpha) {
            this.minSamples = minSamples;
            this.ewmaAlpha = ewmaAlpha;
        }

        private SlidingMetricTracker(SlidingMetricTracker previous) {
            this(previous.minSamples, previous.ewmaAlpha);
            window.addAll(previous.window);
            ewma = previous.ewma;
        }

        public synchronized void addObservation(double value, Instant time) {
            window.addLast(new Observation(value, time));

            // Keep sliding window size to last 60 observations or 120s
            Instant cutoff = Instant.now().minusSeconds(120);
            while (window.size() > 100 || (!window.isEmpty() && window.peekFirst().time.isBefore(cutoff))) {
                window.pollFirst();
            }

            if (Double.isNaN(ewma)) {
                ewma = value;
            } else {
                ewma = (ewmaAlpha * value) + ((1.0 - ewmaAlpha) * ewma);
            }
        }

        public boolean isWarmedUp() {
            return window.size() >= minSamples;
        }

        public synchronized double getMean() {
            if (window.isEmpty()) return 0.0;
            double sum = 0.0;
            for (Observation obs : window) {
                sum += obs.value;
            }
            return sum / window.size();
        }

        public synchronized double getStdDev() {
            if (window.size() < 2) return 0.0;
            double mean = getMean();
            double varianceSum = 0.0;
            for (Observation obs : window) {
                varianceSum += Math.pow(obs.value - mean, 2);
            }
            return Math.sqrt(varianceSum / (window.size() - 1));
        }

        public synchronized double calculateZScore(double value) {
            double mean = getMean();
            double stdDev = getStdDev();
            if (stdDev < 0.001) {
                return Math.abs(value - mean) > 0.1 ? 3.5 : 0.0;
            }
            return Math.abs(value - mean) / stdDev;
        }

        public synchronized double getRateOverWindow() {
            if (window.isEmpty()) return 0.0;
            double errors = 0;
            for (Observation obs : window) {
                if (obs.value > 0.5) errors++;
            }
            return errors / window.size();
        }

        public Instant getWindowStart() {
            Observation first = window.peekFirst();
            return first != null ? first.time : Instant.now().minusSeconds(60);
        }
    }

    private static class Observation {
        final double value;
        final Instant time;

        Observation(double value, Instant time) {
            this.value = value;
            this.time = time;
        }
    }
}
