# SentinelIQ

Trace a burst of slow requests from individual service events to a correlated incident. The React dashboard displays latency, error rates and the events behind each alert.

[Trace a sample outage](https://alokramtekeportfolio.vercel.app/demos/sentineliq/) · [Watch the recorded demo with simulated data](https://alokramtekeportfolio.vercel.app/assets/demos/sentineliq.webm?v=e75866e8) · [Full-size screenshot](https://alokramtekeportfolio.vercel.app/assets/demos/sentineliq.webp?v=497f4110) · [Portfolio](https://alokramtekeportfolio.vercel.app/#sentineliq) · [Automated checks](https://github.com/alok4127/SentinelIQ/actions/workflows/ci.yml)

[![SentinelIQ latency, event volume and correlated incidents during a simulated service failure](https://alokramtekeportfolio.vercel.app/assets/demos/sentineliq.webp?v=497f4110)](https://alokramtekeportfolio.vercel.app/assets/demos/sentineliq.webm?v=e75866e8)

## Explore the implementation

A local cascading-failure drill submitted 18 batches of eight simulated events. All 144 were accepted by the ingestion API. This checks acceptance only. It does not establish throughput or recovery after a crash.

The API stores the receipt and pending work together. A single Server-Sent Events connection per browser tab distinguishes new arrivals from updates that are ready to query.

**Demo scope.** Use the local development setup with synthetic traffic. See [known issues](KNOWN-ISSUES.md) for the production and recovery checks still outstanding.

```mermaid
flowchart TD
    A[Telemetry batch] --> B[Validate and deduplicate]
    B --> C[Persist receipt and outbox entry]
    C --> D{Delivery mode}
    D -->|Local| E[Normalize events]
    D -->|Broker| F[Kafka]
    F --> E
    E --> G[Detect anomalies and correlate incidents]
    G --> H[Dashboard refresh via SSE]
```

[Ingestion service](backend/src/main/java/io/sentineliq/application/service/EventIngestionService.java) · [Outbox](backend/src/main/java/io/sentineliq/application/pipeline/EventOutbox.java) · [Ingestion tests](backend/src/test/java/io/sentineliq/EventIngestionServiceTest.java)

## Run a local demo on Windows

With Docker Desktop running Linux containers, double-click **Start-Live-Demo.cmd** in this folder. It needs Python 3, current Docker Compose with support for `!override` and `!reset`, and permission to build images and pull dependencies. The first build can take several minutes. Only the dashboard is published, on a dynamically assigned loopback port. This is a local development environment with development permissions.

The launcher checks migrations and write readiness, looks for two distinct runtime samples in the API and PostgreSQL, and verifies that a new normalization notification has a committed event. It checks all four analytics windows before opening the dashboard in Brave or the default browser. **Backend runtime** shows database query latency and JVM heap usage, sampled about every five seconds. Use **Open simulator** to generate synthetic service traffic for the live event feed and charts. An empty incident list is normal for a healthy new stack.

Press Enter in the launcher to stop the demo containers. Each run creates fresh named volumes and retains them for inspection. The printed evidence directory contains the check log and startup output, with service logs collected during shutdown. If the first Docker version check fails, the launcher exits before creating that directory. The separate broker outage test uses `--run`, away from the interactive demo.

## 1. System Architecture & Event Flow

1. Producers submit batches to `POST /api/ingest/events`. Each accepted item commits an ingestion receipt and its raw payload to the same database transaction. The ingestion SSE notice follows commit.
2. In local mode, the scheduled outbox worker calls normalization directly. With Kafka enabled, it publishes to `sentineliq.events.raw` and waits for broker acknowledgement. The raw consumer hands the event back to database-backed normalization work.
3. Normalization persists events and runs detection and incident correlation in the application. REST exposes stored results. The browser uses one SSE connection per tab. The feed shows ingestion notices, and committed normalization notifications refresh stored events and charts.

### Key Engineering Invariants

1. **Durable acceptance.** Local development uses file-backed H2. The Compose development and production configurations both use PostgreSQL.
2. **Idempotency.** HTTP and Kafka share a database claim for each event ID. On replay of an older broker delivery, the application repairs a missing ingestion receipt. Pending normalization retains the original payload, and successfully normalized events require no further work.
3. **Dual timestamps.** The envelope records occurrence and gateway receipt times. New inputs more than 24 hours old or more than five minutes ahead fail timestamp validation.
4. **Quarantine.** Invalid batch items are recorded individually as structured dead letters. Kafka mode also publishes them to `sentineliq.dlq`.
5. **Inspectable Evidence**: Incidents are not opaque. Each incident exposes concrete, inspectable evidence items (`TRACE_MATCH`, `DEPENDENCY_IMPACT`, `TEMPORAL_PROXIMITY`, `ANOMALY_SEVERITY`, `ERROR_SIGNATURE`).

---

## 2. Technology Stack

| Layer | Technologies | Role / Rationale |
| :--- | :--- | :--- |
| **Backend** | Java 17 target, Spring Boot 3.5.x | Modular monolith with clean domain, application, and infrastructure separation. |
| **Streaming** | Apache Kafka, Spring Kafka | Optional raw event transport and dead-letter publication. |
| **Database** | PostgreSQL 16, Spring Data JPA, Flyway | Authoritative durable persistence for events, anomalies, incidents, evidence, and audit logs. |
| **Local storage and detector state** | File-backed H2, JVM memory | H2 persists local events. Detector windows live in the JVM. Compose includes Redis 7, but the application has no Redis cache client. |
| **Detection** | Rolling Z-Score & EWMA | Continuous statistical deviation detection with warmup periods and cooldown windows. |
| **Frontend** | React 18, TypeScript, Vite, Tailwind CSS | Single Page SRE command console styled with custom tokens and dark/light themes. |
| **Client Data** | TanStack Query v5, Zustand | Server cache decoupled from UI state; automatic REST resynchronization on SSE reconnect. |
| **Visualization**| Recharts, SVG Graph Topology | Responsive time series latency percentiles and interactive microservice dependency graphs. |
| **Containers** | Docker, Docker Compose, Nginx | Multi-container production deployment orchestration. |

---

## 3. Repository Structure

```
sentineliq/
├── backend/
│   ├── src/main/java/io/sentineliq/
│   │   ├── api/controller/          # Typed REST & SSE endpoints
│   │   ├── api/dto/                 # DTOs matching JSON contracts
│   │   ├── application/pipeline/    # Kafka & resilient pipeline dispatchers
│   │   ├── application/service/     # Ingestion, normalization, lifecycle, analytics
│   │   ├── domain/model/            # Entities: Event, Incident, Anomaly, Evidence, Audit
│   │   ├── domain/repository/       # Spring Data JPA repositories
│   │   ├── domain/detector/         # Rolling Z-score and EWMA statistical engine
│   │   ├── domain/correlation/      # Evidence-based incident correlation engine
│   │   ├── infrastructure/sse/      # Heartbeat and SSE broadcaster
│   │   └── config/                  # CORS and Spring configuration
│   ├── src/main/resources/
│   │   ├── db/migration/            # Flyway schema migrations
│   │   ├── application.yml          # Local zero-dependency profile
│   │   └── application-prod.yml     # Multi-container PostgreSQL & Kafka profile
│   └── pom.xml
├── frontend/
│   ├── src/
│   │   ├── app/                     # React router and query client setup
│   │   ├── components/layout/       # Sidebar, Header, and Layout shell
│   │   ├── features/dashboard/      # KPI cards, charts, and recent alerts
│   │   ├── features/incidents/      # Incident catalog and investigation dossier
│   │   ├── features/events/         # Telemetry explorer with JSON drawer
│   │   ├── features/anomalies/      # Anomaly registry and detector configuration
│   │   ├── features/services/       # Service catalog and latency percentiles
│   │   ├── features/topology/       # Interactive SVG dependency graph
│   │   ├── features/analytics/      # Incident frequency and MTTR analytics
│   │   ├── features/simulator/      # Scenario generator console
│   │   ├── features/systemhealth/   # Component health probes
│   │   ├── features/settings/       # Theme, reduced motion, and poll rate
│   │   ├── hooks/                   # useRealtimeStream with exponential backoff
│   │   ├── services/api.ts          # Typed REST API client
│   │   ├── stores/useUiStore.ts     # Theme and preference Zustand store
│   │   ├── types/index.ts           # TypeScript interfaces
│   │   └── styles/index.css         # Custom tokens & micro-interactions
│   ├── package.json
│   ├── vite.config.ts
│   └── tailwind.config.js
├── simulator/
│   └── simulator.py                 # Standalone Python CLI telemetry generator
├── infra/
│   ├── docker/                      # Dockerfiles for Backend & Frontend
│   └── nginx/nginx.conf             # Nginx reverse proxy with SSE streaming configuration
├── docs/
│   ├── adr/                         # Architecture Decision Records
│   ├── architecture/                # Architecture diagrams and flows
│   ├── runbooks/                    # Incident triage guides
│   └── benchmarks/                  # Performance, recall, and precision benchmarks
├── docker-compose.yml               # Multi-container orchestration
├── .env.example                     # Environment template
└── README.md
```

---

## 4. Quick Start (Local Development)

For a disposable Windows demo, double-click **Open-SentinelIQ-Demo.cmd**.
Leave the window open. The browser launches after write readiness succeeds.
The port is assigned at startup. Closing the demo discards its in-memory data.

To retain new records, use **Start-SentinelIQ.cmd**. A missing package triggers
a first build in a temporary directory. That build needs Python 3.11+, Java 17
JDK, Maven, Node 22 or 24 and npm with cached packages or network access.
Run `Start-SentinelIQ.cmd --check` to check the package without opening a database.
An existing package is checked for integrity. Rebuild after changing source.

[Recovery report and operating instructions](docs/engineering/verification/RECOVERY.md)


On Windows, double-click **Start-SentinelIQ.cmd** to run the packaged local build. The launcher uses Python 3 to inspect the archive before starting Java. Open **http://127.0.0.1:8080/dashboard** and keep the launcher open while using the app. To see the full workflow, choose **Open simulator**, run **Checkout outage**, and open the resulting incident to inspect its evidence. The launcher uses the project root as its working directory and stores the default database at `data/sentineliq.mv.db`. Starting Maven from `backend` resolves that relative path under `backend` instead.

To rebuild the combined application, run `npm ci` and `npm run build` in `frontend`, then `mvn package` in `backend`. The resulting JAR includes the dashboard and API. For frontend development, run the two servers described below.

Run `Start-SentinelIQ.cmd --demo` from the project folder for a fresh in-memory session. The checkout outage and runtime probes use the same ingestion pipeline. Demo data lasts until the launcher closes.

### Prerequisites
- **Java 17 or newer**
- **Node.js 22.12 or newer & npm**
- **Maven 3.8+**

### Step 1: Start the Backend
The backend starts out-of-the-box in standalone zero-dependency mode using an embedded PostgreSQL-compatible engine:
```bash
cd backend
mvn spring-boot:run
```
The API server will be available at `http://localhost:8080`.

### Step 2: Start the Frontend Console
In a separate terminal:
```bash
cd frontend
npm ci
npm run dev
```
Open your browser at `http://localhost:5173`.

The dashboard samples the running backend every five seconds. **Backend runtime** shows the measured database round-trip time, JVM heap usage, and sample time. Open **Events** and select a `runtime_sample` to inspect the measurements. These readings also enter the event stream and analytics. External applications can send their own events to `POST /api/ingest/events`. To disable self-monitoring, set `SENTINELIQ_TELEMETRY_ENABLED=false`.

---

## 5. Primary Demonstration Walkthrough

SentinelIQ includes an integrated simulator for evaluating the platform under realistic distributed systems conditions:

1. **Launch the Console**: Navigate to `http://localhost:5173/simulator`.
2. **Trigger Cascading Failure**:
   - Select **Scenario 3: Deterministic Cascading Outage**.
   - Click **Run Scenario**.
3. **Observe the Streaming Pipeline**:
   - Navigate to `/events`: Inspect the telemetry batching through the pipeline.
   - Navigate to `/anomalies`: Watch the statistical detector flag latency deviations ($Z > 3.0\sigma$).
   - Open `/topology` to inspect the configured catalog. Select a service to see its dependencies, health and linked incidents. A highlighted edge means both endpoints appear in the same listed active incident. Propagation remains a hypothesis.
4. **Investigate the Correlated Incident**:
   - Go to `/incidents` and click **Investigate** on the newly created incident.
   - Inspect the timeline and recorded explanations. A trace match requires distinct persisted events with the same trace ID and environment.
5. **Lifecycle Progression**:
   - Click **Acknowledge Incident**: Status transitions to `ACKNOWLEDGED` with an append-only audit entry.
   - Click **Resolve Incident**: Status transitions to `RESOLVED`, recording MTTR.

---

## 6. Docker Compose deployment

The base file is a **loopback development deployment** using the `compose-local` Spring profile. For the certificate-protected `prod` deployment, use the secure overlay and operator instructions in [Deployment and access](docs/engineering/DEPLOYMENT.md).

Compose runs PostgreSQL 16, single-node Kafka, Redis, the Spring backend and Nginx. Supply POSTGRES_PASSWORD through your environment or a private project-root .env file before running these commands. For a new volume choose a unique password. For an existing volume supply its current password. Changing the variable does not rotate a database credential. Keep the same Compose project name to reuse its named volumes.

```bash
docker compose config -q
docker compose up --build -d
```
Access the application at `http://localhost`.

---

## 7. REST & SSE API Reference

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/ingest/events` | Ingests a batch of telemetry event envelopes. |
| `GET` | `/api/events` | Returns filtered, paginated telemetry events. |
| `GET` | `/api/events/{id}` | Fetches raw event envelope by ID. |
| `GET` | `/api/anomalies` | Lists recent statistical anomaly outliers. |
| `GET` | `/api/incidents` | Returns filterable list of correlated incidents. |
| `GET` | `/api/incidents/{id}` | Returns incident dossier with evidence and audit history. |
| `POST` | `/api/incidents/{id}/acknowledge` | Transitions incident status to `ACKNOWLEDGED`. |
| `POST` | `/api/incidents/{id}/notes` | Appends a typed investigation entry with server-side attribution. |
| `POST` | `/api/incidents/{id}/investigate` and `/api/incidents/{id}/reopen` | Records a lifecycle transition. |
| `POST` | `/api/incidents/{id}/resolve` | Transitions incident status to `RESOLVED`. |
| `GET` | `/api/services` | Returns all microservices with SLA metrics. |
| `GET` | `/api/services/{name}` | Returns detailed service performance dossier. |
| `GET` | `/api/analytics/overview` | Platform health, latency percentiles, and MTTR. |
| `GET` | `/api/system/health` | Component status, database query check, Kafka broker metadata probe when enabled, and SSE subscriber count. |
| `POST` | `/api/simulator/start` | Starts synthetic telemetry generation. |
| `POST` | `/api/simulator/stop` | Halts simulation run. |
| `GET` | `/api/stream` | **Server-Sent Events (SSE)** live telemetry stream. |

### Database and infrastructure health

The application health service checks connectivity and attempts a rollback-only insert into processing_records on a pooled connection. The API preserves the postgresql component key for both database engines and exposes databaseConnected and databaseWriteReady in metrics. Actuator includes the ingestionWrite contributor. File-backed H2 resolves its path against the backend process working directory. On Windows, H2 checks the existing file's effective writability when reopening it.

In Kafka mode the system endpoint requests broker metadata and inspects local listener partition assignment. Redis is an infrastructure socket probe (REDIS_HOST and REDIS_PORT). The Compose backend uses the redis service name. Application code uses database stage claims for deduplication.


## Operating and verifying this build

Use an approved runner for backend builds and packaged execution. From the repository root, the standalone simulator command is `python simulator/simulator.py --scenario NORMAL --rate 5 --duration 10`. It posts synthetic events to the backend on localhost:8080. Use a disposable environment for validation.

From frontend, run `npm ci`, `npm test`, `npm run build` and `npm audit`. From backend, run `mvn test` on the approved runner. The packaged acceptance procedure and its evidence requirements are in [the Windows handoff](docs/engineering/verification/APPROVED-RUNNER.md).

Compose publishes services on loopback. The frontend is served at http://localhost and proxies /api to the internal backend. Use `docker compose ps` and `docker compose logs --tail 100 backend kafka` to investigate startup. The backend waits for PostgreSQL and Kafka. The frontend waits for backend readiness. GET /actuator/health/readiness on backend port 8080 includes a rollback-only ingestion write. GET /api/system/health exposes database connectivity, write readiness, outbox backlog and recent retry counts among pending rows. A growing backlog warrants checking broker metadata, consumer assignment and retry logs by work ID. API errors carry an X-Request-ID response header. GET /actuator/metrics/sentineliq.ingestion.events exposes process-local accepted, duplicate and rejected item counters after ingestion.

The local and compose-local profiles are for trusted development. The prod profile requires mutual TLS and a certificate grant for each protected operation. New incident audit entries use the server-derived subject. Historical entries retain their original trust limitations. Browser reconnect refreshes active REST queries. SSE replay is unavailable.

**Public deployment is NOT APPROVED.** Runtime verification of the rebuilt backend, PostgreSQL, Kafka recovery, Nginx/TLS and image/dependency security remains outstanding. See [the current verification record](docs/engineering/verification/RELEASE-STATUS.md).

## Investigating an incident

Open an incident to compare event occurrence, detector window end, evidence recording and lifecycle timestamps. Evidence and audit history have independent page controls. Ranked services include distinct linked event and anomaly counts, first detector observations against baseline, configured dependencies and related incidents sharing trace evidence. Investigators can append an evidence review, hypothesis, resolution summary or post-incident review. A post-incident review requires a resolved incident.

New databases discover services through ingestion. Operators can explicitly seed the six example services into an empty catalog with the Spring property `sentineliq.catalog.seed-examples=true`. Existing catalogs retain their contents. Dependency arrows describe catalog configuration. The analytics window selector compares incident and anomaly counts with the preceding equal window and reports MTTA and MTTR with eligible sample counts.

Phase 6 has frontend regression and build evidence. Backend execution and database upgrades require an approved runner. See the [investigation API, metric definitions, file inventory and verification results](docs/engineering/verification/PHASE-6.md).
