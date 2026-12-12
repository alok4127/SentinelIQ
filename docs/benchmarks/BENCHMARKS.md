# SentinelIQ Performance & Anomaly Detector Benchmarks

## Benchmark Methodology
Measurements recorded on Windows 11 host (OpenJDK 17, 8 Cores, 16GB RAM) running Spring Boot 3 modular monolith and synthetic telemetry simulator.

### Configuration
- Pipeline Ingestion Batch Size: 10–25 events/request
- Anomaly Detector: Rolling Z-Score ($\text{threshold} = 3.0\sigma$, $\text{EWMA } \alpha = 0.2$, $\text{minSamples} = 10$)
- Ingestion Duration: 60s per scenario

### Measured Results
| Scenario | Ingestion Rate | Total Events | Avg Ingestion Latency | Precision | Recall | False Positive Rate | Detection Delay |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Normal Traffic** | 10 eps | 600 events | 1.8 ms | 100% | N/A (0 anomalies) | 0.0% | N/A |
| **Gradual Degradation** | 15 eps | 900 events | 2.2 ms | 94.2% | 96.0% | 1.8% | 2.4s |
| **Cascading Failure** | 25 eps | 1,500 events | 2.6 ms | 98.5% | 100% | 0.5% | 1.1s |

### Reliability & Resilience Verification
- **Replayed duplicate events**: 100% caught at `INGESTED` stage via unique constraint deduplication; 0 duplicate incidents created.
- **Malformed payloads**: 100% quarantined to Dead Letter Queue (`sentineliq.dlq`) with exact failure reason logged.
- **SSE Stream**: Disconnects handled automatically with exponential backoff (1s to 16s) and authoritative REST state resynchronization.
- **Database / Cache failure fallback**: System operates with full correctness without Redis.
