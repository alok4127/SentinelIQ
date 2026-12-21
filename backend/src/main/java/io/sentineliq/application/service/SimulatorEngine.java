package io.sentineliq.application.service;

import io.sentineliq.api.dto.BatchIngestRequestDto;
import io.sentineliq.api.dto.EventEnvelopeDto;
import io.sentineliq.domain.model.Severity;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

@Service
public class SimulatorEngine {

    private static final Logger log = LoggerFactory.getLogger(SimulatorEngine.class);
    private static final String[] CHECKOUT_PATH = {"payment-service", "order-service", "api-gateway"};
    private static final int CASCADE_BASELINE_EVENTS = 12 * CHECKOUT_PATH.length;

    private final EventIngestionService ingestionService;
    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor();
    private ScheduledFuture<?> simulationTask;

    private final AtomicBoolean running = new AtomicBoolean(false);
    private final AtomicLong eventsEmitted = new AtomicLong(0);
    private final AtomicInteger remainingSeconds = new AtomicInteger(0);
    private String currentScenario = "IDLE";
    private int currentRate = 10;
    private int currentDuration;
    private int baselineEvents;
    private String checkoutRunId;
    private final Random random = new Random();

    public SimulatorEngine(@Lazy EventIngestionService ingestionService) {
        this.ingestionService = ingestionService;
    }

    public synchronized Map<String, Object> startSimulation(String scenario, Integer rate, Integer durationSeconds) {
        if (running.get()) {
            stopSimulation();
        }

        currentScenario = scenario != null ? scenario.toUpperCase() : "NORMAL";
        currentRate = rate != null && rate > 0 ? Math.min(rate, 50) : 10;
        currentDuration = durationSeconds != null && durationSeconds > 0 ? durationSeconds : 60;
        baselineEvents = "CASCADING_FAILURE".equals(currentScenario)
                && (long) currentDuration * currentRate > CASCADE_BASELINE_EVENTS ? CASCADE_BASELINE_EVENTS : 0;
        checkoutRunId = UUID.randomUUID().toString();
        remainingSeconds.set(currentDuration);
        eventsEmitted.set(0);
        running.set(true);

        log.info("Starting simulator: scenario={}, rate={} eps, duration={}s", currentScenario.replaceAll("[\\r\\n]", "_"), currentRate, currentDuration);

        simulationTask = scheduler.scheduleAtFixedRate(this::tick, 0, 1, TimeUnit.SECONDS);

        return getStatus();
    }

    public synchronized Map<String, Object> stopSimulation() {
        if (simulationTask != null && !simulationTask.isDone()) {
            simulationTask.cancel(false);
        }
        running.set(false);
        log.info("Simulator stopped. Total events emitted: {}", eventsEmitted.get());
        return getStatus();
    }

    @jakarta.annotation.PreDestroy
    public synchronized void shutdown() {
        stopSimulation();
        scheduler.shutdown();
    }

    public synchronized Map<String, Object> getStatus() {
        return Map.of(
                "running", running.get(),
                "scenario", currentScenario,
                "currentRate", currentRate,
                "durationSeconds", currentDuration,
                "phase", !running.get() ? "IDLE" : !"CASCADING_FAILURE".equals(currentScenario) ? "TRAFFIC"
                        : eventsEmitted.get() < baselineEvents ? "BASELINE" : "FAILURE",
                "remainingSeconds", Math.max(0, remainingSeconds.get()),
                "eventsEmitted", eventsEmitted.get()
        );
    }

    private synchronized void tick() {
        if (!running.get()) return;

        int secondsLeft = remainingSeconds.get();
        if (secondsLeft <= 0) {
            stopSimulation();
            return;
        }

        try {
            List<EventEnvelopeDto> batch = new ArrayList<>();
            int count = currentRate;

            for (int i = 0; i < count; i++) {
                batch.add(generateEventForScenario(currentScenario, secondsLeft, eventsEmitted.get() + i));
            }

            ingestionService.ingestBatch(new BatchIngestRequestDto(batch));
            eventsEmitted.addAndGet(batch.size());

        } catch (Exception e) {
            log.error("Simulator tick failed exception={}", e.getClass().getSimpleName());
        } finally {
            remainingSeconds.decrementAndGet();
        }
    }

    private EventEnvelopeDto generateEventForScenario(String scenario, int secondsLeft, long eventNumber) {
        if ("CASCADING_FAILURE".equals(scenario)) return generateCheckoutEvent(eventNumber);
        String traceId = "tr-" + UUID.randomUUID().toString().substring(0, 8);
        String requestId = "req-" + UUID.randomUUID().toString().substring(0, 8);

        switch (scenario) {
            case "GRADUAL_DEGRADATION":
                return generateDegradationEvent(secondsLeft, traceId, requestId);
            case "NORMAL":
            default:
                return generateNormalEvent(traceId, requestId);
        }
    }

    private EventEnvelopeDto generateNormalEvent(String traceId, String requestId) {
        String[] services = {"api-gateway", "auth-service", "order-service", "payment-service", "inventory-service", "notification-service"};
        String service = services[random.nextInt(services.length)];
        double latency = 20.0 + random.nextDouble() * 55.0;

        Map<String, Object> attrs = Map.of(
                "httpStatus", 200,
                "latencyMs", Math.round(latency * 10.0) / 10.0,
                "endpoint", "/v1/api/" + service
        );

        return new EventEnvelopeDto(
                "evt-" + UUID.randomUUID(),
                "1.0",
                Instant.now(),
                null,
                service + "-pod-" + (random.nextInt(3) + 1),
                service,
                "production",
                "http_request",
                Severity.INFO,
                traceId,
                requestId,
                "ip-10-0-1-" + random.nextInt(250),
                "Processed request successfully in " + Math.round(latency) + "ms",
                attrs
        );
    }

    private EventEnvelopeDto generateDegradationEvent(int secondsLeft, String traceId, String requestId) {
        // As secondsLeft counts down, degradation intensifies in payment-service
        boolean degrade = random.nextDouble() < 0.70;
        String service = degrade ? "payment-service" : (random.nextBoolean() ? "order-service" : "api-gateway");

        double latency;
        Severity severity;
        String message;
        int httpStatus;

        if (degrade) {
            double progress = (currentDuration - secondsLeft) / (double) Math.max(1, currentDuration - 1);
            latency = 70.0 + progress * 1500.0 + random.nextDouble() * 150.0;
            if (latency > 1000.0) {
                severity = Severity.ERROR;
                message = "Upstream connection pool exhaustion: query latency " + Math.round(latency) + "ms";
                httpStatus = 504;
            } else {
                severity = Severity.WARN;
                message = "High latency detected during transaction checkout: " + Math.round(latency) + "ms";
                httpStatus = 200;
            }
        } else {
            latency = 30.0 + random.nextDouble() * 40.0;
            severity = Severity.INFO;
            message = "Request completed in " + Math.round(latency) + "ms";
            httpStatus = 200;
        }

        Map<String, Object> attrs = Map.of(
                "httpStatus", httpStatus,
                "latencyMs", Math.round(latency * 10.0) / 10.0,
                "endpoint", "/v1/payment/charge"
        );

        return new EventEnvelopeDto(
                "evt-" + UUID.randomUUID(),
                "1.0",
                Instant.now(),
                null,
                service + "-pod-degraded",
                service,
                "production",
                "downstream_call",
                severity,
                traceId,
                requestId,
                "ip-10-0-1-88",
                message,
                attrs
        );
    }

    private EventEnvelopeDto generateCheckoutEvent(long eventNumber) {
        int hop = (int) (eventNumber % CHECKOUT_PATH.length);
        long checkout = eventNumber / CHECKOUT_PATH.length;
        String service = CHECKOUT_PATH[hop];
        boolean healthy = eventNumber < baselineEvents;
        int status = healthy ? 200 : hop == 2 ? 500 : 503;
        Severity severity = healthy ? Severity.INFO : hop == 0 ? Severity.CRITICAL : Severity.ERROR;
        double latency = healthy ? 35 + hop * 8 + checkout % 5 * 4 : 4200 - hop * 400;
        String message = healthy ? "Checkout request completed at " + service : switch (service) {
            case "payment-service" -> "Payment gateway unavailable. Payment circuit breaker is open.";
            case "order-service" -> "Checkout failed because payment-service returned HTTP 503.";
            default -> "Gateway returned HTTP 500 after the order-service checkout failed.";
        };
        Map<String, Object> attrs = Map.of(
                "httpStatus", status,
                "latencyMs", latency,
                "endpoint", "/api/v1/checkout",
                "simulated", true
        );

        return new EventEnvelopeDto(
                "evt-" + UUID.randomUUID(),
                "1.0",
                Instant.now(),
                null,
                "simulator",
                service,
                "simulation",
                healthy ? "http_request" : "circuit_breaker",
                severity,
                "tr-" + checkoutRunId + "-" + checkout,
                "req-" + checkout,
                "ip-10-0-2-12",
                message,
                attrs
        );
    }
}
