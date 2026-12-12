# Phase 6 investigation implementation and verification

## 30 November 2026 rerun

Readback in the Windows OneDrive Desktop workspace confirmed the shared ingestion claim and all three data diagnostics. The following current-source checks completed.

| Command | Result |
| --- | --- |
| `npm.cmd test` in frontend | 27/27 across five files in 8.89 s, exit 0. |
| `npm.cmd run build` in frontend | TypeScript and Vite passed, 1,984 modules, Vite build 8.29 s, exit 0. |
| `npm.cmd audit --json --fetch-retries=0 --fetch-timeout=12000` in frontend | Zero advisories reported across 298 dependencies, exit 0. |
| `python -B docs/engineering/verification/run-h2-checks.py` | Compiled 82 current main/test files and two diagnostics. Disposable H2 2.3.232 applied V1 through V4. All 12 native SQL checks passed, exit 0. |
| AnalyticsTiming in the same command | Under the 25,000-row fixture described below, live counts measured 1.082 ms p50 and 1.991 ms p95. Investigation metrics measured 3.306 ms p50 and 5.194 ms p95. Exit 0. |
| `python -B -m unittest discover -s simulator -p test_simulator.py -v` | 4/4 against a TLS test peer, exit 0. |
| `python docs/engineering/verification/compose-recovery.py --check-config` | Static configuration validation passed, exit 0. |
| `docker version --format '{{.Server.Version}}'` | Exit 1. The Docker Desktop Linux engine pipe was unavailable. |

Read-only ZIP inspection confirmed that the workspace JAR still has SHA-256 `ab7e4b2f204cfe6cf414478da25235bf8dce4ad74b9840c7d10af1d1484c001a`. Its V1 and V2 resources match current source. It lacks the current write-readiness, production access configuration and investigation metrics classes. Zero backend JUnit methods ran during this rerun. The packaged HTTPS, PostgreSQL, live Kafka recovery and Windows forced-exit gates still require independent execution.

## Recovered workspace verification

**26 November 2026. Phase 6 PARTIALLY COMPLETE.** HTTP ingestion and the Kafka handoff share the INGESTED stage claim. A replay can repair a missing legacy receipt. Before scheduling work, the repository checks for a pending NORMALIZE payload or a successful NORMALIZED stage in one SQL statement. The new Spring regression covers both replay orders after normalization, the original message, repaired receipt, unchanged normalization attempt count and absence of another ingestion notice. It compiled and awaits execution.

The dashboard shows actual incident lifecycle status and distinguishes a failed feed from an empty one. Incidents, anomalies and services expose independent retries and retain data on refresh failure. Service links encode URL delimiters. The page uses the shared SSE provider.

| Command and scope | Observed result |
| --- | --- |
| `npm.cmd test` in frontend | Exit 0. Vitest passed 27/27 in five files, 4.67 s. Dashboard feed tests used HTTP fixtures. |
| `npm.cmd run build` in frontend | Exit 0. TypeScript and Vite completed, 1,984 modules transformed, Vite build 6.62 s. npm warned about the existing http-proxy environment option. |
| `python -B docs/engineering/verification/run-h2-checks.py` | Exit 0. Java 17 compiled 82 current main/test sources and two diagnostics against cached jars. Both diagnostics applied V1 through V4 to separate in-memory H2 2.3.232 databases. |
| IngestionSqlChecks within that command | Exit 0, 12/12 SQL checks. Four concurrent claim transactions produced one receipt winner and one work item. Four concurrent catalog registrations produced one service. Legacy pending and completed work were recognized, the original payload survived receipt repair, and a service ID collision preserved the original name. |
| AnalyticsTiming within that command | Exit 0. The fixture explicitly named the H2 SYSTEM_RANGE column that the earlier workload failed to resolve. Checked aggregate counts on every iteration. |
| `python -B -m unittest discover -s simulator -p test_simulator.py -v` | Exit 0, 4/4 simulator TLS tests against a test peer. |
| `python docs/engineering/verification/compose-recovery.py --check-config` | Exit 0, static validation. |
| `docker version --format '{{.Server.Version}}'` | Exit 1. The Docker Desktop Linux engine pipe was absent. |

**Analytics timing.** On one warm H2 connection, 25,000 synthetic events across eight services yielded 3,600 events per hour, 360 errors per hour and 60 events in the trailing minute. The end moved one second per iteration. After eight warmups, 40 measured iterations gave the hour/minute count query a nearest-rank p50 of **1.109 ms** and p95 of **1.501 ms**. The investigation metric calculation, including per-service reliability, measured **2.734 ms** and **5.064 ms** respectively. The fixture contained no incidents or anomalies. These timings cover database operations only. PostgreSQL under concurrent load, incident-heavy aggregation and end-to-end HTTP latency remain unmeasured.

Production changes in this checkpoint touched ProcessingRecordRepository, EventIngestionService, EventOutbox and DashboardPage. Regressions were added in EventIngestionServiceTest and useRealtimeStream.test.tsx. The repeatable diagnostics are run-h2-checks.py, IngestionSqlChecks.java and AnalyticsTiming.java in this directory.

The previous automatic approval rejection for Windows Maven and packaged processes remains outstanding. The H2 checks use the native repository SQL and do not exercise Spring's complete HTTP or Kafka flow. Zero backend JUnit methods ran in this checkpoint. Phase 4.1.5 remains BLOCKED after the historical HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phase 5 remains PARTIALLY COMPLETE. Public deployment is NOT APPROVED.

## Packaged backend checkpoint — 25 November 2026

The existing package lacks IncidentIntelligence, InvestigationMetrics, ServiceNames and V4. The updated artifact check requires each current top-level class, compiled output and the exact migration bytes. No fresh package, runtime migration or investigation test result was obtained. Phase 6 remains PARTIALLY COMPLETE. [Archive evidence and release decision](RELEASE-STATUS.md)

## Latest workspace checkpoint — 25 November 2026

The production access boundary supplies a server-derived principal for new investigation actions. The console applies server permissions to incident actions and preserves read-only outage states. Existing investigation and SSE frontend tests ran in the full 25/25 result. All 82 Java sources compiled. Zero backend tests ran in this checkpoint. PostgreSQL migration execution, concurrent correlation, query timings under representative load and an integrated browser investigation remain UNVERIFIED. Phase 6 remains PARTIALLY COMPLETE. [Release evidence and operator prerequisites](RELEASE-STATUS.md)

**25 November 2026 · PHASE 6 PARTIALLY COMPLETE**

Work resumed in the Windows Sentinel IQ project on the Desktop. It had no Git metadata. The baseline contained the Phase 2 outbox, Phase 3 stream provider, V1–V3, the Phase 4 gate script, RecoveryProbe.java, windows_recovery.py and the Phase 5 records. Source edits were made directly in this workspace. No archive restoration, database upgrade or recovery harness execution took place.

## Evidence and workflow

Correlation now compares trimmed, case-folded service identities. Direct dependencies are decoded from catalog records. The repository prefilters possible catalog rows and the engine checks complete names before assigning dependency weight. A shared trace requires two distinct persisted event IDs with the same trace and environment, including an existing event linked to the candidate incident. The summary is never consulted. Temporal evidence uses the anomaly window end. A candidate must first share a service, direct dependency or persisted trace. Equal scores break by incident ID. A recent same-service fallback retains the anomaly and triggering event. A repeated anomaly ID is ignored after its first durable association.

V4 adds evidence and audit lookup indexes and a singleton transaction lock for cross-service match-or-create. The empty-candidate case also takes the lock. Incident lifecycle writes use the same lock order. On attach, a critical detector signal can raise severity and record the change. Audit notes, lifecycle transitions and updated timestamps share a transaction. Lifecycle notifications are scheduled after commit. Correlation sends a scalar incident snapshot so a notification cannot traverse lazy evidence relationships during serialization. The REST list reads evidence counts in a single grouped query per page. Repeated acknowledgements preserve the first timestamp, including after reopening. No backfill changes past records.

The detail API reads one slice each of evidence and audit history, batches unique event and anomaly IDs for that slice and retains every explanation. The timeline orders by telemetry occurrence, detector window end, evidence insertion or audit insertion as appropriate. Equal timestamps have a stable type/ID tie-break in the UI. Undated legacy entries appear last. Incident duration is elapsed wall time from original detection to current resolution or viewing time, including reopened periods.

### API

| Request | Meaning |
| --- | --- |
| `GET /api/incidents/{id}?evidencePage=0&historyPage=0` | Two independently paged histories. Each page contains at most 100 entries of each kind. `moreEvidence` and `moreHistory` indicate older pages. `relatedEvents` and `relatedAnomalies` correspond to the evidence page. |
| `analysis` on incident detail | Whole-incident ranked service observations, earliest detector measurements for displayed candidates, catalog dependencies between candidates and related incidents. |
| `POST /api/incidents/{id}/notes` | Accepts JSON such as `{"type":"RESOLUTION_SUMMARY","text":"Restored routing and checked the error rate."}`. Types are EVIDENCE_REVIEW, HYPOTHESIS, RESOLUTION_SUMMARY and POST_INCIDENT_REVIEW. Text must contain nonblank content and fit 2,000 characters. Post-incident review requires RESOLVED. |
| Existing lifecycle POST routes | Acknowledge, investigate, resolve and reopen retain their existing routes. Client-supplied actors carry no authority. Without a server principal the audit value is `unauthenticated`. |
| `GET /api/analytics/overview?window=1h` | The additive `investigation` object supports 15m, 1h, 6h and 24h. Unsupported explicit windows return HTTP 400. |

### How to read the analysis

Candidate rank uses distinct linked anomaly count descending, first detector window end ascending (missing last), then normalized service name. Results include up to 50 services, distinct linked event counts and each candidate’s first anomaly metric, observed value and baseline. Window ties for the first observation break by anomaly ID. The first observed service is an investigation lead. The available evidence cannot establish a root cause. Reviewers can append a hypothesis as a separate audit entry.

Related incidents share persisted trace evidence within the same environment and are ordered by distinct shared trace count and ID, up to 10. Impact describes observed services, events and anomalies. Dependency arrows describe configured relationships, including possible historical seeds. The topology highlights a direct edge only when the same unresolved incident in the latest 50 incidents names both endpoints. A node also shows its catalog-wide active incident count. Customer count, downtime, propagation direction and causal probability are unknown.

New empty catalogs seed examples only if explicitly enabled. Existing catalog data is untouched. The UI uses the existing single stream provider and incident query family. Reconnect refreshes active REST queries, including paged detail. Timeline pagination uses offsets. A concurrent insert can shift the boundary between two reads. SSE has no replay guarantee.

## Metric definitions

All windowed counts use an inclusive start and exclusive end. Previous counts use the immediately preceding equal interval. Severity refers to the current stored incident severity. Historical changes that predate this release cannot be reconstructed.

| Metric | Population and calculation |
| --- | --- |
| Incident frequency and severity | Count distinct incident records started in each interval. Group by current severity. The weekly chart uses calendar days in the server time zone. |
| MTTA | Mean minutes from start to first acknowledgement among incidents started in the selected window with a valid acknowledgement before the upper bound. |
| MTTR | Mean minutes from original start to current resolution among currently resolved incidents in that same start cohort with a valid resolution before the upper bound. Reopened, unresolved incidents are excluded. |
| Eligible durations | End at or after start. Zero-duration observations are valid. Missing or reversed pairs are excluded. An empty eligible population returns null plus count zero. The legacy all-time MTTR field retains its existing empty-value convention. |
| Anomaly frequency | Number of persisted anomaly records created in each interval, independent of incident attachment. |
| Affected services and recurrence | Count distinct in-window incidents with linked anomalies for the service, top 50 by count then name. Within-window recurrence is max(count − 1, 0). This measures repeated involvement, not repeated failure of the same cause. |
| Service telemetry reliability | Among events occurring in the window, share below ERROR severity = (samples − ERROR/CRITICAL events) / samples. Show sample counts for up to 50 highest-volume services. No row means no displayed observation. This is an event-level measure, not uptime or an SLA. |
| Volume, errors and latency | Window volume counts normalized events by occurrence. Error rate divides ERROR/CRITICAL by all window events. Latency percentiles use nearest rank on finite, nonnegative latencyMs or latency_ms samples. The UI shows missing latency samples as gaps. |

Counts, sample-eligible means, service impact and candidate ranking run in SQL. The legacy latency JSON is read once per window in a streamed scalar projection and assigned to one bucket per event. The service catalog batches metrics across its requested names. Exact percentiles still use memory proportional to the number of latency observations. The global correlation lock and scans of active membership or configured dependency text require a workload test on PostgreSQL. No load measurements or database query plans were collected.

## Verification record

| Check | Actual outcome |
| --- | --- |
| `npm.cmd test` from frontend | Exit 0. Vitest 4.1.12. Four files, **22 passed, 0 failed, 0 skipped**, final duration 5.68 s. Earlier development runs passed 19 and then 21 tests. |
| `npm.cmd run build` from frontend | Exit 0. TypeScript and Vite 7.3.8. **1,983 modules transformed**, final Vite build 7.97 s. npm warned about an unrecognized http-proxy environment setting. |
| `javac --release 17 -encoding UTF-8 -d <temporary-classes> @<temporary-arguments>` | Exit 0 for all **76** main and test Java files. Arguments supplied every Java source and the cached classpath from target/surefire-reports/TEST-*.xml. Output was in a fresh temporary directory. |
| Backend unit and integration execution | **0 executed**. Maven execution remains subject to the previously denied Windows execution path. No alternate JVM execution path was used to run tests. |
| Database, browser and packaged runtime | No Flyway runtime, PostgreSQL plan, real browser, packaged HTTP, Kafka or restart run. The PostgreSQL script was updated for disposable V4 verification. |

An initial verification dispatch lost its workspace transport before producing process exit codes. A subsequent read-only check recovered the same workspace and confirmed the new files. Only completed runs count above.

New frontend assertions cover investigation loading, HTTP failure and retry, event versus evidence chronology, undated legacy evidence, empty analysis, topology identity and keyboard navigation, time-window selection, zero versus missing duration, draft preservation on failed note submission and paged detail invalidation through the shared stream. These use jsdom and API fixtures.

Backend assertions in source cover distinct persisted same-environment trace IDs, unrelated prefixes, deduplication evidence, exact configured neighbors, concurrent correlation, first acknowledgement, evidence batching/order, unique service impact, earliest observation, review state, server actor attribution, invalid pages/windows/notes, eligible duration means, empty windows and preserving a pre-existing audit entry across V3-to-V4. Their runtime results are unknown.

### Remaining verification

1. Run `mvn test` from backend on an approved runner with resolved dependencies. Verify Flyway upgrades from V3, SQL dialect behavior, lock contention and duplicate suppression.
2. On a newly provisioned empty disposable PostgreSQL database named sentineliq_verification, run `psql -X -v ON_ERROR_STOP=1 -d sentineliq_verification -f docs/engineering/verification/postgres-migrations.sql` from the project root. Exercise the actual application queries and examine plans separately.
3. Exercise detection, notes, severity changes, resolution, reopening and active-query refresh against the packaged backend and browser. Check both themes, an interrupted stream and concurrent investigators.
4. Phase 4.1.5 remains blocked. Last observed packaged ingestion was HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. Phase 5 remains PARTIALLY COMPLETE. The application still needs authentication, authorization, TLS, dependency/image assessment and Docker runtime verification. Public deployment is NOT APPROVED.

## Changed project files

Paths are relative to the inspected Windows project root. Generated Vite output is under frontend/dist. The workspace had no Git history for a commit comparison. No source file was deleted.

### Created (8)

- `backend/src/main/java/io/sentineliq/application/service/IncidentIntelligence.java`
- `backend/src/main/java/io/sentineliq/application/service/InvestigationMetrics.java`
- `backend/src/main/java/io/sentineliq/domain/model/ServiceNames.java`
- `backend/src/main/resources/db/migration/V4__investigation_lookup.sql`
- `backend/src/test/java/io/sentineliq/InvestigationIntegrationTest.java`
- `docs/engineering/verification/PHASE-6.md`
- `frontend/src/features/Investigation.test.tsx`
- `frontend/src/features/incidents/InvestigationPanel.tsx`

### Modified (31)

- `KNOWN-ISSUES.md`
- `README.md`
- `backend/src/main/java/io/sentineliq/api/controller/IncidentController.java`
- `backend/src/main/java/io/sentineliq/api/dto/AnalyticsOverviewDto.java`
- `backend/src/main/java/io/sentineliq/api/dto/IncidentDetailDto.java`
- `backend/src/main/java/io/sentineliq/application/service/AnalyticsService.java`
- `backend/src/main/java/io/sentineliq/application/service/AuditService.java`
- `backend/src/main/java/io/sentineliq/application/service/EventNormalizationService.java`
- `backend/src/main/java/io/sentineliq/application/service/IncidentLifecycleService.java`
- `backend/src/main/java/io/sentineliq/application/service/ServiceCatalogService.java`
- `backend/src/main/java/io/sentineliq/domain/correlation/IncidentCorrelationEngine.java`
- `backend/src/main/java/io/sentineliq/domain/model/EvidenceType.java`
- `backend/src/main/java/io/sentineliq/domain/repository/AnomalyRepository.java`
- `backend/src/main/java/io/sentineliq/domain/repository/AuditLogRepository.java`
- `backend/src/main/java/io/sentineliq/domain/repository/EventRepository.java`
- `backend/src/main/java/io/sentineliq/domain/repository/IncidentEvidenceRepository.java`
- `backend/src/main/java/io/sentineliq/domain/repository/IncidentRepository.java`
- `backend/src/main/java/io/sentineliq/domain/repository/ServiceRepository.java`
- `backend/src/test/java/io/sentineliq/EventIngestionServiceTest.java`
- `backend/src/test/java/io/sentineliq/IncidentCorrelationEngineTest.java`
- `backend/src/test/java/io/sentineliq/IncidentLifecycleServiceTest.java`
- `backend/src/test/java/io/sentineliq/IngestionWriteHealthTest.java`
- `docs/engineering/PROGRESS.md`
- `docs/engineering/verification/postgres-migrations.sql`
- `frontend/src/features/analytics/AnalyticsPage.tsx`
- `frontend/src/features/incidents/IncidentDetailPage.tsx`
- `frontend/src/features/incidents/IncidentsPage.tsx`
- `frontend/src/features/topology/TopologyPage.tsx`
- `frontend/src/hooks/useRealtimeStream.test.tsx`
- `frontend/src/services/api.ts`
- `frontend/src/types/index.ts`

