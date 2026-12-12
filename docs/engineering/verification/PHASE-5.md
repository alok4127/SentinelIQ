# Phase 5 hardening and verification

## Packaged backend checkpoint — 25 November 2026

The stale JAR lacks all four current access-control classes. The secured handoff now requires the HTTPS regression's passing Maven report, a verified fresh archive, positive and negative certificate/grant checks and recorded HTTP bodies. Zero backend tests and no packaged HTTPS requests ran in this checkpoint. Phase 5 remains PARTIALLY COMPLETE. Public deployment is NOT APPROVED. [Archive evidence and release decision](RELEASE-STATUS.md)

## Latest workspace checkpoint — 25 November 2026

Production now has certificate authentication and explicit operation grants in source. Local profiles remain intended for trusted development. The new Spring HTTPS integration test compiled. Executing it, resolving and scanning the actual Maven graph, scanning runtime images and testing the TLS deployment remain outstanding. Compose's development and production configurations validated. The final frontend suite passed 25/25 and the build succeeded. Public deployment is NOT APPROVED. Phase 5 remains PARTIALLY COMPLETE. [Release evidence and operator prerequisites](RELEASE-STATUS.md)

## Decision

The Windows workspace was available again on 25 November 2026. Source inspection confirmed the outbox, shared SSE provider, write indicator, operator handoff and both recovery harness files. This working directory has no Git metadata. The inventory below records edits during the implementation and the resumed pass. Deployment approval remains pending.

## Implementation

- The REST layer distinguishes bad input, oversized batches and framework HTTP errors. A server-generated request ID connects client error reports with logs. Ingestion counts accepted, duplicate and rejected items. The 1,000-item limit applies after JSON parsing. A direct backend deployment still needs a transport-level request-size limit.
- Failed dispatch retains its database row. Retry delay increases from five seconds to at most five minutes. The system endpoint counts outstanding work and rows with earlier failures. Simulator shutdown releases its scheduler. Unmeasured component probe times are omitted.
- Event, incident and anomaly lists use deterministic pagination. Service detail requests filter anomalies in the database before pagination. The additive V3 index covers service and chronological anomaly lookup. V1 and V2 were preserved.
- Data screens offer retry on initial failure and indicate stale cached data after refresh failure. Active incident totals include investigating incidents. Unknown incident counts use a placeholder. The topology identifies sample dependencies. Settings expose labeled controls and the stored motion preference is applied at startup.
- One tab-level SSE provider owns the connection. During a prolonged outage the saved resync interval refreshes active event-related queries without cancelling in-flight reads. A successful reconnect triggers the existing coalesced REST refresh and stops fallback polling. The server has no replay store.
- Compose requires a supplied PostgreSQL password, binds host ports to loopback, rotates JSON logs and orders startup using PostgreSQL, Kafka and write-aware backend health checks. Nginx uses an unprivileged runtime on port 8080 and proxies SSE without a WebSocket upgrade. Java build and runtime images target 17. Local H2 settings and existing volume names are preserved.

## Commands and evidence

| Working directory | Command | Exit | Result |
| --- | --- | ---: | --- |
| frontend | npm.cmd audit --json (original lockfile) | 1 | 7 findings, comprising 4 moderate, 1 high and 2 critical |
| frontend | npm.cmd install --save-dev vite@7 vitest@4 @vitejs/plugin-react@5 | 0 | Updated development toolchain, 2 moderate findings remaining |
| frontend | npm.cmd install react-router-dom@7 | 0 | Updated router and lockfile |
| frontend | npm.cmd audit --json | 0 | 0 reported vulnerabilities across all audited severity levels |
| frontend | npm.cmd test | 0 | 2 files, 12 passed, 0 failed, 0 skipped |
| frontend | npm.cmd run build | 0 | TypeScript and Vite production bundle, 1,982 modules |
| root | javac --release 17 -encoding UTF-8 @classpath -d TEMP_CLASSES @sources | 0 | All 72 main and test Java files compiled. Argument files used the cached Surefire dependency classpath and the current source paths. Output was temporary. |
| root | docker compose config -q | 0 | Disposable validation credential set in the command environment |
| root | docker compose config --format json | 0 | Inspected published port host addresses and healthy dependency conditions in memory |
| root | docker compose config -q | 1 expected | Empty POSTGRES_PASSWORD rejected before startup |
| root | docker info --format "{{.ServerVersion}}" | 1 | Docker Desktop Linux engine pipe unavailable at the runtime check |

Vitest covers Strict Mode, connection ownership, navigation, cleanup, backoff, incident identity, message handling, coalesced invalidation and reconnect. Added tests cover prolonged outages and a system-health page moving from loading to failure to a successful retry with measured counts. These use a browser DOM test environment.

Four additional backend regression methods exercise malformed JSON with a correlated 400 response, oversized batches, invalid page size, and capped retries with isolation of a second processable event. The existing migration readiness regression now expects V3 and still checks V2. Backend unit/integration tests executed this phase: zero. Java compilation has no runtime assertion results.

## Changed source and documentation

Paths in each group are relative to the indicated directory.

- Root: .env.example, docker-compose.yml, README.md, KNOWN-ISSUES.md.
- infra: docker/Dockerfile.backend, docker/Dockerfile.frontend, nginx/nginx.conf.
- backend/src/main/java/io/sentineliq/api/controller: GlobalExceptionHandler.java, IngestionController.java, IncidentController.java, EventController.java, AnomalyController.java.
- backend/src/main/java/io/sentineliq: config/RequestDiagnosticsFilter.java (new), config/CorsConfig.java, domain/repository/AnomalyRepository.java, application/pipeline/EventPipelineDispatcher.java, application/service/SimulatorEngine.java, application/service/SystemHealthService.java.
- backend/src/main/resources: application.yml, application-prod.yml, db/migration/V3__service_anomaly_pagination.sql (new).
- backend/src/test/java/io/sentineliq: IngestionWriteHealthTest.java, EventIngestionServiceTest.java.
- frontend: vite.config.ts, package.json, package-lock.json. The production build regenerated dist/index.html and hashed assets.
- frontend/src: components/QueryError.tsx (new), components/layout/Sidebar.tsx, services/api.ts, stores/useUiStore.ts, hooks/useRealtimeStream.ts, hooks/useRealtimeStream.test.tsx.
- frontend/src/features: analytics/AnalyticsPage.tsx, anomalies/AnomaliesPage.tsx, dashboard/DashboardPage.tsx, events/EventsPage.tsx, incidents/IncidentDetailPage.tsx, incidents/IncidentsPage.tsx, services/ServiceDetailPage.tsx, services/ServicesPage.tsx, simulator/SimulatorPage.tsx, systemhealth/SystemHealthPage.tsx, systemhealth/SystemHealthPage.test.tsx (new), topology/TopologyPage.tsx, settings/SettingsPage.tsx.
- docs/engineering: PROGRESS.md and verification/PHASE-5.md (new). Phase 4 historical evidence and the approved-runner procedure are preserved.

## Release gates

1. On an approved Windows runner execute the full Maven suite, build a fresh packaged application and follow APPROVED-RUNNER.md. Confirm Flyway V3 as well as V1/V2. The previous runner rejected Maven and packaged launches due to unexpected outbound Visual Studio telemetry. The last observed packaged POST was HTTP 500. HTTP acceptance, receipt/outbox correspondence, graceful restart, automatic pickup and duplicate suppression remain open.
2. On isolated infrastructure verify PostgreSQL migrations, image startup and privileges, broker recovery and database-backed processing. Scan backend dependencies and images. Confirm TLS and authenticated, authorized access before exposure. The application has no authentication or role checks.
3. Exercise all routes in a real browser against the running backend in both themes, including downtime, simulator traffic and active incident changes. Measure query plans, backlog growth and throughput under load. Phase 4.2 remains unverified.
4. Windows forced-exit recovery remains UNVERIFIED. The previous pre-termination receipt and pending payload and the JDBC write-readiness tests do not establish post-restart read-write access, exactly-once persistence, incident counts or SSE/dashboard consistency. No recovery harness was run and no database or ACL was changed.

## Browser outage check

A temporary loopback-only HTTP server served the final frontend/dist bundle with explicit HTTP 503 responses on /api. Standalone headless Chrome exited 2147483651 before rendering the first route (wrapper exit 1). The in-app browser subsequently displayed the expected retry or error text on eight routes: dashboard, incident list, incident detail, events, anomalies, services, service detail and analytics. The dashboard also displayed Disconnected for SSE.

Navigation to topology then returned ERR_CONNECTION_REFUSED. Automatic approval review rejected further interaction with the local browser-test process because of unexpected outbound Visual Studio telemetry with an unknown payload. Verification stopped. Topology, simulator, system health and settings have no fresh real-browser result. System health has passing Vitest route coverage. This exercise used an explicit 503 fixture and did not issue a packaged ingestion request or demonstrate recovery, live data or end-to-end backend behavior.
## Final verification and security decision

**PHASE 5 PARTIALLY COMPLETE. Public deployment is NOT APPROVED.** The recovered Windows workspace contains the Phase 2 outbox, Phase 3 provider, Phase 4.1.6 handoff, both recovery harnesses and the final Phase 5 source edits. Git metadata is absent. Historical results above are retained.

| Final verification | Exit | Result |
| --- | ---: | --- |
| npm.cmd test in frontend | 0 | 15 passed, 0 failed, 0 skipped in 3 files. |
| npm.cmd run build in frontend | 0 | 1,982 modules transformed. |
| npm.cmd audit --json in frontend | 0 | Zero findings. npm warned about the existing http-proxy configuration. |
| docker compose config -q with a temporary validation password | 0 | Static configuration rendered. The earlier missing-password negative test remains historical. |
| docker info --format "{{.ServerVersion}}" | 1 | Linux engine pipe unavailable. |
| docker scout version | 0 | 1.24.0. |
| docker scout cves registry://IMAGE --platform linux/amd64 --format only-packages | 1 for each | Docker login required for eclipse-temurin:17-jre-alpine and nginxinc/nginx-unprivileged:stable-alpine. Neither image nor its OS packages were cleared. |
| OSV querybatch against public Maven coordinates | 0 | Old JAR, 74 of 75 libraries mapped, 31 advisory matches across eight libraries. See [dependency inventory](PHASE-5-DEPENDENCIES.md). |
| mvn.cmd test | Blocked before launch | Zero backend tests executed. The previous Java 17 compile of 72 files predates final edits. |

The three new DOM cases exercise Topology and Simulator during 503, retry and a failed background refresh, plus Settings theme switching offline. System Health retry is covered by the existing test. Eight routes previously passed a real-browser outage fixture. Neither those results nor the DOM tests certify the four remaining browser routes, responsive layouts, live traffic or real-backend recovery.

Additional backend assertions cover counter deltas, correlation of a generated request ID with a rejection log and anomaly filtering before pagination with tied timestamps. These require the approved Maven suite. Package upgrades in the POM require resolution and a fresh artifact. Automatic review rejected the attempted follow-up dependency audit and disposable PostgreSQL setup due to unexpected outbound Visual Studio telemetry of unknown content. The earlier Maven, packaged-app and local browser-test restrictions remain in effect.

The PostgreSQL regression at postgres-migrations.sql requires a newly provisioned empty database named sentineliq_verification. From the project root on the approved host, run:

    psql -X -v ON_ERROR_STOP=1 -d sentineliq_verification -f docs/engineering/verification/postgres-migrations.sql

All three SQL include paths resolved in static inspection. The script checks the V3 index, filtered pagination and receipt rollback. No PostgreSQL migration, Flyway execution, JDBC connection or write-readiness result was obtained here. No real Kafka producer/consumer, assignment, outage, restoration, DLQ or graceful-shutdown result was obtained. No new injected-failure run took place. Docker runtime and Nginx reverse-proxy behavior are unverified.

### Deployment access boundary (design only)

The API has no authentication or authorization. Incident endpoints accept caller-supplied actor values. Only a verified identity can provide trustworthy audit attribution. No identity provider, application registration, role mapping or TLS trust was supplied.

| Operation | Proposed access |
| --- | --- |
| Dashboard data, incident detail and SSE | dashboard.read |
| POST /api/ingest/events | Producer identity with telemetry.write |
| Acknowledge or investigate | incident.ack |
| Resolve or reopen | incident.resolve |
| Simulator controls, operational diagnostics and actuator metrics | operations.admin |
| Orchestrator readiness | Restricted internal probe identity or network |

Use an OIDC gateway with authorization code and PKCE, server-side sessions and Secure, HttpOnly, SameSite cookies for the same-origin UI and its EventSource. Require CSRF and origin checks on session-authenticated mutations. Validate issuer, audience, expiry and signature for producer access tokens. Rotate session IDs and signing keys, expire sessions and terminate SSE access on expiry. Keep credentials in a deployment secret manager. Derive incident actors from the verified subject, strip untrusted identity headers and prevent direct backend access around the gateway. Use TLS across trust boundaries. Deny unmatched routes. Verify 401 for invalid identity, 403 for insufficient rights, per-operation scopes, CSRF, audit actor spoofing and SSE expiry before release.

Final-pass files comprise backend/pom.xml, backend/src/test/java/io/sentineliq/EventIngestionServiceTest.java, infra/docker/Dockerfile.frontend, frontend/src/features/RouteAvailability.test.tsx, docs/engineering/verification/postgres-migrations.sql and docs/engineering/verification/audit-packaged-dependencies.py. The verification bundle also includes PHASE-5-DEPENDENCIES.md, this file, README.md, KNOWN-ISSUES.md and docs/engineering/PROGRESS.md.

Phase 4.1.5 is blocked pending an approved Windows runner. The last observed packaged POST returned HTTP 500. Same-database graceful restart, automatic pickup and deduplication remain open. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED.
### Workspace readback

The final source and all five engineering/deployment records were read back after reconnection. A strict XML parse initially failed with exit 1 because a blank line preceded the XML declaration in backend/pom.xml. Removing the leading CRLF corrected the defect; XML parsing then exited 0. Java 17 compilation of the current 72 main and test source files exited 0 using javac --release 17 -encoding UTF-8 -d TEMP_CLASSES @args with the cached Surefire classpath. This covers source compilation against the previous dependency graph. Maven resolution of the new versions and execution of the tests remain blocked. No denied operation was retried.
