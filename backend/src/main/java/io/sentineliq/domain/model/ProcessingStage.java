package io.sentineliq.domain.model;

public enum ProcessingStage {
    INGESTED,
    NORMALIZED,
    ANOMALY_EVALUATED,
    CORRELATED,
    DEAD_LETTER
}
