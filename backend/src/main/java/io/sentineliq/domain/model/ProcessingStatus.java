package io.sentineliq.domain.model;

public enum ProcessingStatus {
    PENDING,
    SUCCESS,
    DUPLICATE,
    FAILED,
    DEAD_LETTER
}
