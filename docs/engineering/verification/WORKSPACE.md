# SentinelIQ local verification

21 December 2026 · Windows · `C:\Users\Alok\OneDrive\Desktop\Sentinel IQ`

This was the only matching Desktop project. Git found no repository metadata
in this folder, so the branch, remote and original working diff were unavailable.
The inventory below records the work across this session. Existing local changes
were retained. No clone, commit, push, publication or deployment was made.
Verification used isolated synthetic data. The user's persistent database,
backups, configuration and broker records were left alone.

## Start locally

- Double-click `Open-SentinelIQ-Demo.cmd` for temporary data. Choose a scenario
  in Simulator. Closing the console ends this session.
- For persistent storage use `Start-SentinelIQ.cmd` and open
  [the dashboard](http://127.0.0.1:8080/dashboard). Close any older launcher
  session normally before starting the new build. Keep local mode on loopback.
- The launchers use Python 3 and Java 17. A source build additionally needs
  Node.js, npm, Maven and the JDK. See [desktop recovery](RECOVERY.md).

The tested JAR is installed at `backend/target/sentineliq-backend-1.0.0.jar`.
Its SHA-256 is `ce63f0ba7f4519babfa3091c505a254e8255d47303a9fa37ced888395922f019`.
All 35 frontend files and eight backend resources matched the build byte for
byte. `Start-SentinelIQ.cmd --check` passed after installation. The earlier design review
package is preserved at `backend/target/review-2149/launcher-previous.jar`.

## Pagination retest

The events, incidents and anomalies endpoints now return the explicit PageResponse record. Its content, totalElements, totalPages, pageable, sort and other metadata retain their existing locations. The server still uses Spring Data for queries and ordering.

- The original package produced the Spring Data page serialization warning. The new package and Maven tests produced no such warning. Logging levels for Spring Data were unchanged.
- All 13 HTTP comparisons matched the original JSON fields and values. Each error timestamp was checked independently. The three intentional requests with a zero page size returned HTTP 400 and accounted for the only warnings during the installed application run.
- Five synthetic events returned in the expected order across four requests with page size two. Totals, offsets and flags were consistent on the first, middle, partial last and empty beyond-last pages.
- On the installed build, four tabs reduced to one live subscriber and then zero. Two forced stream interruptions reconnected successfully. The live dashboard passed at seven widths in both themes.

## Event stream retest

In the local application package, the exception handler recognises Spring disconnects and Windows socket aborts on committed asynchronous event streams. It avoids a second JSON response and records unexpected write failures at error level. The regression tests also cover ordinary API errors and subscriber cleanup.

- The original eight socket closures produced eight false API failures. Repeating the same test against the installed package produced zero. One subscriber continued receiving events while the others closed.
- With four browser tabs connected, reloading and closing three left one subscriber. Closing the last tab returned the count to zero.
- A loopback test interrupted the event stream twice, once with browser offline mode enabled. Each interruption displayed a warning and recovered with exactly one subscription. An earlier offline toggle alone had left the established connection open, so the final test explicitly cut the transport.
- The installed package passed live dashboard checks in both themes at seven widths from 320 to 1920 pixels. Its test run logged no server errors.
- The test server ran on loopback with an in-memory database. The production data store and saved configuration were untouched.

## Design and investigation

The current Signal Red & Merlot palette supersedes the older palette in the
initial brief. Light mode uses a signal red header and selected navigation.
Near-black anchors the sidebar, summary strips and table headers. Dense charts
and evidence retain light backgrounds. Dark mode keeps charcoal and merlot,
with white primary text, a white P99 trace and brighter selected controls.
Severity icons and labels distinguish alerts from actions.

| White foreground on | Role | Contrast |
| --- | --- | ---: |
| #A02124 | Light header and actions | 7.67 to 1 |
| #1E1C1C | Light navigation and summary | 16.96 to 1 |
| #381316 | Dark navigation | 16.50 to 1 |
| #1E1D1D | Dark panels | 16.82 to 1 |

These are opaque pairs. The rendered review also covered contrast, narrow
layouts, focus and topology labels. Navigation respects reduced motion.
Fonts load locally as separate assets under the existing content security policy.

- The overview prioritizes unresolved incidents, service health, ingestion
  and backlog alongside throughput, P95/P99 latency and error rates. Server
  ordering applies severity and age before pagination. Search, exact service
  filters and deep links carry context into investigations.
- Timelines distinguish occurrence, detector window end, recorded evidence and
  audit time. Inspecting an event or anomaly opens a drawer. Escape closes it
  and restores focus. Anomaly lookup requires read access. Existing incident
  permissions, processing rules and detection thresholds are retained.
- Charts share an inspection time and support keyboard input, pausing, a
  tabular alternative and sparse intervals. The interval selector no longer
  draws positive bars for missing or zero counts.
- Reconnection refreshes REST snapshots and signals possible gaps. Shutdown
  closes long-lived streams before the server waits for active requests.
  The error handler avoids writing JSON to a committed event stream after
  a transport failure. Ordinary API errors retain their existing handling.
  The stream errors seen during rapid tab teardown did not recur in the final sweep.

## File inventory

Paths are relative to the project. Braces list files in a shared directory.

- `backend/pom.xml` adds an optional isolated build path.
- Under `backend/src/main/java/io/sentineliq/`
  - `api/controller/{AnomalyController,IncidentController,GlobalExceptionHandler}.java`
  - `application/service/IncidentLifecycleService.java`
  - `domain/repository/IncidentRepository.java`
  - `infrastructure/sse/SseBroadcasterService.java`
- Under `backend/src/test/java/io/sentineliq/`
  - `InvestigationIntegrationTest.java` and `StreamShutdownTest.java`
- Under `frontend/`
  - `index.html`, `package.json`, `package-lock.json`, `tailwind.config.js`, `vite.config.ts`
  - `e2e/{live,workspace}.mjs`
- Under `frontend/src/`
  - `main.tsx`, `styles/{index,workspace}.css`
  - `components/{Signals,RecordDrawer,TelemetryCharts,TelemetryCharts.test}.tsx`
  - `components/layout/{Header,Sidebar}.tsx`
  - `hooks/{useFilters,useRealtimeStream}.ts`, `services/api.ts`
  - `features/dashboard/{DashboardPage,Triage}.tsx`
  - `features/incidents/{IncidentsPage,IncidentDetailPage,InvestigationPanel}.tsx`
  - `features/services/{ServicesPage,ServiceDetailPage}.tsx`
  - `features/analytics/AnalyticsPage.tsx`, `features/anomalies/AnomaliesPage.tsx`
  - `features/events/EventsPage.tsx`, `features/simulator/SimulatorPage.tsx`
  - `features/topology/TopologyPage.tsx`, `features/systemhealth/SystemHealthPage.tsx`
  - `features/settings/SettingsPage.tsx`, `features/Investigation.test.tsx`
  - Related local changes in `navigationMotion.ts`, `stores/useUiStore.ts` and
    `hooks/useRealtimeStream.test.tsx` were preserved.
- `THEME.md`, `KNOWN-ISSUES.md` and `docs/engineering/verification/{RECOVERY,WORKSPACE}.md`

Added `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`,
`@playwright/test` and `@axe-core/playwright`. Retained React 18, Tailwind 3,
Recharts 2.15.4 and native motion. The existing chart library supports shared
inspection without adding a second chart runtime.

## Verification results

The final browser sweep ran on the packaged application on 127.0.0.1 using
a separate file-backed H2 fixture under `backend/target/review-2149`.

| Check | Observed result |
| --- | --- |
| Frontend | TypeScript and Vite production build passed. Vitest passed 38 tests in six files. |
| Backend | Maven verify passed 57 tests in 14 classes with no skips. Includes H2 ingestion and recovery, ordering, permissions, temporary HTTPS certificates, embedded Kafka, correlation and stream shutdown. |
| Python | Four simulator tests and five desktop helper tests passed. |
| JDBC | All 12 direct checks passed, including retries and competing claims. |
| Browser | Chrome at 1440, 1280, 1024, 768, 390 and 320 px. Fourteen views per theme, 168 captures. No detected main overflow, visible clipping, browser warnings or errors. |
| Accessibility | 56 axe scans at 1280 and 390 px reported no violations under WCAG 2.0 and 2.1 A and AA tags. Checks also covered mobile navigation, focus, Escape, interval selection, synchronized tooltips, pause and the 15-row table. Automated coverage cannot establish full accessibility. |

In synthetic H2 with 25,000 rows, eight services, eight warmups and 40
measurements, recentCounts measured 1.608 ms at p50 and 3.532 ms at p95.
InvestigationMetrics.measure measured 4.187 ms at p50 and 7.855 ms at p95.
These are local query timings. Sustained API latency and throughput still
need load testing.

### Synthetic scenarios and restart

1. Ran NORMAL, GRADUAL_DEGRADATION and CASCADING_FAILURE at 10 events per
   second for 15 seconds each. The 450 synthetic events produced no anomalies
   at the normal checkpoint, then three anomalies and one incident, then seven
   anomalies and two critical incidents cumulatively. Runtime telemetry
   continued after these checkpoints, so later screenshot counts differ.
2. Correlation linked order-service and api-gateway with 14 evidence records.
   For payment-service, inspected individual event and anomaly evidence,
   acknowledged, investigated and resolved the incident. After restart the
   three audit actions and nine evidence records persisted.
3. In a separate packaged HTTP check, delayed the outbox worker, accepted one
   event and saw one pending item and zero normalized rows. After an orderly
   file close and restart with the worker enabled, there was one normalized
   event and zero pending. Resubmission reported one duplicate and zero
   accepted. The write health probe reported UP.
4. With a browser stream active, verified graceful shutdown and a same-port
   restart. Chrome detected the disconnect, reconnected, reported the gap
   and retained paused inspection and keyboard focus.

### Repeating the checks

From `frontend`, run `npm.cmd test` and `npm.cmd run build`. From `backend`,
run `mvn.cmd -o -B -ntp "-Dsentineliq.build.directory=target/review-2149/desktop" verify`
with dependencies cached and the test archive closed. From the project root,
run `python -B docs/engineering/verification/run-h2-checks.py`.
The isolated Maven path leaves the installed launcher archive alone.

For browser checks, start a temporary demo and generate latency samples and
a checkout cascade. Leave an incident with multiple services open. From
`frontend`, replace the example port below with the temporary demo's port.

```powershell
$env:CHROME_CHANNEL = 'chrome'
node e2e/live.mjs http://127.0.0.1:8080
node e2e/workspace.mjs http://127.0.0.1:8080
```

Logs are in `backend/target/review-2149/{desktop,h2,tested}.log` and
`frontend/test-results/{vitest.log,audit.log,workspace/review.json}`.
The [light](../../../frontend/test-results/workspace/light-0-1440.png) and
[dark](../../../frontend/test-results/workspace/dark-0-1440.png) captures
are local generated test artifacts.

## Remaining release work

**Local workflow rating 8.5/10.** Operators can prioritize, inspect and act
on evidence across desktop and mobile. Gaps in stream replay, crash testing
and deployment evidence limit confidence beyond local use.

- The development profile is unauthenticated. Production certificate issuance,
  rotation, revocation and operational access review remain open. Public
  deployment is unapproved.
- The focused HTTP restart check did not execute the full packaged gate.
  Phase 4.1.5 remains open. Phase 4.2 and forced Windows exit recovery remain
  unverified. A graceful shutdown does not simulate an abrupt crash.
- The Docker Linux engine was unavailable. Actual PostgreSQL upgrades and
  concurrency, broker outage recovery and volume persistence, Redis environment
  checks, backend advisory review and image scans remain outstanding.
- The stream has no replay cursor. Detector windows and cooldowns start cold
  on each process.
