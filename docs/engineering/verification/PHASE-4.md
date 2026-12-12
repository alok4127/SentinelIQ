# Phase 4 verification — 24 November 2026

## Windows handoff failure evidence — 26 November 2026

The release script now retains separate Maven streams and the native exit code, records TLS credential setup failures before a response exists, and preserves both the primary error and any subsequent graceful-shutdown error. Request JSON, JVM logs and the console transcript stay in the same run directory. [Operator evidence guide](APPROVED-RUNNER.md)

Phase 4.1.5 remains **BLOCKED** pending the approved packaged run. This update received static validation only. The last observed packaged ingestion response remains HTTP 500.

Static checks on 26 November returned exit 0. Windows PowerShell 5.1.26100.10068 parsed packaged-http-gate.ps1 and check-package.ps1 with zero parser errors. Python parsed the HTTPS recorder and checked the evidence-writing paths, primary/shutdown error handling, acceptance-check ordering and local documentation links. Backend tests executed: 0. No Maven invocation, packaged process, HTTP request or database operation occurred.

## Packaged backend checkpoint — 25 November 2026

The old JAR and its pre-repackage original both match the Phase 2 build log and contain only V1/V2. The approved procedure now builds in an empty staged target and can exercise a prod mutual TLS listener against disposable file-backed H2. No new packaged build, HTTP, receipt, outbox or restart evidence was obtained. Last observed HTTP 500 and historic H2 error 90097 still stand. Phase 4.1.5 is BLOCKED. Phase 4.2 and Windows forced-exit recovery are UNVERIFIED. [Archive evidence and release decision](RELEASE-STATUS.md)

## Latest workspace checkpoint — 25 November 2026

The local launcher and approved-runner script now check for current classes, V1–V4 and bundled assets. The handoff uses the H2 driver embedded in the fresh artifact. The installed archive still contains only V1 and V2. Both scripts passed parser validation. Windows denied execution of the read-only checker. The packaged gate and forced-exit harness were not run. The earlier JDBC SQLState 90097 diagnosis and two direct regression results stand. Phase 4.1.5 remains BLOCKED after the last HTTP 500. Phase 4.2 and Windows forced-exit recovery remain UNVERIFIED. [Release evidence and operator prerequisites](RELEASE-STATUS.md)

## Baseline

The Windows working copy contains the backend, frontend, Python CLI simulator, Compose definition, Dockerfiles and Nginx proxy. Git status returned "not a git repository". The V2 outbox migration, dispatcher, raw consumer, shared React stream provider, its tests and Phase 3 production assets were present. Both Windows recovery harness files remain in this directory. No archive was extracted.

## Commands and evidence

| Check | Result |
| --- | --- |
| frontend: npm test | Vitest 1.6.1, 10 passed, zero failed, one suite. Duration 5.98 s. |
| frontend: npm run build | TypeScript and Vite 5.4.21 succeeded. 2,158 modules transformed. Vite reported 10.37 s. |
| backend: mvn -o test | Review interrupted execution. Five fresh Surefire XML reports contained 14 tests, zero failures, errors or skips. Detector 3, ingestion 8, correlation 1, lifecycle 1, Kafka 1. PendingRecoveryTest's two passing results came from the older Phase 2 run. No Phase 4 Maven success exit was established. |
| docker compose config -q | Passed with an obsolete version-field warning. |
| docker info | Docker Desktop Linux engine named pipe unavailable. PostgreSQL, Nginx, Kafka volume persistence and container health were not exercised. |
| Packaged local application and HTTP POST /api/ingest/events | In a temporary working directory, Flyway initially applied V1 and V2. On a later application start against that test file, POST returned HTTP 500. H2 explicitly rejected the ingestion receipt INSERT as read-only. No success inferred from server startup, SELECT queries or the SSE greeting. |
| Production frontend in a real browser | A loopback HTTP fixture served frontend/dist plus controlled REST responses and an SSE socket. Twelve routes rendered their expected page headings: dashboard, incidents, incident detail, services, service detail, analytics, events, anomalies, topology, system health, settings and simulator. |
| Real browser, fixture SSE | Dashboard initially showed Connected and 0 events. After one named EVENT_INGESTED frame it rendered the supplied message and 1 event. Following fixture shutdown the Header and Dashboard both showed disconnected. No error-level entries returned by the browser log query. Reconnection to the fixture was not demonstrated. A separate headless Chrome attempt timed out before its debugging port opened. |

The suite covers concurrent duplicate IDs, mixed batches, transaction rollback, quiet services and separate detector/correlation/lifecycle tests. KafkaPipelineTest used a real embedded broker and checked normalized storage and a completed dead letter. The failure/retry tests injected a failed producer future or detector exception. There is no observed real broker outage and recovery, real database reconnection, or uninterrupted HTTP-to-database-to-browser run. The browser fixture had no simulator or normalization worker. No backend throughput, API latency percentiles or sustained resource measurements were obtained. The planned 500-event workload never reached the measurement stage.

Automatic review identified unexpected outbound Visual Studio telemetry with an undetermined payload and rejected further packaged application execution. The same restriction subsequently stopped the browser fixture. The origin and payload have not been established. No successful external transmission is asserted here.

## Architecture and operational findings

| Source | Finding |
| --- | --- |
| backend/pom.xml, application.yml, application-prod.yml | Java 17 compilation target with Spring Boot 3.5.16. Default local storage is file-backed H2. Prod selects the PostgreSQL driver and Kafka. Runtime telemetry feeds a database timing/JVM heap sample every five seconds by default. |
| EventIngestionService, EventOutbox, EventPipelineDispatcher, RawEventConsumer | Per-item durable receipt and raw payload. Local mode normalizes directly. Kafka mode waits for raw/DLQ send results. The raw consumer hands off to normalization in the database. Anomaly and incident processing use direct calls. Scheduled polls claim up to 100 due rows sequentially. A blocked send holds its transaction. |
| docker-compose.yml and infra/nginx/nginx.conf | Service DNS uses postgres:5432, kafka:9092 and backend:8080. Kafka advertises localhost:29092 to host clients. Named volumes cover PostgreSQL, Redis and Kafka. Backend waits for PostgreSQL health and Kafka startup only. Frontend waits for backend startup only. Nginx disables proxy buffering for /api/. |
| SystemHealthService | A database SELECT can succeed on read-only H2. The endpoint labels H2 in-memory and reports a stale Spring Boot version. A Kafka TCP connect cannot establish consumer group health. Redis is probed at localhost:6379; there is no Redis cache operation. Compose's Redis health check tests the container independently. |
| Frontend App, Vite, stream provider | React Query and the stream provider wrap the router. Dev proxies /api to port 8080. Reconnect batches refetches of active list/detail queries. Live feed has no replay. Header also polls simulator status every 2.5 s; dashboard polls five queries at 4–6 s even with SSE connected. |
| AnalyticsService, ServiceCatalogService, AnomalyDetectionEngine | Analytics loads the selected event window, extracts and sorts latencies, scans the window per bucket, and computes the service catalog. Detector maps retain per-service keys. These warrant database query counts and heap measurements under sustained high cardinality. |
| SimulatorEngine, ServiceDetailPage | The simulator decrements remaining time before emission: a one-second run reaches the stop branch before generating a batch. The service detail page filters only the first 15 global anomalies locally. |

## Release gates in order

1. Establish an isolated runner with verified outbound controls, a writable disposable data directory, and a fresh Maven suite result. Preserve the original workspace database.
2. Exercise a mixed batch, duplicate IDs and controlled traffic over HTTP. Compare receipt and outbox payloads, normalized rows, anomaly IDs, incident evidence/audit history, service health, analytics and rendered browser state. Compare event acceptance time and backlog drain time separately.
3. Stop and restore a real Kafka broker and PostgreSQL on an isolated Compose project. Verify retry retention, recovery after offset uncertainty, volume persistence and absence of duplicate normalized effects. Exercise a real stream interruption during simulator traffic.
4. Benchmark batch sizes and concurrency with polling enabled. Record throughput, API p50/p95, outstanding work, heap and database query counts. Fix reproducible bottlenecks and verify again.
5. Track Windows forced termination separately. Automatic same-file read-write reopen, pending pickup, exactly-once persistence, incident counts, SSE and rendered dashboard consistency after forced exit remain UNVERIFIED. Neither recovery harness file was executed in Phase 4.
## Phase 4.1 probe scope

The verification uses newly allocated directories and the unchanged local H2 URL relative to each test process. No existing database is opened for SQL, and no lock, durability, profile, or ACL change is proposed. The planned health check attempts a uniquely identified receipt-table insert on a separate pooled connection and explicitly rolls it back. This exercises DML permission and file write mode. It consumes identity values and may generate transaction log traffic. It cannot guarantee that a subsequent business transaction will commit. The Redis infrastructure probe will use the configured host and port, defaulting to localhost locally and the Compose service name in Docker. PostgreSQL retains its existing prod datasource.

### Phase 4.1 evidence and results

The existing packaged JAR was built before this change. Both datasource configurations and the V1/V2 SQL resources in that JAR matched the working copy (line-by-line comparison). The failing run's app3.log records local profile, HikariPool-1 using the H2 file driver connection, two validated migrations and schema version 2 already current. The effective URL was `jdbc:h2:file:./data/sentineliq;WRITE_DELAY=0;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE`. No Spring datasource override appeared in the inspected environment. The failure ran from a temporary working directory, not from either usual launcher directory.

| Launch | Resolved database file |
| --- | --- |
| Start-SentinelIQ.cmd, which changes directory to project root | Project root/data/sentineliq.mv.db |
| Maven launched in backend with its normal working directory | Project root/backend/data/sentineliq.mv.db |
| Historical Phase 4 HTTP failure | %LOCALAPPDATA%/Temp/sentinel-p4-2ef8f2fc-d309-422e-9552-9f3091467d93/data/sentineliq.mv.db |

The logged exception chain runs from the per-item TransactionTemplate through EventIngestionService.accept and the receipt repository INSERT to H2 Database.checkWritingAllowed. H2 2.3.232 raised JdbcSQLNonTransientException, SQLState/error code 90097. The write failed before outbox creation or after-commit publication. The source has no pool read-only setting. Neither successful Hikari acquisition nor Flyway validation required a successful write on that reopen.

**Root cause for this run.** H2 checks FilePath.canWrite on an existing database file and switches to read-only if it returns false. FilePathDisk delegates to Files.isWritable. Under the effective execution identity, the previous failure file and its directory both returned false. Its DOS read-only flag was clear, and icacls showed inherited modify/full-control entries. Directory inventory found the MVStore file only. An exclusive non-writing OS handle/lock diagnostic on a fresh reproduction succeeded even where Files.isWritable returned false. The discrepancy explains the observed H2 behavior; the specific Windows access-control rule responsible for the predicate has not been attributed. No existing database was opened by these diagnostics.

**Paired reproduction.** A standalone Java source probe created a new data directory and table, inserted a row, closed the connection, then reopened the same URL and attempted another insert. It inspected READONLY(), DATABASE_PATH(), Files.isWritable and the DOS attribute.

| Disposable working directory | First open | Clean reopen | Exit |
| --- | --- | --- | --- |
| %LOCALAPPDATA%/Temp/sentinel-db-check-b4e86253-a718-4eba-995f-229c307ad743 | Writable, inserted | isWritable false, READONLY() true, INSERT failed with 90097 | 1 (reproduced) |
| Execution process TEMP/sentinel-db-verify-dac274e8-ee9b-4dbe-9a40-5c0dc929ccd6 | Writable, inserted | isWritable true, READONLY() false, inserted | 0 |
| Python-created temporary test directory under execution TEMP | Flyway migrated both versions | New readiness indicator returned connected=true, writeReady=false, sqlState=90097 | 1 |
| Execution TEMP/p41-jdbc-157144ca-3827-43f2-9a73-bd896a4d5721/data, Java-created data directory and verified writable marker | Flyway V1/V2 succeeded, Hikari wrote and rolled back the health insert | Second Hikari pool wrote and rolled back; the one independently committed SQL receipt survived. | 0 |

The directory name alone is insufficient to establish writability. The two isolated Java regression methods ran through a small direct caller against cached project dependencies. The SELECT-only database principal also produced DOWN with connected=true and writeReady=false. These checks exercised real H2, Flyway and Hikari. Their execution did not start Spring HTTP, publish an event, or exercise the outbox worker.

Commands executed (paths in angle brackets denote the actual local paths described above; the argfiles contain the cached Surefire compile/runtime classpath):

```powershell
icacls "<failure-directory>/data"
icacls "<failure-directory>/data/sentineliq.mv.db"
javap -classpath <h2-2.3.232.jar> -c org.h2.store.fs.disk.FilePathDisk
javap -p -classpath <h2-2.3.232.jar> -c org.h2.mvstore.SingleFileStore
java -cp <h2-2.3.232.jar> <Probe.java> <failure-database-file>
javac '@javac.args'
java '@java.args'
docker compose config -q
# In frontend
npm.cmd test
npm.cmd run build
```

The final Java compilation used --release 17 on KafkaHealthConfig, SystemHealthService, IngestionWriteHealthIndicator and IngestionWriteHealthTest. Both regression methods passed via direct invocation (exit 0). Compose validation exited 0 with the existing obsolete version-field warning. Vitest ran 10/10 passing in one suite (exit 0). TypeScript and Vite completed with 2,158 modules (exit 0).

**Pending packaged gate.** No new Maven suite ran to completion and no updated JAR was launched. The previously rejected Maven and packaged-app execution paths triggered automatic review over unexpected outbound Visual Studio telemetry with unknown payload. No outbound control was altered or denied action retried. The last packaged HTTP result remains the earlier 500. Application-level same-file graceful restart, automatic normalization, raw payload and duplicate counts after HTTP submission remain unverified. The SQL test receipt was inserted directly. It is not evidence of ingestion success.

On a runner approved for the packaged test, require a fresh successful Maven package, verify the database file's writability in the child process working directory, then use a new empty working directory per run. With the local worker's initial delay extended only for the first test launch, submit a unique valid event by POST. Stop gracefully and inspect exactly one INGESTED/SUCCESS receipt, matching RAW payload and zero normalized rows. Restart from the identical working directory with the normal worker delay. Poll the event API, resubmit the original payload and require one duplicate and zero newly accepted. Stop gracefully and inspect one normalized row, one NORMALIZED/SUCCESS claim and zero pending RAW work for that ID. Capture bodies, counts, process exits and the readiness response. Use the original JDBC URL and existing locking/durability settings. Windows forced-exit recovery remains UNVERIFIED; Phase 4.2 is gated.

## Phase 4.1.5 — Approved packaged HTTP gate

**Blocked before packaging or HTTP submission.** Read-only ZIP inspection of `backend/target/sentineliq-backend-1.0.0.jar` yielded SHA-256 `ab7e4b2f204cfe6cf414478da25235bf8dce4ad74b9840c7d10af1d1484c001a`. It contains V1 and V2 and lacks the Phase 4.1 ingestion write HealthIndicator class. Its YAML defaults to local and the original file-backed H2 URL. No SPRING_*, SENTINELIQ_* or PORT override appeared in the shell inspection. There is no fresh active-process profile observation.

The existing automatic approval rejection covers Maven and packaged-app execution in the attached Windows workspace. It identified unexpected outbound Visual Studio telemetry with unknown payload. No newly approved runner was available. Neither operation was submitted again. No security, telemetry, database, permission or locking setting was changed.

| Phase 4.1.5 operation | Observed outcome |
| --- | --- |
| Python zipfile inspection and SHA-256, source/config inspection | Inspection command exited 0 |
| PowerShell Parser.ParseFile on packaged-http-gate.ps1 | Syntax validation exited 0. The procedure was not executed. |
| Maven package, first Java process, second Java process | Not started; no exit codes |
| HTTP POST and duplicate POST | No new responses. Last packaged POST in Phase 4 returned 500. |
| Receipt, outbox, normalized rows, incidents and SSE | No new measurements; counts unknown |
| Graceful application restart and automatic pickup | Unverified |
| Windows forced-exit recovery | Separate gate, UNVERIFIED |

### Exact remaining verification commands

On a separately approved Windows runner with JDK 17, Maven, Windows PowerShell 5.1, curl.exe and the project as current directory, run:

```powershell
& .\docs\engineering\verification\packaged-http-gate.ps1
```

[packaged-http-gate.ps1](packaged-http-gate.ps1) contains the exact Maven, JVM, HTTP, SSE and SQL commands and assertions. Preserve Maven output and the fresh Surefire reports, plus the verification transcript, application stdout/stderr, migration JSON and raw SSE capture from the new temp directory. The procedure delays only the first worker poll and enables loopback graceful shutdown. It uses the original relative JDBC URL and the same JAR and working directory on both launches. It inspects the pending row immediately **after the first graceful stop and before restart**, keeping ordinary embedded H2 locking intact. This is an offline snapshot of committed state. Runtime telemetry stays enabled; assertions use a unique event ID and service. Missing evidence or a failed assertion keeps the gate open. Phase 4.2 has not started.
## Phase 4.1.6 — Static operator handoff

Reviewed the packaging, startup, HTTP, SSE, SQL and shutdown paths against the workspace contracts. The previous procedure could package against existing target output, omitted the build from its transcript, lost HTTP error bodies on thrown responses, lacked a final evidence marker and could miss shutdown after a startup assertion. The revised procedure requires fresh build output, captures evidence from packaging onward, checks expected suite reports and the exact class entry, verifies JAR identity on both launches, validates receipt IDs and SSE payloads, records SQL with its result, and checks child listener ownership before graceful shutdown. Evidence directories are retained. If no shutdown endpoint can be identified safely, operator intervention is required.

The updated script was parsed without execution. No build, Java process, HTTP request, data access or release-gate run was performed for the handoff. See [operator instructions](APPROVED-RUNNER.md). The stale JAR, two successful direct JDBC regressions, previously observed HTTP 500 and blocked packaged gate retain their original status. Graceful application recovery and Windows forced-exit recovery remain unverified; Phase 4.2 has not started.
