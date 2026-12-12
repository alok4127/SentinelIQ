# Sentinel IQ engineering progress

On 30 November the Windows source and interrupted verification records were recovered. Frontend tests, build, npm audit, isolated H2 diagnostics, simulator tests and static Compose validation were rerun. The Maven suite, fresh package and integrated deployment remain outstanding. [Command results](verification/PHASE-6.md#30-november-2026-rerun)

## Recovered workspace and completed frontend build

The final 26 November run passed 27/27 frontend tests and built the production bundle. Twelve native SQL checks passed on disposable H2 databases, including legacy receipt repair, preservation of the pending payload and concurrent service registration. The repaired analytics timing probe completed. Zero backend JUnit methods ran during this checkpoint. Phases 5 and 6 remain PARTIALLY COMPLETE. [Commands, measurements and limitations](verification/PHASE-6.md#recovered-workspace-verification)

## 26 November 2026 — ingestion, catalog and analytics

Broker-first deliveries now use the ingestion-stage claim shared with HTTP. HTTP acceptance assigns the gateway receipt time. Service discovery uses insert-on-conflict and preserves an existing catalog entry when its ID is already in use. Live counts exclude future occurrence timestamps. Service detail distinguishes loading, failure, stale results and an empty anomaly history. Dashboard latency, error rate and window MTTR distinguish missing samples from measured zeroes.

Flyway upgraded a disposable H2 2.3.232 database from V1 through populated V3 to V4 and validated its checksums. The write-readiness probe rolled back its insert. Four concurrent transactions produced one receipt and one outbox row using the repository claim SQL. Four concurrent catalog inserts created one service. The investigation metrics service returned MTTA of 2 minutes and MTTR of 10 minutes for a persisted fixture. Upper and lower time-boundary checks passed for the recent-event counts.

Java 17 compilation passed against cached libraries. The frontend suite passed 26/26, the npm audit reported zero findings, and the simulator TLS suite passed 4/4. The earlier frontend production build passed after the service-detail changes. Final bundle verification after the dashboard change requires a confirmed process exit. The attempted analytics timing workload failed during synthetic data setup and yielded no measurements. Maven, the packaged Windows gate and PostgreSQL integration require an approved runner. Docker reported the Linux engine pipe unavailable. Phase 4.1.5 remains BLOCKED after the historical HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phases 5 and 6 remain PARTIALLY COMPLETE. Public deployment is NOT APPROVED.

## 25 November 2026 — integrated workspace checkpoint

Implemented production certificate authentication, explicit API permissions and server-derived audit identity. The console shares access state and retains its single SSE provider. Corrected conflicting Kafka payload handling, repeat quarantine handling and broker-outage scheduling. Added HTTPS regression coverage, a disposable broker recovery procedure, build-time test gates and a stale-package check. No existing database or migration was altered.

Fresh verification recorded 25/25 frontend tests, a successful 1,984-module production build, zero npm advisories and 4/4 simulator tests against a local TLS fixture. Java 17 compilation covered 82 source files. Zero backend test methods ran in this checkpoint. Compose static validation passed. Docker runtime was unavailable. The PowerShell scripts parsed, and Windows denied execution of the package checker. The existing JAR is stale.

Phase 4.1.5 remains BLOCKED after the last HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phases 5 and 6 remain PARTIALLY COMPLETE. Public deployment is NOT APPROVED. [Detailed evidence and file inventory](verification/RELEASE-STATUS.md)

## Phase 2 · Backend ingestion and processing reliability

The ingestion endpoint keeps its existing request envelope and response fields. Each valid item claims its ingestion stage and stores its original event data, including the gateway receipt time, in the same database transaction. Invalid items are quarantined individually. SSE publishes the ingestion notice after commit. Valid siblings already committed can be safely replayed by event ID if a later item encounters a database outage.

| Handoff | Durable completion condition |
| --- | --- |
| Local processing | Event row, normalization claim and database side effects commit with removal of the pending work. Local development uses the H2 file at `./data/sentineliq` relative to the backend process working directory. Kafka remains disabled by default. |
| Kafka dispatch | The relay observes the send future. A failed send retains the payload and records its cause for retry after five seconds. After acknowledgement the database retains the raw copy and schedules redelivery after five minutes if the consumer has not claimed it. |
| Kafka receipt | The listener commits a normalization work item and removes the raw copy in one transaction. Redelivery after offset or acknowledgement uncertainty is safe. Malformed raw messages are saved as structured dead letters. |
| Normalization | A database uniqueness constraint arbitrates competing stage claims. Exceptions roll back event data, detector database effects and the claim. The relay keeps the original payload for retry. Previously failed normalization stages can be reclaimed. |
| Detection and service health | Detector history, cooldowns and pipeline-generated SSE updates advance on commit. Successful requests contribute zero to the timeout numerator and one to its denominator. Service health counts unresolved incidents by exact service membership even when the recent telemetry window is empty. |

### Verification

Java 17 and Maven ran the backend test suite and compilation. The test suite exercised concurrent submissions, rollback, file-backed database restart and a V1 database upgrade. The Kafka checks used a controlled failing producer future and a real embedded broker. Docker Compose configuration validation passed. The local Docker Linux daemon was unavailable for a PostgreSQL deployment smoke test.

The final Maven package run executed 16 tests with zero failures, errors or skips. The executable JAR is `backend/target/sentineliq-backend-1.0.0.jar`. Surefire XML reports are under `backend/target/surefire-reports/`.

| Suite | Test method | Result |
| --- | --- | --- |
| `AnomalyDetectionEngineTest` | `shouldDetectStatisticalAnomalyWhenZScoreSpikes` | Pass |
| `AnomalyDetectionEngineTest` | `shouldWarmUpBeforeFlaggingAnomalies` | Pass |
| `AnomalyDetectionEngineTest` | `sparseTimeoutsUseAllRequestsAsDenominator` | Pass |
| `EventIngestionServiceTest` | `quietServiceKeepsUnresolvedIncidentAndMatchesExactName` | Pass |
| `EventIngestionServiceTest` | `rollbackDoesNotAdvanceDetectorWindowOrCooldown` | Pass |
| `EventIngestionServiceTest` | `rollbackSuppressesSseAndPendingWork` | Pass |
| `EventIngestionServiceTest` | `mixedHttpBatchQuarantinesInvalidItemsAndPreservesEscapedPayload` | Pass |
| `EventIngestionServiceTest` | `failedNormalizationRollsBackAndIsRetriedIncludingLegacyFailedStage` | Pass |
| `EventIngestionServiceTest` | `failedKafkaFutureRetainsPayloadUntilAckAndConsumerReplayIsIdempotent` | Pass |
| `EventIngestionServiceTest` | `concurrentDuplicatesCommitOneClaimPayloadAndNotification` | Pass |
| `EventIngestionServiceTest` | `replayRepairsLegacyReceiptWithoutPayload` | Pass |
| `IncidentCorrelationEngineTest` | `shouldCreateNewIncidentWhenNoActiveIncidentsExist` | Pass |
| `IncidentLifecycleServiceTest` | `shouldTransitionOpenToAcknowledgedAndResolved` | Pass |
| `KafkaPipelineTest` | `rawListenerPersistsValidRecordAndQuarantinesMalformedRecord` | Pass |
| `PendingRecoveryTest` | `pendingEventSurvivesApplicationAndDatabaseRestartWithoutKafka` | Pass |
| `PendingRecoveryTest` | `upgradeMakesOnlyUnfinishedV1ReceiptsReplayable` | Pass |

### Changed project files

Paths in the first group are relative to `backend/src/main/java/io/sentineliq/`.

- `api/controller/IngestionController.java`
- `api/dto/EventEnvelopeDto.java`
- `application/pipeline/CommitActions.java` (new)
- `application/pipeline/EventOutbox.java` (new)
- `application/pipeline/EventPipelineDispatcher.java`
- `application/pipeline/RawEventConsumer.java`
- `application/service/EventIngestionService.java`
- `application/service/EventNormalizationService.java`
- `application/service/ServiceCatalogService.java`
- `domain/correlation/IncidentCorrelationEngine.java`
- `domain/detector/AnomalyDetectionEngine.java`
- `domain/repository/ProcessingRecordRepository.java`

Additional paths are relative to the project root.

- `backend/src/main/resources/application.yml`
- `backend/src/main/resources/db/migration/V2__event_outbox.sql` (new)
- `backend/src/test/java/io/sentineliq/AnomalyDetectionEngineTest.java`
- `backend/src/test/java/io/sentineliq/EventIngestionServiceTest.java`
- `backend/src/test/java/io/sentineliq/KafkaPipelineTest.java` (new)
- `backend/src/test/java/io/sentineliq/PendingRecoveryTest.java` (new)
- `docker-compose.yml`
- `docs/engineering/PROGRESS.md` (new)
- `KNOWN-ISSUES.md` (new)

## Phase 3 — Frontend SSE consolidation

The application provider owns one stream per mounted tab, shared by Header and Dashboard across route changes. The provider waits one microtask before opening so Strict Mode's setup/cleanup replay creates one connection. It releases listeners, the connection and pending timers at unmount. Consecutive failures retry at 1, 2, 4, 8 and 16 seconds, then continue at 16 seconds. A successful open resets the delay.

A 600 ms window batches cache invalidation. Incident updates target incident lists, the matching detail, services affected and analytics. Telemetry and anomaly updates refresh their corresponding lists, service health and analytics. A successful reconnect marks all seven stream-related query families stale and refetches active queries. The shared feed retains the latest 50 observed updates and gives each delivery a separate React key while preserving its backend event ID.

### Files changed

| File | Change |
| --- | --- |
| frontend/src/app/App.tsx | Mount the stream provider above the router |
| frontend/src/hooks/useRealtimeStream.ts | Own the connection, state, parser, retries and cache synchronization |
| frontend/src/types/index.ts | Type the delivery identity and payload |
| frontend/src/features/dashboard/DashboardPage.tsx | Render delivery keys, safe feed labels and disconnected status |
| frontend/src/hooks/useRealtimeStream.test.tsx | Add Strict Mode, lifecycle and query-cache tests |
| frontend/package.json and frontend/package-lock.json | Add jsdom as a development dependency for React DOM tests |
| docs/engineering/PROGRESS.md | Record implementation and verification |
| docs/engineering/verification/PHASE-3.md | Record commands, test cases and scope |
| KNOWN-ISSUES.md | Record reconnect limitations and Windows recovery status |

From frontend, npm test passed 10 of 10 tests in one suite. npm run build passed TypeScript and Vite production bundling (2,158 modules). See [Phase 3 verification](verification/PHASE-3.md).

**Windows forced-exit recovery after restart remains UNVERIFIED.** Both recovery harness files were present. Phase 3 did not execute them. Effective workspace permissions caused the earlier H2 read-only reopen. The earlier run established HTTP acceptance, one committed INGESTED/SUCCESS receipt, its pending payload and zero normalized rows before termination. Post-restart pickup, exactly-once persistence, incident counts, SSE and dashboard consistency still require verification.

## Phase 4 — Integration verification in progress

The production frontend passed all 10 Vitest tests and built successfully. Twelve real-browser routes rendered using controlled REST and SSE responses. The dashboard displayed a delivered event and reflected disconnection. The backend run produced five fresh passing suite reports (14 cases) before interruption. The previous two restart tests have historical results only. The embedded broker exercised raw consumption and durable dead-letter handling.

The live HTTP test failed on an H2 read-only receipt insert. The full application workflow, real broker recovery, load measurements, PostgreSQL deployment and Windows forced-exit recovery remain open. Source inspection also corrected README descriptions of Java, file-backed storage, Kafka handoffs and Redis usage.

Changed project documents: README.md, KNOWN-ISSUES.md, docs/engineering/PROGRESS.md and docs/engineering/verification/PHASE-4.md. See [Phase 4 verification](verification/PHASE-4.md) for commands, results and release gates.

## Phase 4.1 — Write readiness

Reproduced H2 error 90097 after a clean close in an ordinary user-temp database. FilePathDisk.canWrite uses Java Files.isWritable, which returned false for that file despite a clear DOS read-only bit. With the unchanged local URL and a verified writable disposable directory, H2 reopened read-write. The JDBC regression also migrated V1/V2, rolled back its probe insert, and preserved one independently committed row across a graceful Hikari pool restart.

Added an ingestion write HealthIndicator to Actuator and the existing system health response. Connectivity and write readiness are reported separately. The latter requires a receipt-table insert and rollback. Storage labels distinguish H2 file and memory modes; the backend version comes from Spring Boot. Kafka mode checks broker metadata and a local listener partition assignment. The Redis probe uses REDIS_HOST/REDIS_PORT and the console describes it as infrastructure.

Checks: two direct Java regression methods passed; Java 17 compilation and Compose config passed. Frontend tests passed 10/10 and production build passed. No fresh full Maven or packaged HTTP run. The controlled HTTP, duplicate, and automatic outbox processing gates remain open. No existing database, permissions or migration changed. See [Phase 4.1 evidence](verification/PHASE-4.md#phase-41-evidence-and-results).

## Phase 4.1.5 — Blocked before execution

Inspected the packaged JAR. It contains the V2 outbox migration but predates the Phase 4.1 write-readiness implementation. The existing Maven and packaged-app approval denial still applies to the available workspace. No new application process or HTTP request was started. The last packaged ingestion result is still HTTP 500. Added a syntax-checked, unexecuted PowerShell verification procedure for an approved Windows runner. See [Phase 4.1.5](verification/PHASE-4.md#phase-415--approved-packaged-http-gate). Phase 4.2 and Windows forced-exit recovery remain open.
## Phase 4.1.6 — Approved-runner handoff prepared

Static script review and PowerShell parser validation completed. See the [operator runbook](verification/APPROVED-RUNNER.md) for preflight, evidence, failure handling and the exact command. The prior stale JAR inspection and H2/JDBC findings stand. The last packaged POST returned 500. The updated packaged HTTP, graceful restart and automatic pickup gate remains blocked pending an approved runner. Windows forced-exit recovery remains UNVERIFIED. Phase 4.2 has not started.


## Phase 5 hardening

API validation, outbox retry backoff, write-aware readiness, loopback Compose bindings, request IDs, health backlog reporting and route error states are in source. The recovered workspace passed 12 frontend tests, a production build, Java 17 compilation of 72 source files and static Compose checks. The frontend audit fell from seven affected packages to zero. Backend tests and container startup still require execution. See [Phase 5 evidence](verification/PHASE-5.md). Phase 4.1.5 remains blocked, Phase 4.2 is unverified and Windows forced-exit recovery remains UNVERIFIED.
The final built bundle showed the expected outage state on eight routes in a real browser against a 503 fixture. The four remaining routes are recorded in the Phase 5 evidence.

Final Phase 5 evidence: 15 frontend tests passed, the production build passed and npm audit reported zero findings. The existing backend JAR had 31 OSV matches across eight libraries. Source-level dependency updates await Maven resolution, regression tests and a rebuilt artifact scan. Phase 5 remains partially complete. See [the final verification record](verification/PHASE-5.md#final-verification-and-security-decision).
Workspace readback confirmed the final records. Fixed a leading blank line in the Maven POM and verified strict XML parsing. All 72 current Java sources compiled against the cached classpath (exit 0); final Maven execution remains blocked.

## Phase 6 investigation implementation · 25 November 2026

Resumed in the Windows project workspace. Implemented persisted trace matching, evidence retention on suppressed incidents, chronological investigation history, typed audit entries, candidate ranking, catalog-backed topology and operational analytics. V4 adds investigation indexes and a transaction lock row. V1–V3 and the Windows recovery harnesses were preserved.

Final frontend checks passed 22 of 22 Vitest tests and produced a production bundle (1,983 modules). Direct Java 17 compilation used the cached dependency graph. Backend test execution, Flyway runtime verification and cross-stack acceptance remain outstanding. Phase 6 is PARTIALLY COMPLETE. See [Phase 6 verification](verification/PHASE-6.md) for commands, scope, limits and the file inventory.

Phase 4.1.5 remains blocked. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phase 5 remains PARTIALLY COMPLETE. Public deployment is NOT APPROVED.
