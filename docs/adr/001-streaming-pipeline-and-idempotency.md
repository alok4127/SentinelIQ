# ADR 001: Streaming Pipeline, Idempotency, and Dual Timestamps

## Status
Accepted

## Context
In distributed incident intelligence platforms, high-volume telemetry is subject to network partitions, retries, and duplicate delivery. Standard systems often suffer from alert flapping and corrupted state when replayed messages trigger duplicate incidents.

## Decision
1. **At-Least-Once Delivery & Idempotent Deduplication**:
   - Every telemetry event carries a client-generated UUID `eventId`.
   - Before processing at any pipeline stage (`INGESTED`, `NORMALIZED`, `ANOMALY_EVALUATED`, `CORRELATED`), the system verifies records in `processing_records` using unique constraint `(event_id, stage)`.
   - Replayed events are safely logged as duplicates and acknowledged without invoking side-effects.

2. **Dual Timestamps**:
   - `occurredAt`: Producer-side generation timestamp.
   - `receivedAt`: Gateway ingestion arrival timestamp.
   - Metrics tumbling and sliding windows use `occurredAt` with a bounded late arrival threshold ($\Delta t \le 30\text{s}$).

3. **Quarantine / DLQ**:
   - Malformed payloads or validation violations are isolated to a Dead Letter Queue (`sentineliq.dlq`) with original payload and diagnosis reason. Events are never silently discarded.

4. **Fault Tolerance**:
   - Redis acts purely as an ephemeral latency optimization. If Redis is unavailable, the core system continues execution with full correctness using PostgreSQL durable storage.
