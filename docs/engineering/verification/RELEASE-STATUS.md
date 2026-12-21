# Release verification through Phase 6

## Operations dashboard and checkout rehearsal

The frontend build and all 31 Vitest tests passed. Maven verified and repackaged the current console with 44 tests passing. The archive checker confirmed that the packaged resources and frontend distribution match the build inputs. The packaged dashboard and its entry assets returned HTTP 200. A committed SSE notification referenced a stored runtime probe. The checkout scenario produced healthy and failed synthetic traffic, followed by an incident with evidence. The 15m, 1h, 6h and 24h APIs returned measured event volume, errors, latency and per-service reliability.

The disposable Windows H2 file accepted writes on the first launch and reopened read-only after forced process termination. The readiness probe correctly rejected it. `Start-SentinelIQ.cmd --demo` passed the same live checks using in-memory H2. Browser rendering, this revision on PostgreSQL and Kafka, and persistent Windows restart remain open.

## 11 December 2026 - live Docker dashboard verified

Two isolated desktop launches of `Start-Live-Demo.cmd` reached `demo ready` at 15:24 IST (ports 55334 and 55335 for this run only). Maven reported 44 tests, zero failures, errors or skips. The PostgreSQL analytics fix reads nullable aggregates with JDBC getDouble and wasNull. Both 15m and 1h overview requests returned HTTP 200 with chart data. V1–V4, write readiness, incident listing, event search, two distinct runtime samples and a subsequent SSE event passed the launcher checks. Each checked sample and SSE event had one normalized row.

Brave displayed a connected dashboard with live database timing and JVM heap measurements from the local backend. This demo does not verify external service traffic, broker outage recovery, the packaged Windows mTLS ingestion gate or forced-exit H2 recovery. Public deployment remains unapproved.

## 11 December 2026 — PostgreSQL dashboard failure

The 10:35 desktop rerun passed all 43 Maven tests (zero failures, errors or skips). All five Compose containers reported healthy. Nginx logged HTTP 200 for system health and HTTP 500 for the dashboard runtime sample request. PostgreSQL returned SQLState 42883, `function lower(bytea) does not exist`, in the optional event search expression. The demo stopped before opening Brave.

Event and incident searches now build predicates only for supplied filters. Added MockMvc coverage for dashboard feeds, trace search and a lower time bound. The launcher records failed API responses and checks incident listing and event search. Current Java compilation and 12 in-memory SQL checks passed via `python docs/engineering/verification/run-h2-checks.py` (exit 0). The 43-test result predates these edits. The new test and PostgreSQL fix still need a Docker rerun.

## 11 December 2026 — desktop demo diagnosis

The 10 December desktop startup log shows 29/29 frontend tests passed and Nginx stream configuration validation passed. Maven ran 43 backend tests with 1 failure, 0 errors and 0 skipped. The Kafka retry test expected a raw send but encountered a pending dead letter for `accepted-copy` from the collision test. Compose startup exited 1 and teardown exited 0 before a dashboard address was allocated.

EventIngestionServiceTest now clears its dedicated in-memory H2 outbox before each method and asserts the queue starts empty in the Kafka retry case. The launcher surfaces Maven errors from Docker build stdout. The updated sources compiled with Java 17 and 12/12 isolated SQL checks passed via `python docs/engineering/verification/run-h2-checks.py` (exit 0). Compose configuration validation passed (exit 0). Rerunning the Docker build and confirming live browser data remain pending. This session was denied Docker engine access.

## 10 December 2026 Docker demo follow-up

Docker Desktop's Linux engine pipe returned permission denied to `docker version --format '{{.Server.Version}}'` (exit 1). The execution policy rejected a request to elevate this read. No containers or browser session were started here.

`Start-Live-Demo.cmd` calls the isolated Compose runner with `--demo`. This mode checks the existing runtime samples, correlates a fresh SSE notification with PostgreSQL and the event API, checks chart volume and opens the console. The demo exits before the separate broker outage exercise. Runtime acceptance and browser rendering remain unverified.

* `python docs/engineering/verification/compose-recovery.py --check-config` passed with exit 0. Four in-memory SSE parser cases passed, covering a valid probe after unrelated messages, an unrelated service, mismatched identity and an incomplete frame.
* In frontend, `npm.cmd test` passed 29/29 in five files, exit 0. `npm.cmd run build` passed, exit 0, 1,984 modules and 6.02 seconds for Vite. npm warned about the environment's http-proxy configuration.
* Analytics and topology now follow the active palette. Dashboard and analytics show individual latency observations and straight segments between adjacent samples. The selected analytics window is covered by an additional assertion.

## 10 December 2026 local dashboard review

The dashboard now shows individual feed results and timestamps during an analytics outage, retains available runtime readings and retries using the existing queries. The display identity placeholder was removed. The simulator link requires OPERATE. The shared stream provider remains the connection owner.

From frontend, `npm.cmd test` passed 29/29 in five files (exit 0). The outage recovery test uses fixture responses. `npm.cmd run build` passed (exit 0, 1,984 modules, Vite 7.16 seconds). The VS Code launch command returned 0. Window visibility was unverified.

During the brief Vite session, GET /dashboard returned 200. Proxied GETs for /api/access, /api/events?size=1 and /api/analytics/overview?range=1h returned 500 with empty bodies. Automatic review rejected both the temporary offline Maven package operation and the Vite browser launch session due to unexpected Visual Studio telemetry. Neither has a confirmed normal exit. Docker engine access was denied. No browser rendering or live Spring sample was verified. The local server session ended. The packaged HTTPS gate remains blocked and public deployment remains unapproved.

## 8 December 2026 local verification

The Vite dashboard returned HTTP 200 on loopback port 5173. Its proxied events GET returned HTTP 500. No live backend sample or browser-rendered telemetry update was verified. This GET is separate from the historical packaged ingestion POST. Docker Compose isolation validation passed. The Desktop CLI launcher could not locate its registry entry. After starting the installed Desktop executable, the engine probe reported permission denied on the Docker Desktop Linux named pipe. No Compose services were started.

The dashboard now uses theme-specific chart colours, updates chart values without reanimating the series, and exposes the selected time window to assistive technology. Light mode uses darker muted text and teal, the primary button uses a theme-specific label colour, and the duplicate font stylesheet was removed.

| Command | Result |
| --- | --- |
| `npm.cmd test` (frontend) | Exit 0, 28/28 across five files, including the dashboard window selection and shared SSE provider |
| `npm.cmd run build` (frontend) | Exit 0, 1,984 modules, Vite build 15.40 seconds |
| `python -m unittest discover -s simulator -p 'test_*.py'` | Exit 0, 4/4 |
| `python docs/engineering/verification/run-h2-checks.py` | Exit 0, 82 Java sources plus two diagnostics compiled, V1–V4 applied to disposable H2, 12/12 SQL checks passed |
| `python docs/engineering/verification/compose-recovery.py --check-config` | Exit 0 |
| `docker version --format '{{.Server.Version}}'` | Exit 1, engine unavailable to this session |

With 25,000 synthetic H2 rows, 8 warmups and 40 measured runs, recentCounts p50/p95 were 1.297/2.320 ms and InvestigationMetrics.measure p50/p95 were 3.799/7.787 ms. These measure local database operations. Full Maven tests, packaged HTTPS acceptance, live broker recovery and forced-exit verification remain outstanding. Public deployment remains unapproved.

**Docker runtime attempt, 30 November 2026.** Docker CLI 29.7.2 and Compose v5.5.1 were present. The disposable project configuration and secure Compose overlay both rendered with exit 0. The secure render used placeholder secret paths. The disposable recovery command exited 1 at its initial engine check before creating any containers or volumes. The active desktop-linux context had no engine pipe. Docker Desktop CLI startup could not find the launcher registry key, and launching the installed Desktop executable returned exit 1. WSL status returned Wsl/E_ACCESSDENIED in this session. The underlying host startup cause is undetermined. The same run passed 28/28 frontend tests, the production frontend build, 12/12 H2 SQL checks and 4/4 simulator tests. No Maven tests or packaged HTTPS acceptance ran.

The latest dashboard distinguishes waiting for the first backend sample, a delayed reading (30 seconds), and a failed refresh with cached data. On 30 November, `npm.cmd test` passed 28/28 and `npm.cmd run build` completed in 6.49 s (Vite, 1,984 modules), both exit 0. The disposable Compose recovery check now requires two distinct runtime samples through the dashboard API and verifies their normalized PostgreSQL rows. Its configuration validation passed. Runtime execution remains pending because the Docker Desktop Linux engine pipe was unavailable. The approved Maven and packaged HTTPS gates remain open.

On 30 November the frontend passed 27/27, its production build passed, and npm audit reported zero findings. Current-source H2 diagnostics and simulator checks also passed. Read-only archive inspection confirmed the workspace still contains the stale JAR. The approved Windows build and packaged acceptance remain BLOCKED. Docker runtime was unavailable. [Rerun evidence](PHASE-6.md#30-november-2026-rerun)

## Recovered Windows source and dashboard build

The final 26 November frontend tests and build passed. The H2 SQL checks and analytics timing also passed. The full backend test suite, newly packaged JAR and mutual-TLS HTTP acceptance still require an approved Windows runner. The last observed packaged POST returned HTTP 500. PostgreSQL and live broker recovery still require runtime verification. Public deployment is NOT APPROVED. [Detailed evidence](PHASE-6.md#recovered-workspace-verification)

## Phase 4.1.5 handoff update — 26 November 2026

The Windows procedure now retains Maven stdout, stderr and the native exit code alongside maven.log and the transcript. The HTTPS recorder distinguishes credential setup failure from receipt of an HTTP response. A request failure and a subsequent shutdown failure produce separate records under the same phase. [Evidence filenames and interpretation](APPROVED-RUNNER.md)

Phase 4.1.5 remains **BLOCKED** pending the approved packaged run. This update received static validation only. The last observed packaged ingestion response remains HTTP 500.

## Packaged backend recovery — 25 November 2026

**BLOCKED. Source-to-JAR mismatch diagnosed and still present on disk.** The retained Phase 2 log records Spring Boot 3.5.16 repackaging backend/target/sentineliq-backend-1.0.0.jar on 23 November 2026. It names the companion .jar.original as the pre-repackage artifact, and reports 16 passing tests for that historical build. The executable and original each contain the same 75 application class entries, the old POM, two application YAMLs, two migrations and six static assets. Old target/classes also lacks V3 and V4. Its V1/V2 bytes match source. Its application.yml and application-prod.yml differ from source. The current application-compose-local.yml is absent. The ten missing top-level classes are itemized in the [full 312-entry archive inventory](PACKAGE-INVENTORY.json).

| Artifact already on disk | Size | SHA-256 |
| --- | ---: | --- |
| sentineliq-backend-1.0.0.jar | 81,316,154 bytes | `ab7e4b2f204cfe6cf414478da25235bf8dce4ad74b9840c7d10af1d1484c001a` |
| sentineliq-backend-1.0.0.jar.original | 351,427 bytes | `67bd29f89ff219968088f2b1b8f2eebe1964f0abafc1e5e1038d086b9f3f5cc1` |

The executable contains 75 nested runtime libraries and uses JarLauncher with io.sentineliq.SentinelIqApplication. The project has one Maven POM, one backend target and no reactor modules. Java 17 compilation reads src/main/java. The POM includes src/main/resources and ../frontend/dist under static. The Boot parent defines application-property filtering and repackage. No application Java or SQL exclusion was found. Spring runtime profiles select configuration after packaging. The project and artifact both use version 1.0.0, so the filename cannot establish freshness. Later standalone Java compilations did not package their output. The historical JAR's embedded POM also predates the current dependency version overrides.

The approved handoff now stages and hashes the current Maven inputs, keeps the workspace target intact, runs Maven verify and checks the packaged bytes against the staged POM, compiled output, migration/configuration sources and built frontend. The secured gate uses the prod transport, pinned test certificates and one disposable H2 file across graceful restart. Assertions and prerequisites are listed in the [Windows runbook](APPROVED-RUNNER.md). No application code, migration or runtime configuration changed in this checkpoint.

**Fresh evidence:** Read-only archive inspection, module/profile/resource inspection, parser checks for both PowerShell scripts, Python syntax validation of the single-request recorder and `javac --release 17 --add-modules jdk.attach -d <temp> docs/engineering/verification/GracefulGateStop.java` succeeded. Only the shutdown helper compiled. **0 backend tests executed**, including ProductionHttpsTest. No fresh Maven command, JAR, HTTP status/body, mTLS session, SQL state snapshot, duplicate count or restart result. The approved runner is unavailable in this session. Previous automatic review denied Maven and packaged startup for unexpected outbound Visual Studio telemetry. The default local dependency cache also lacks the currently pinned PostgreSQL 42.7.14, Tomcat core 10.1.62 and Jackson BOM 2.21.7 artifacts. No denied command was retried. No frontend work was repeated.

Last packaged POST remains HTTP 500. Its historical cause was H2 rejecting the receipt INSERT as read-only (90097). Updating the artifact is necessary to test the current source and insufficient to prove that write failure is resolved. Phase 4.1.5 is BLOCKED, Phase 4.2 and Windows forced-exit recovery are UNVERIFIED, Phases 5 and 6 remain PARTIALLY COMPLETE, and public deployment is NOT APPROVED.

### Files and checks for this packaged-backend checkpoint

Updated six records: RELEASE-STATUS.md, APPROVED-RUNNER.md, DEPLOYMENT.md and PHASE-4.md through PHASE-6.md. Updated packaged-http-gate.ps1 and check-package.ps1. Added PACKAGE-INVENTORY.json, packaged-https-request.py and GracefulGateStop.java under docs/engineering/verification. The earlier 57-file inventory below belongs to the earlier engineering checkpoint.

| Fresh local check | Exit | Result |
| --- | ---: | --- |
| Read-only Python zipfile/hashlib comparison of the executable, original and current source | 0 | All 312 ZIP entry names and CRCs verified. Application, migration, configuration and static payload bytes matched the pre-repackage archive. Hash and absent classes matched PACKAGE-INVENTORY.json. |
| PowerShell Language.Parser.ParseFile on both updated .ps1 files | 0 | Zero parser errors. Scripts were not executed. |
| Python ast.parse on packaged-https-request.py, XML parse of backend/pom.xml and local documentation link checks | 0 | Passed. 72 main Java sources and ten test classes counted. |
| Java 17 compilation of GracefulGateStop.java with jdk.attach | 0 | Helper compiled. No attach, JVM shutdown, backend test or packaged launch took place. |

## Decision on 25 November 2026

**Public deployment NOT APPROVED.** The Windows workspace contains the outbox, write readiness, shared stream, investigation features and Flyway V1–V4. The JAR available to launch predates those source changes. No current packaged backend served a successful request during this checkpoint. No existing database, volume, permissions or migration was modified.

| Gate | Status | Evidence still required |
| --- | --- | --- |
| 4.1.5 packaged HTTP | BLOCKED | On the approved Windows runner build from fresh source, submit over HTTP, verify committed receipt and matching pending bytes, gracefully reopen the same disposable DB, then verify automatic normalization and duplicate suppression. Last observed packaged POST was HTTP 500. |
| 4.2 integration | UNVERIFIED | Real backend, PostgreSQL, Kafka, Nginx and browser through ingestion, investigation, SSE disconnect/reconnect and recovery. |
| Windows forced termination | UNVERIFIED | Same-file read-write reopen, automatic pickup, exactly one normalized row, incident counts, stream and rendered dashboard. The historical pre-termination receipt and payload remain recorded in Phase 4. |
| Phase 5 | PARTIALLY COMPLETE | Fresh backend tests and security scans, real mTLS deployment, authorization and runtime operations. |
| Phase 6 | PARTIALLY COMPLETE | Backend tests, actual V4 execution with PostgreSQL, concurrent ingestion/correlation, analytics correctness and timing under representative load, integrated browser workflow. |

## What changed

- The prod listener requires a trusted client certificate. A SHA-256 leaf fingerprint maps to explicit READ, INGEST, INVESTIGATE, RESOLVE and OPERATE grants. Handlers enforce required permissions. Unmapped handlers deny access. Incident actors come from the authorized principal. Mutation requests carry an intent header and browser origins are checked. The packaged console and production SSE share the HTTPS origin. Configuration and certificate rotation are described in the [deployment instructions](../DEPLOYMENT.md).
- The console reads its grants from the server. Lookup failure leaves mutations unavailable. Explicit authentication/authorization denial displays an access error. The app keeps one realtime provider. A reader regression checks that incident mutation controls stay hidden. There is no SSE replay guarantee.
- Replayed transport data uses the authoritative committed payload. Repeated malformed deliveries get a stable quarantine key. Kafka workers service normalization separately from publication and stop the transport batch after failure. Acknowledged raw payloads remain recoverable until consumer handoff. Broker wait times are bounded. Sustained throughput and worst-case backlog delays still require a broker run.
- The secure Compose overlay uses Nginx TCP forwarding, secret mounts and a single loopback TLS port. Dev mode retains the HTTP proxy. Image builds include frontend tests and backend Maven verification. The Python simulator supports client credentials and validates the server and response. A new opt-in disposable Compose verifier records SQL, HTTP and broker recovery evidence on a capable engine.
- The Windows gate inspects the built classes, console assets and V1–V4 and uses the packaged H2 driver. The local launcher calls the same read-only checker before startup. The earlier direct JDBC tests established the effective-writability mechanism on the tested H2 file (SQLState 90097). They do not establish packaged commit or restart.

## Commands and results

Commands run from the workspace root unless a directory is specified. Temporary compiler paths and ephemeral test credentials are omitted.

| Command or inspection | Exit | Observation |
| --- | ---: | --- |
| frontend: `npm.cmd test` | 0 | 25 passed in 5 files, zero failed/skipped, 4.35 s. The earlier run caught a missing grant shape in the app fixture. Response validation and the fixture were corrected. |
| frontend: `npm.cmd run build` | 0 | TypeScript and Vite production build, 1,984 transformed modules, Vite 7.10 s. Generated assets are under frontend/dist. |
| frontend: `npm.cmd audit --json --fetch-retries=0 --fetch-timeout=12000` | 0 | Zero findings across 298 dependencies. npm reported a deprecated http-proxy configuration warning. |
| `python -B -m unittest discover -s simulator -p test_simulator.py -v` | 0 | 4 passed, 0 failures/errors/skips, 1.200 s. A real loopback TLS test peer checked the Python producer. The initial fixture CA lacked a key usage extension. Its certificate was corrected before the passing run. |
| `python simulator/simulator.py --help` | 0 | CLI help rendered. |
| `javac --release 17 -encoding UTF-8 -d <temp> @<args>` | 0 | 82 main and test Java files compiled against available cached libraries. Fresh Maven resolution and execution of Java tests remain outstanding. |
| `docker compose config -q` and `docker compose -f docker-compose.yml -f docker-compose.secure.yml config -q` | 0 each | Both rendered with disposable environment values. Static checks covered development/production profiles, loopback bindings, four secure secret mounts and internal readiness. |
| `python docs/engineering/verification/compose-recovery.py --check-config` | 0 | Disposable project layout validated. No runtime steps executed. |
| `docker version --format '{{.Server.Version}}'` | 1 | Docker Desktop Linux engine pipe unavailable. No image build, runtime scan, outage or recovery result. |
| PowerShell parser on check-package.ps1 and packaged-http-gate.ps1 | 0 | Both parsed without syntax errors. |
| `powershell.exe -NoProfile -File docs/engineering/verification/check-package.ps1 -Path backend/target/sentineliq-backend-1.0.0.jar` | 1 | AuthorizationManager denied execution before the checker ran. No Java launch or package assertion occurred. |

Independent ZIP inspection of the existing JAR found 75 packaged libraries and migrations V1 and V2. IngestionWriteHealthIndicator, IncidentIntelligence and CertificateAccess are missing. SHA-256 is `ab7e4b2f204cfe6cf414478da25235bf8dce4ad74b9840c7d10af1d1484c001a`. Historical advisory matching recorded 31 matches across eight old libraries. The resolved backend graph and actual container images still need fresh scans. Historical browser fixture results and the 22-test frontend record remain in the earlier phase documents.

## Remaining operator requirements

1. Use an approved Windows runner with JDK 17 and keytool, Maven dependencies and permission for disposable TLS, H2 and embedded Kafka tests. Run the packaged procedure once from a clean copy with the current frontend built. Retain Surefire XML, the actual JAR hash, HTTP bodies, SQL observations and both graceful exit codes. [Packaged verification command and prerequisites](APPROVED-RUNNER.md)
2. On a disposable Docker Linux engine, execute `python docs/engineering/verification/compose-recovery.py --run`. Check migrations and indexes, rollback, duplicate delivery and concurrency. Test the secure Compose overlay separately with real grants for each role, expiry/revocation, unauthorized mutations, SSE and browser navigation. Measure API and analytics load using the real deployment.
3. Scan the resolved backend dependencies and final image digests, triage reachable advisories and review certificate issuance, secret rotation and internal transport. Keep the Windows forced-exit test separate and explicitly authorized. No new approval for previously denied Maven, packaged or browser operations was available here.

## Workspace file inventory

The workspace has no Git metadata. The following inventory records implementation and documentation files touched in this work. Generated frontend assets are excluded. The existing investigation implementation, V1–V4 migrations and the two Windows recovery harness files were preserved. No source deletions were made.

- `.dockerignore`
- `KNOWN-ISSUES.md`
- `README.md`
- `Start-SentinelIQ.cmd`
- `backend/src/main/java/io/sentineliq/api/controller/AnalyticsController.java`
- `backend/src/main/java/io/sentineliq/api/controller/AnomalyController.java`
- `backend/src/main/java/io/sentineliq/api/controller/ConsoleController.java`
- `backend/src/main/java/io/sentineliq/api/controller/EventController.java`
- `backend/src/main/java/io/sentineliq/api/controller/IncidentController.java`
- `backend/src/main/java/io/sentineliq/api/controller/IngestionController.java`
- `backend/src/main/java/io/sentineliq/api/controller/ServiceCatalogController.java`
- `backend/src/main/java/io/sentineliq/api/controller/SimulatorController.java`
- `backend/src/main/java/io/sentineliq/api/controller/StreamController.java`
- `backend/src/main/java/io/sentineliq/api/controller/SystemHealthController.java`
- `backend/src/main/java/io/sentineliq/application/pipeline/EventOutbox.java`
- `backend/src/main/java/io/sentineliq/application/pipeline/EventPipelineDispatcher.java`
- `backend/src/main/java/io/sentineliq/application/pipeline/RawEventConsumer.java`
- `backend/src/main/java/io/sentineliq/application/service/EventIngestionService.java`
- `backend/src/main/java/io/sentineliq/config/access/AccessController.java`
- `backend/src/main/java/io/sentineliq/config/access/CertificateAccess.java`
- `backend/src/main/java/io/sentineliq/config/access/ProductionAccessConfig.java`
- `backend/src/main/java/io/sentineliq/config/access/RequiresAccess.java`
- `backend/src/main/resources/application-compose-local.yml`
- `backend/src/main/resources/application-prod.yml`
- `backend/src/main/resources/application.yml`
- `backend/src/test/java/io/sentineliq/EventIngestionServiceTest.java`
- `backend/src/test/java/io/sentineliq/ProductionHttpsTest.java`
- `backend/src/test/java/io/sentineliq/config/access/CertificateAccessTest.java`
- `docker-compose.secure.yml`
- `docker-compose.yml`
- `docs/engineering/DEPLOYMENT.md`
- `docs/engineering/PROGRESS.md`
- `docs/engineering/verification/APPROVED-RUNNER.md`
- `docs/engineering/verification/PHASE-4.md`
- `docs/engineering/verification/PHASE-5.md`
- `docs/engineering/verification/PHASE-6.md`
- `docs/engineering/verification/RELEASE-STATUS.md`
- `docs/engineering/verification/check-package.ps1`
- `docs/engineering/verification/compose-recovery.py`
- `docs/engineering/verification/packaged-http-gate.ps1`
- `frontend/src/app/App.tsx`
- `frontend/src/components/layout/Header.tsx`
- `frontend/src/components/layout/Sidebar.tsx`
- `frontend/src/features/Investigation.test.tsx`
- `frontend/src/features/incidents/IncidentDetailPage.tsx`
- `frontend/src/features/incidents/IncidentsPage.tsx`
- `frontend/src/features/incidents/InvestigationPanel.tsx`
- `frontend/src/hooks/useAccess.test.tsx`
- `frontend/src/hooks/useAccess.tsx`
- `frontend/src/hooks/useRealtimeStream.test.tsx`
- `frontend/src/services/api.ts`
- `infra/docker/Dockerfile.backend`
- `infra/docker/Dockerfile.frontend`
- `infra/nginx/nginx.conf`
- `infra/nginx/tls-stream.conf`
- `simulator/simulator.py`
- `simulator/test_simulator.py`

## Local retest on 20 December 2026

This update supersedes the earlier Windows forced-termination result for the current desktop build. The 36 frontend and 50 backend tests passed. On Windows, `windows_recovery.py` verified that a pending raw event survived a forced stop, normalized once after reopening the same file, and stayed deduplicated. A new event was written and received over SSE. The package checker and secure Compose configuration checks passed. The HTTP dashboard was exercised separately with synthetic telemetry. PostgreSQL, broker, cache and gateway integration still require a running stack.
