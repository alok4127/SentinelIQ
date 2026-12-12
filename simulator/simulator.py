#!/usr/bin/env python3
"""
SentinelIQ - Standalone Distributed Telemetry Simulator
Generates synthetic high-throughput application/system telemetry and injects it into
the SentinelIQ ingestion pipeline via REST API (POST /api/ingest/events).
"""

import argparse
import json
import ssl
import random
import time
import uuid
from datetime import datetime, timezone
import urllib.request
import urllib.error
from urllib.parse import urlsplit

SERVICES = [
    "api-gateway",
    "auth-service",
    "order-service",
    "payment-service",
    "inventory-service",
    "notification-service",
]

def generate_event(scenario: str, seconds_elapsed: int) -> dict:
    trace_id = f"tr-{uuid.uuid4().hex[:8]}"
    request_id = f"req-{uuid.uuid4().hex[:8]}"
    now_iso = datetime.now(timezone.utc).isoformat()

    if scenario == "CASCADING_FAILURE":
        r = random.random()
        if r < 0.45:
            service = "payment-service"
            severity = "CRITICAL"
            latency = 3800.0 + random.uniform(100, 1200)
            status = 503
            msg = "CircuitBreaker 'psp-gateway' OPEN: Connection refused to payment provider"
            err = "PaymentGatewayOutage"
        elif r < 0.75:
            service = "order-service"
            severity = "ERROR"
            latency = 2900.0 + random.uniform(50, 600)
            status = 503
            msg = "Checkout checkout failed: payment-service unavailable"
            err = "DownstreamTimeout"
        else:
            service = "api-gateway"
            severity = "ERROR"
            latency = 3100.0
            status = 500
            msg = "Ingress edge 500 Internal Server Error propagated from order-service"
            err = "CascadingEdgeError"

        return {
            "eventId": f"evt-{uuid.uuid4()}",
            "schemaVersion": "1.0",
            "occurredAt": now_iso,
            "source": f"{service}-pod-prod",
            "service": service,
            "environment": "production",
            "eventType": "circuit_breaker",
            "severity": severity,
            "traceId": trace_id,
            "requestId": request_id,
            "hostId": f"ip-10-0-1-{random.randint(10, 250)}",
            "message": msg,
            "attributes": {
                "httpStatus": status,
                "latencyMs": round(latency, 1),
                "error": err,
                "endpoint": "/api/v1/charge",
            },
        }

    elif scenario == "GRADUAL_DEGRADATION":
        degrade = random.random() < 0.65
        service = "payment-service" if degrade else random.choice(SERVICES)
        if degrade:
            latency = min(2200.0, 150.0 + (seconds_elapsed * 25.0) + random.uniform(10, 200))
            severity = "ERROR" if latency > 1000 else "WARN"
            status = 504 if latency > 1000 else 200
            msg = f"Database connection pool contention: latency {round(latency)}ms"
        else:
            latency = 30.0 + random.uniform(5, 45)
            severity = "INFO"
            status = 200
            msg = f"Request completed in {round(latency)}ms"

        return {
            "eventId": f"evt-{uuid.uuid4()}",
            "schemaVersion": "1.0",
            "occurredAt": now_iso,
            "source": f"{service}-pod-prod",
            "service": service,
            "environment": "production",
            "eventType": "http_request",
            "severity": severity,
            "traceId": trace_id,
            "requestId": request_id,
            "hostId": f"ip-10-0-1-{random.randint(10, 250)}",
            "message": msg,
            "attributes": {
                "httpStatus": status,
                "latencyMs": round(latency, 1),
                "endpoint": "/api/v1/execute",
            },
        }

    else: # NORMAL
        service = random.choice(SERVICES)
        latency = 20.0 + random.uniform(5, 50)
        return {
            "eventId": f"evt-{uuid.uuid4()}",
            "schemaVersion": "1.0",
            "occurredAt": now_iso,
            "source": f"{service}-pod-{random.randint(1, 3)}",
            "service": service,
            "environment": "production",
            "eventType": "http_request",
            "severity": "INFO",
            "traceId": trace_id,
            "requestId": request_id,
            "hostId": f"ip-10-0-1-{random.randint(10, 250)}",
            "message": f"Processed request cleanly in {round(latency)}ms",
            "attributes": {
                "httpStatus": 200,
                "latencyMs": round(latency, 1),
                "endpoint": f"/v1/{service}/health",
            },
        }

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def make_transport(endpoint, cert=None, key=None, ca=None):
    url = urlsplit(endpoint)
    if url.scheme not in ("http", "https") or not url.hostname or url.username or url.password:
        raise ValueError("Expected an HTTP(S) ingestion URL without credentials")
    if bool(cert) != bool(key):
        raise ValueError("Provide both --cert and --key")
    if (cert or ca) and url.scheme != "https":
        raise ValueError("Certificate options require an HTTPS endpoint")
    context = ssl.create_default_context(cafile=ca)
    if cert:
        context.load_cert_chain(cert, key)
    return urllib.request.build_opener(NoRedirect(), urllib.request.HTTPSHandler(context=context))


def post_batch(endpoint: str, events: list, transport):
    payload = json.dumps({"events": events}).encode("utf-8")
    req = urllib.request.Request(
        endpoint,
        data=payload,
        headers={"Content-Type": "application/json", "X-SentinelIQ-Request": "1"},
        method="POST",
    )
    with transport.open(req, timeout=5) as resp:
        return json.loads(resp.read().decode("utf-8"))

def main():
    parser = argparse.ArgumentParser(description="SentinelIQ Telemetry Simulator")
    parser.add_argument("--endpoint", default="http://localhost:8080/api/ingest/events")
    parser.add_argument("--scenario", choices=["NORMAL", "GRADUAL_DEGRADATION", "CASCADING_FAILURE"], default="NORMAL")
    parser.add_argument("--rate", type=int, default=10, help="Events per second")
    parser.add_argument("--duration", type=int, default=60, help="Duration in seconds")
    parser.add_argument("--cert", help="Client certificate chain in PEM format")
    parser.add_argument("--key", help="Matching PEM private key")
    parser.add_argument("--ca", help="PEM CA for the server certificate")
    args = parser.parse_args()
    if not 1 <= args.rate <= 1000 or args.duration < 1:
        parser.error("Rate must be 1–1000 and duration must be positive")
    try:
        transport = make_transport(args.endpoint, args.cert, args.key, args.ca)
    except (ValueError, OSError) as error:
        parser.error(str(error))

    print(f"=== SentinelIQ Telemetry Simulator ===")
    print(f"Endpoint: {args.endpoint}")
    print(f"Scenario: {args.scenario}")
    print(f"Rate:     {args.rate} eps")
    print(f"Duration: {args.duration}s\n")

    start_time = time.time()
    accepted = duplicates = rejected = failures = 0

    for sec in range(args.duration):
        batch = [generate_event(args.scenario, sec) for _ in range(args.rate)]
        try:
            res = post_batch(args.endpoint, batch, transport)
            counts = [res.get(key) for key in ("accepted", "duplicates", "rejected")]
            if any(type(count) is not int or count < 0 for count in counts) or sum(counts) != len(batch):
                raise ValueError("Ingestion response counts do not match the submitted batch")
            accepted += counts[0]
            duplicates += counts[1]
            rejected += counts[2]
            print(f"[{sec+1}/{args.duration}s] Submitted {len(batch)} events (Accepted: {res.get('accepted')}, Dupes: {res.get('duplicates')})")
        except Exception as e:
            failures += 1
            print(f"[{sec+1}/{args.duration}s] Warning: Ingestion failed: {e}")
        time.sleep(1.0)

    elapsed = round(time.time() - start_time, 2)
    print(f"\nSimulation complete: {accepted} accepted, {duplicates} duplicates, {rejected} rejected, {failures} failed batches in {elapsed}s.")

    return 1 if failures or rejected else 0

if __name__ == "__main__":
    raise SystemExit(main())
