package io.sentineliq.domain.model;

import jakarta.persistence.*;
import java.time.Instant;

@Entity
@Table(name = "processing_records", uniqueConstraints = {
    @UniqueConstraint(name = "uq_event_stage", columnNames = {"event_id", "stage"})
})
public class ProcessingRecord {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "event_id", length = 64, nullable = false)
    private String eventId;

    @Enumerated(EnumType.STRING)
    @Column(name = "stage", length = 64, nullable = false)
    private ProcessingStage stage;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", length = 32, nullable = false)
    private ProcessingStatus status;

    @Column(name = "attempt_count")
    private Integer attemptCount = 1;

    @Column(name = "error_message", columnDefinition = "TEXT")
    private String errorMessage;

    @Column(name = "processed_at", nullable = false)
    private Instant processedAt = Instant.now();

    public ProcessingRecord() {}

    public ProcessingRecord(String eventId, ProcessingStage stage, ProcessingStatus status) {
        this.eventId = eventId;
        this.stage = stage;
        this.status = status;
        this.attemptCount = 1;
        this.processedAt = Instant.now();
    }

    public ProcessingRecord(String eventId, ProcessingStage stage, ProcessingStatus status, String errorMessage) {
        this.eventId = eventId;
        this.stage = stage;
        this.status = status;
        this.errorMessage = errorMessage;
        this.attemptCount = 1;
        this.processedAt = Instant.now();
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getEventId() { return eventId; }
    public void setEventId(String eventId) { this.eventId = eventId; }

    public ProcessingStage getStage() { return stage; }
    public void setStage(ProcessingStage stage) { this.stage = stage; }

    public ProcessingStatus getStatus() { return status; }
    public void setStatus(ProcessingStatus status) { this.status = status; }

    public Integer getAttemptCount() { return attemptCount; }
    public void setAttemptCount(Integer attemptCount) { this.attemptCount = attemptCount; }

    public String getErrorMessage() { return errorMessage; }
    public void setErrorMessage(String errorMessage) { this.errorMessage = errorMessage; }

    public Instant getProcessedAt() { return processedAt; }
    public void setProcessedAt(Instant processedAt) { this.processedAt = processedAt; }
}
