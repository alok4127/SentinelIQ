# Known issues

## Local verification on 21 December 2026

See [the latest verification report](docs/engineering/verification/WORKSPACE.md) and
[desktop startup and recovery](docs/engineering/verification/RECOVERY.md).
The Spring suite, local packaged ingestion, graceful pickup of a pending event,
duplicate suppression, incident investigation and browser reconnection passed on
isolated fixtures. The earlier packaged HTTP 500 did not recur in these checks.

- Keep the unauthenticated local profile on loopback. Public deployment is unapproved.
- A forced Windows exit and the full packaged release procedure remain unverified.
  Graceful shutdown alone does not exercise crash recovery.
- Real PostgreSQL upgrades and concurrency, Kafka outage recovery and persistence,
  deployed certificate management, image and dependency reviews remain open.
- Reconnection refreshes snapshots through REST. Missed stream events have no replay
  cursor. In-memory detector history starts cold after a restart.

## Historical findings

The entries below refer to their original builds. Use the report above for current results.

## Verification after workspace recovery

The final frontend build, isolated H2 concurrency checks and synthetic query timing completed on 26 November. The Spring regression for replay of completed legacy broker events still needs an approved Maven run. PostgreSQL concurrency, live broker recovery, authenticated packaged acceptance, and end-to-end dashboard updates remain outstanding. Phase 4.1.5 is BLOCKED, Phase 4.2 and Windows forced-exit recovery are UNVERIFIED, and public deployment is NOT APPROVED. [Measured results and scope](docs/engineering/verification/PHASE-6.md#recovered-workspace-verification)

## Current release blockers — 25 November 2026

Public deployment is **NOT APPROVED**. Production now has a mutual TLS and certificate-grant implementation in source. The security regression suite compiled and still needs execution. Local and compose-local are development profiles without application authentication. The historical entries below describe their respective review dates.

- The available JAR contains only V1 and V2 and lacks the current ingestion, investigation and access classes. The independent archive inspection succeeded. Windows rejected execution of the new PowerShell package checker before its first assertion.
- Phase 4.1.5 is **BLOCKED**. The last packaged ingestion response remains HTTP 500. Phase 4.2 and Windows forced-exit recovery remain **UNVERIFIED**.
- Phases 5 and 6 remain **PARTIALLY COMPLETE**. The current backend suite, real PostgreSQL V3/V4 migrations and concurrency, broker recovery, browser integration and new image scans require an approved environment. Internal service transport, identity revocation and recovery procedures require deployment review.
- Maven dependency advisories found in the old JAR need evaluation against a freshly resolved graph and built images. The successful current frontend audit covers its npm dependency graph only.

[Current commands, outcomes and release gates](docs/engineering/verification/RELEASE-STATUS.md)

## Phase 2 deployment and recovery

- **Existing Kafka containers.** The previous Compose configuration stored broker records, offsets and KRaft metadata under `/tmp/kraft-combined-logs` in the container. Before recreating an existing broker whose history matters, stop the broker cleanly and preserve that directory. Migrate the complete log directory, including its metadata and ownership, to the volume mounted at `/var/lib/kafka/data`. Changing the Compose path alone does not copy existing records.
- **Pre-upgrade ingestion receipts.** V1 sometimes recorded acceptance without saving the event payload. V2 flags unfinished receipts for replay. Recovery of those historical events requires the original payload from a producer or retained Kafka record. New receipts include a database copy.
- **Delivery and retention.** The relay provides at-least-once delivery. A crash after broker acknowledgement can produce a repeated Kafka record. Normalization uses a database stage claim to suppress repeated effects. Completed dead letters retain their payload in `event_outbox`. There is currently no automatic archival policy. Repeated failures remain visible through `attempts`, `last_error` and `available_at`.
- **Throughput during an outage.** Local mode selects up to 100 due rows per poll. Kafka mode selects up to 100 due normalization jobs first, then up to 100 due transport jobs and ends the transport batch after the first failure. A slow producer acknowledgement holds the worker's database transaction and can delay later rows. Sustained-outage throughput and backlog drain time have not been benchmarked.
- **Detector history.** Sliding windows and cooldowns live in application memory. They warm up after restart and are process-local when several backend replicas run. Durable stages protect each individual event from repeated normalized effects.
- **Production verification.** The automated suite exercised H2 and an embedded Kafka broker. Docker Compose parsed successfully. PostgreSQL container behavior, broker-volume migration and full-stack container recreation still need a running Docker Linux engine.

## Later audit items

Simulator timing, selected-window analytics, service anomaly pagination, and infrastructure health reporting remain open from Phase 1.

## Verification boundaries

- **Windows forced-exit recovery remains UNVERIFIED after restart.** The earlier Windows run attributed the read-only H2 reopen to effective workspace file permissions. Before termination, HTTP acceptance, one committed INGESTED/SUCCESS receipt, its matching pending outbox payload and zero normalized rows were confirmed. The earlier file-backed automated restart test passed. Evidence is still missing for read-write reopen after the forced exit, automatic pickup, exactly-once normalization, incident counts, SSE and rendered dashboard consistency.
- **SSE reconnect restores query data through REST.** The backend has no replay cursor. The live feed shows deliveries observed by this tab and can have gaps during disconnection. An ingestion notice precedes asynchronous normalization, so the first REST refresh can still precede a worker commit. Existing polling provides subsequent refreshes.

## Phase 4 release blockers

- The live HTTP smoke test failed at the receipt INSERT after the temporary H2 file reopened read-only. Startup, a successful database SELECT and a connected browser badge are insufficient to establish write readiness. Automatic Windows forced-exit recovery remains UNVERIFIED.
- Phase 4.1 corrected version/storage labels, Kafka broker metadata and local consumer assignment reporting, and the Redis infrastructure hostname in source. Packaged and Docker verification of the revised endpoint remains outstanding. Redis has no cache client.
- The Docker Linux engine was unavailable. Actual PostgreSQL loss/recovery, broker outage/recovery and production volume persistence lack deployment evidence. The test runner's unexpected outbound telemetry also blocked completing the packaged local workflow.
- Analytics window scans, repeated service queries, per-service detector state and parallel polling/SSE invalidations require load measurements. No ingestion throughput or API latency baseline is available from this run.

See [Phase 4 verification](docs/engineering/verification/PHASE-4.md) for the test matrix and the ordered release gates.

### Phase 4.1 status

The read-only reopen was reproduced on a disposable file after clean close. H2 bases its decision on Java's effective writability predicate. Verify the actual database file and its directory with the same process identity. The receipt-table write probe now detects this condition in source and passed direct JDBC regression checks. Its rollback consumes identity values and exercises DML, without demonstrating later commit durability.

The updated packaged application still needs a complete approved Maven run and an HTTP receipt/outbox/normalization/duplicate check across graceful restart. Prior automatic review rejected the test launch due to unexpected outbound telemetry. JDBC results do not close the packaged or forced-exit gates.

### Phase 4.1.5 packaged artifact

The inspected JAR lacks the ingestion write HealthIndicator. An approved build and packaged run are required. There are no fresh HTTP, receipt, outbox, duplicate, incident or restart results. See [verification procedure](docs/engineering/verification/packaged-http-gate.ps1). Windows forced-exit recovery is UNVERIFIED.
### Phase 4.1.6 handoff limitation

Static review and parser validation cover the procedure only. The previous JAR lacks the write indicator, and the last packaged POST returned HTTP 500. The two direct JDBC regression passes cover write readiness under the established H2 writability mechanism. Packaged HTTP acceptance, persisted pending work, graceful restart, automatic pickup and duplicate handling still require an approved run. Windows forced-exit recovery remains UNVERIFIED. See the [operator runbook](docs/engineering/verification/APPROVED-RUNNER.md).


## Phase 5 release limitations

- Maven and packaged execution require an approved Windows runner. Java compilation does not exercise the new V3 migration or backend assertions. Last observed packaged ingestion returned HTTP 500. Graceful restart, automatic pickup and deduplication still need the packaged gate. Windows forced-exit recovery remains UNVERIFIED.
- The local Docker Linux engine was unavailable. Compose rendered successfully. Runtime image startup, PostgreSQL migration and query plans, Kafka disruption, readiness dependencies and volume persistence require isolated integration testing.
- At the original Phase 5 review there was no application authentication or authorization. Simulator and incident mutations, telemetry and diagnostics require a trusted deployment boundary. Single-node plaintext Kafka has no broker redundancy. Deployment-specific TLS, access control, secret rotation, backup and retention policies remain release work.
- Frontend npm audit returned zero findings for the updated lockfile. Backend and image vulnerability scans remain outstanding. Full browser checks on both themes, live simulator traffic, query load and real restart behavior are pending. In-memory detector windows restart cold. SSE reconnect refreshes data via REST and cannot replay missed notifications.
- Retried outbox work remains durable with capped delay. Permanent failures need operator investigation and backlog monitoring. Audio alert preferences are stored but audible notification delivery has no implementation.
The browser outage check stopped after eight verified routes. Topology, simulator, system health and settings remain pending in a real browser. Automatic review rejected further browser-test process interaction after unexpected outbound Visual Studio telemetry with an unknown payload.

The final Phase 5 review found 31 advisory matches in the old backend JAR. The complete rebuilt dependency graph, container images and OS packages remain unverified. In the Phase 5 build incident actors were caller supplied. Public deployment is NOT APPROVED. PostgreSQL V3, real Kafka recovery, the approved Windows packaged gate and forced-exit recovery remain open. [Advisories and source remediation targets](docs/engineering/verification/PHASE-5-DEPENDENCIES.md)

## Phase 6 investigation limits

- The current backend compiled against cached artifacts. Maven tests, the V3-to-V4 upgrade, PostgreSQL SQL behavior, concurrent writers and live backend-to-browser updates still require runtime verification.
- The correlation mutex serializes match-or-create decisions and lifecycle writes. Assess lock wait and outbox lag under load. Exact latency percentiles still retain numerical samples for the selected window. Historical service membership is stored as text. Validate membership filtering against legacy imports before relying on it.
- The catalog can contain historical seed relationships. Shared traces and configured dependencies provide investigation context. They cannot establish propagation or customer impact. Historical audit actor strings and historical correlation explanations retain their original limitations. New writes record the server principal or `unauthenticated`. At the time of the original Phase 6 review, the API lacked authentication and authorization.
- Phase 4.1.5 remains blocked after the last observed packaged HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phase 5 remains PARTIALLY COMPLETE, including backend dependency, PostgreSQL, Docker and access-control gates. Public deployment is NOT APPROVED.
