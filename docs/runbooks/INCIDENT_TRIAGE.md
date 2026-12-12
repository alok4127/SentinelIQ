# Incident Triage & Operational Runbook

## Overview
This runbook guides on-call engineers when handling incidents detected by the SentinelIQ engine.

## Step 1: Real-time Alert Assessment
1. Check the active incident notification in the top banner or navigate to `/incidents`.
2. Inspect the **Severity**:
   - `CRITICAL`: Immediate service degradation impacting core transactions (e.g. `payment-service` circuit breaker open, cascading 503 errors).
   - `ERROR`: Localized microservice failure or error rate spike $> 15\%$.
   - `WARN`: Latency deviation or initial degradation indicator.

## Step 2: Investigation & Evidence Verification
1. Open the Incident Dossier: `/incidents/:id`
2. Review the **Inspectable Evidence Chain**:
   - Verify the `TRACE_MATCH` linking upstream ingress requests with downstream leaf failures.
   - Inspect the `DEPENDENCY_IMPACT` path in `/topology`.
   - Verify the statistical anomaly z-score in `/anomalies`.

## Step 3: Lifecycle Progression
1. **Acknowledge**: Click **Acknowledge Incident**. This updates status to `ACKNOWLEDGED`, sets `acknowledged_at`, and appends an audit record.
2. **Mitigation**:
   - If downstream payment gateway is failing, engage failover provider or disable degraded non-critical features.
   - If DB pool is exhausted, adjust connection limits or restart degraded instances.
3. **Resolve**: Click **Resolve Incident** once telemetry returns within normal sigma baseline. Status updates to `RESOLVED` and MTTR is recorded.
