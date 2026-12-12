# Deployment and access through Phase 6

## Select an artifact for deployment

The executable currently in backend/target is a retained Phase 2 build. Its filename and Boot version match the current project, but it lacks V3/V4 and the production access-control classes. Preserve it as historical evidence. Use the approved Windows gate's staged artifact and recorded SHA-256 for verification. It stages the existing frontend output without rebuilding it, executes all backend test classes through Maven verify and records the complete archive listing. For this release, run the prod-mtls gate with runner-provided disposable certificates and a fresh H2 database. A build-only result or local-http PASS is insufficient to demonstrate production access control. Deployment remains on hold. [Operator procedure](verification/APPROVED-RUNNER.md) · [Recorded artifact and status](verification/RELEASE-STATUS.md)

The secure configuration has passed Compose model validation. Application and container runtime acceptance still require an approved runner. Public deployment is NOT APPROVED.

| Environment | Entry point | Identity and data |
| --- | --- | --- |
| Packaged local | HTTP loopback, port 8080 | Development access. File-backed H2 relative to the process working directory. |
| Base Compose | Nginx HTTP on loopback ports 80 and 5173 | The explicit compose-local profile uses PostgreSQL, Kafka and Redis connectivity checks. It also publishes development infrastructure ports on loopback. |
| Secure Compose | HTTPS loopback, port 8443 | Nginx forwards the TLS connection to Spring. Spring serves the bundled console, API and SSE from one origin. The prod profile requires client certificates. Only the gateway publishes a port. |

Compose-generated container names allow separate projects to run side by side. Use the existing project name and original database password for an existing volume. The verification harness creates a unique project. No automatic migration or release validation has been run against an existing user database in this pass.

## Certificate-protected deployment

Use Docker Compose 2.24.4 or later, a Linux engine, Java 17-compatible PEM credentials, and a short-lived client certificate per operator or producer. Keep the private keys and policy files outside the source tree. Issue a server certificate whose SAN matches the browser hostname. Install the server CA in the browser trust store and import the operator's client certificate and matching key into its certificate store. The server key must be readable by the non-root backend process. The client CA bundle must contain the issuers authorized for this deployment.

Prepare the server chain, an unencrypted PKCS#8 server key protected as a deployment secret, a client CA PEM bundle, and a JSON grants file. The keys of the grants object are lowercase, colon-free SHA-256 fingerprints of complete DER-encoded client leaf certificates. Derive each fingerprint locally, for example with PowerShell and OpenSSL.

```powershell
$pin = ((openssl x509 -in reader.pem -noout -fingerprint -sha256) -split '=',2)[1].Replace(':','').ToLowerInvariant()
```

A grants file has the following shape. Replace the illustrative key with the calculated fingerprint. The example value cannot start an authorized deployment as written.

```json
{
  "<64 lowercase hexadecimal characters>": {
    "subject": "oncall.reader",
    "permissions": ["READ"]
  }
}
```

| Grant | Operations |
| --- | --- |
| READ | Console, access discovery, SSE, telemetry, incidents, catalog and analytics reads |
| INGEST | POST telemetry batches |
| INVESTIGATE | Acknowledge, investigate and append investigation entries |
| RESOLVE | Resolve and reopen incidents |
| OPERATE | Simulator controls/status and the diagnostic system health endpoint |

Grant READ alongside action permissions for an interactive operator. A producer can have INGEST alone. Server-side handler annotations enforce the permissions. The browser uses GET /api/access to present available controls. Subject names come from the pinned-certificate grant and are limited to 128 characters. Request bodies and forwarded identity headers do not establish a subject.

Set POSTGRES_PASSWORD for the target volume. Set SENTINELIQ_PUBLIC_ORIGIN to the exact HTTPS origin, for example `https://localhost:8443`, without a trailing slash. Set SENTINELIQ_SERVER_CHAIN, SENTINELIQ_SERVER_KEY, SENTINELIQ_CLIENT_CA and SENTINELIQ_CLIENT_GRANTS to absolute paths to the four corresponding files. Compose mounts them as secrets. The producer and browser client private keys stay on their clients.

Image builds now run Vitest before bundling the console and Maven verify before packaging the backend image. The build runner needs permission for the embedded Kafka and temporary certificate tests. A failed suite must stop that image build. From the project root on the approved engine:

```powershell
docker compose -f docker-compose.yml -f docker-compose.secure.yml config -q
docker compose -f docker-compose.yml -f docker-compose.secure.yml up --build -d --wait
docker compose -f docker-compose.yml -f docker-compose.secure.yml ps
```

Open `https://localhost:8443/dashboard` with a READ certificate. The backend checks the TLS certificate's validity and SHA-256 pin on requests. Missing or untrusted credentials can fail during the TLS handshake before any HTTP response. A verified certificate without the required grant yields HTTP 403. An API client performing a mutation must send `X-SentinelIQ-Request: 1`. When a browser supplies Origin it must match the configured HTTPS origin. The proxy forwards the original TLS connection. Keep the profile's direct TLS and forwarded-header settings intact.

The internal read-write readiness probe is on backend-container loopback port 8081 at `/actuator/health/readiness`. Use a client with OPERATE on the HTTPS endpoint `/api/system/health` for database write readiness, broker metadata and consumer assignment. Check component status and backlog in addition to container liveness.

The Python simulator can authenticate as a producer:

```powershell
python simulator/simulator.py --endpoint https://localhost:8443/api/ingest/events --cert producer.pem --key producer-key.pem --ca server-ca.pem --scenario NORMAL --rate 5 --duration 10
```

The simulator verifies the server, rejects redirects, reports acknowledged response counts and returns nonzero for failed batches or rejected items. It sends synthetic telemetry. Use a disposable deployment for demonstrations.

## Rotation and release checks

The backend reads the grant map at startup. Add the replacement leaf fingerprint, deploy, migrate clients, remove the old grant and recreate the backend. An existing SSE connection can live until its connection timeout or server shutdown. Removing a compromised key requires terminating active sessions/connections and applying the deployment's CA revocation procedures. Application-level CRL/OCSP enforcement and organization identity lifecycle integration have no verification evidence. The compose network still uses plaintext database and broker transport. Restrict peer workloads and apply the organization's network and credential controls before any broader deployment.

For disposable PostgreSQL/Kafka verification the operator can run `python docs/engineering/verification/compose-recovery.py --check-config` without the engine, then `--run` on an approved engine. The second command builds and starts a separate development-profile stack, takes down its broker, checks HTTP acceptance and stored pending bytes, gracefully stops its backend, restores the dependencies, and checks normalization, deduplication and analytics through Nginx. It writes checks.jsonl and service logs under a printed temporary directory, removes only its own containers/network, and retains its uniquely named volumes. It does not test the TLS overlay or a browser. The Windows local H2 procedure is separate. [Windows packaged handoff](verification/APPROVED-RUNNER.md)

The production HTTPS Java test needs JDK keytool to create short-lived keys in its JUnit temporary directory. It uses the prod transport and grant policy against a disposable in-memory database. It does not replace PostgreSQL, Compose, browser, packaged-JAR or crash-recovery checks. [Release evidence](verification/RELEASE-STATUS.md)
