# SentinelIQ Architecture & Event Flow Specification

## 1. System Overview
SentinelIQ ingests distributed application/system telemetry, detects statistical anomalies in real time, correlates multi-service signals using multi-factor evidence, and provides an actionable SRE command console.

```
+---------------------+
| Telemetry Producers |
|     & Simulator     |
+----------+----------+
           | POST /api/ingest/events
           v
+---------------------+
| Ingestion Gateway   | ----> Idempotency & Schema Validation
+----------+----------+
           | (Kafka: sentineliq.events.raw)
           v
+---------------------+
| Normalization Stage | ----> Service auto-discovery & normalization
+----------+----------+
           | (Kafka: sentineliq.events.normalized)
           v
+---------------------+
| Anomaly Detector    | ----> Rolling Z-Score & EWMA window statistics
+----------+----------+
           | (Kafka: sentineliq.anomalies)
           v
+---------------------+
| Correlation Engine  | ----> Multi-factor weighted evidence evaluation
+----------+----------+
           | (Kafka: sentineliq.incidents)
           v
+---------------------+        +--------------------+
| PostgreSQL & Audit  | <----> | REST & SSE Gateway | <----> React Console
+---------------------+        +--------------------+
```

## 2. Evidence-Based Correlation Engine

Incidents are formed through weighted multi-factor scoring:
- **Shared Trace / Request Continuity (Weight: 0.35)**: Correlates events that traversed the same distributed trace across microservice boundaries.
- **Dependency Graph Traversal (Weight: 0.25)**: Evaluates topological relationships using versioned service dependencies.
- **Temporal Clustering (Weight: 0.20)**: Correlates events occurring within a configurable window (default: 120s).
- **Statistical Deviation (Weight: 0.10)**: Z-scores exceeding $\ge 3.0\sigma$.
- **Error Signature Alignment (Weight: 0.10)**: Matches error types and HTTP status codes (e.g. 503 Service Unavailable, 504 Gateway Timeout).

Criteria for incident creation:
- Aggregate correlation score $\ge 0.60$ attaches evidence to an existing active incident.
- Otherwise, creates a new incident with initial inspectable evidence chain.
- Status follows the state machine: `OPEN` $\longrightarrow$ `ACKNOWLEDGED` $\longrightarrow$ `RESOLVED`.
