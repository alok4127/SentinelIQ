# Windows operator handoff — packaged backend

**Status on 25 November 2026: BLOCKED.** There is no approved execution host attached for the build and application run. The inspected Phase 2 JAR is stale. The last observed packaged ingestion request returned HTTP 500. [Artifact inventory](PACKAGE-INVENTORY.json) · [Release record](RELEASE-STATUS.md)

## Prepare the approved host

Use Windows PowerShell 5.1, a Java 17 JDK with java, keytool, jar and jdk.attach, Maven (mvn.cmd), Python 3 with SSL, and Get-NetTCPConnection. Start in the current Sentinel IQ project root with its verified frontend/dist output. The earlier local HTTP/SSE procedure additionally uses curl.exe. Approval must cover dependency access, Maven test JVMs including embedded Kafka and the HTTPS integration test, packaged Java processes, loopback sockets, execution of the verification scripts, and same-owner local JDK attach for graceful shutdown. If approval is absent or denied, stop and record BLOCKED. Leave execution, telemetry and outbound policies in place.

Use a runner with a private, writable TEMP directory. Review the effective Maven settings and JVM options with its owner. They must allow all ten current test classes to execute. External Spring configuration must not redirect the database, install other profiles or change transport. The gate checks a JVM-created marker and directory before starting. Preserve the workspace target and databases. The script stages backend/pom.xml, backend/src and the previously built frontend/dist in a unique temporary tree and verifies source hashes. Maven builds there with an initially absent target. The original working copy is never cleaned.

For the secure run, the runner owner supplies a private directory of **disposable test credentials**. Keep it outside the source tree and evidence directory. Do not use production private keys, change ACLs, or install a system-wide trust override.

| Files | Requirements |
| --- | --- |
| server.pem, server-key.pem, server-ca.pem | Server certificate chain and matching PEM key. Certificate must cover IP 127.0.0.1 for server authentication. Python validates the server against server-ca.pem. |
| client-ca.pem | CA chain for the client identities trusted by the Spring TLS listener. |
| reader.pem and reader-key.pem | Distinct valid client certificate and matching PEM key, with subject grant gate-reader and only READ. |
| producer.pem and producer-key.pem | Distinct client certificate and matching PEM key, with only INGEST. |
| operator.pem and operator-key.pem | Distinct client certificate and matching PEM key, with only OPERATE. |
| grants.json | Map the SHA-256 DER leaf fingerprint of each client certificate to its server-defined subject and permissions. Use the deployment guide's grant format. Use test keys that the approved processes can read unattended. |

[Certificate and grant configuration](../DEPLOYMENT.md)

## Execute the secured gate once

Inspect the source and executable locations first. Supply the runner-owned PKI path at the prompt.

```powershell
Get-Location
Get-Item backend/pom.xml, frontend/dist/index.html, docs/engineering/verification/packaged-http-gate.ps1
Get-Command mvn.cmd, java, keytool, jar, python, Get-NetTCPConnection
$gatePki = Read-Host 'Absolute path to the approved disposable test PKI'
& .\docs\engineering\verification\packaged-http-gate.ps1 -TlsDirectory $gatePki
```

The inner build command is `mvn.cmd -B -ntp verify` in the staged backend module. Every source *Test.java needs a fresh passing Surefire XML, including ProductionHttpsTest. The package inspector checks each top-level Java source has a class, compares every compiled class/resource, migration, YAML, built console asset and the module POM against entries in the executable archive. The driver for offline SQL is extracted from that same archive.

Two packaged JVM launches use prod, the same JAR hash and the same disposable file-backed H2 URL. Only the data and broker selection are overridden for this isolated run. TLS, required client certificates, grant enforcement and mutation intent checks stay active. The first launch delays the outbox worker so that committed pending state is observable. The second uses the default worker schedule. The management web listener is disabled for this gate. The owner-local JDK helper checks the PID's unique run identity before asking Spring's admin MBean to close. No remote JMX port or HTTP shutdown endpoint is opened in this mode.

## Accept the result

Review the unique printed TEMP/sentinel-http-UUID directory. Retain the complete evidence and the JAR at the path in build.json. Keep PKI private.

| Evidence | Required result |
| --- | --- |
| build-inputs.csv, maven.log, verification.txt, surefire/ | Staged source hashes, Maven exit 0 and all current suites executed. Verify no failures, errors or skips. |
| build.json, artifact-entries.txt, source/backend/target/ | Exact new JAR and embedded driver hashes, complete archive listing, build command and exit code. |
| pending.log/.err, recovery.log/.err and health JSON | prod on loopback, H2 writable on both launches, same DB path and two clean exit codes. Offline SQL shows four successful Flyway versions and zero failed migrations. |
| https-*.json, request.json, accepted-http.txt | Each HTTP status/body or a concrete TLS exception. Missing client certificate rejected during TLS. READ can discover its identity, cannot ingest, change incidents or get operational health. Producer cannot use READ. Operator can check write readiness. Producer receives HTTP 200, one accepted event and the submitted ID. |
| First closed-database inspection in verification.txt | One successful INGESTED receipt, one matching pending RAW payload with the event fields/attributes and received timestamp, zero normalized rows. |
| recovered-event.json, duplicate-http.txt, final SQL | Pickup without a manual drain, replay yields HTTP 200 with one duplicate and zero accepted. Exactly one normalized event, one successful stage per receipt/normalization, zero pending rows and zero incidents for the isolated service. |
| PASS.txt | Contains mode=prod-mtls, this event ID and this run's JAR hash. |

An **HTTP 500 is FAIL**. Inspect the matching https JSON, request ID, phase log, underlying database error and the preceding write-readiness response. A TLS failure has no HTTP status or response body. An unavailable approved host, missing dependency access, policy denial or inconclusive evidence is **BLOCKED**. The helper preserves actual transport failures. Stop if the JVM's identity or graceful shutdown cannot be established. Leave its PID and log path for the runner owner. Never force-kill the child, inspect a live embedded database, reuse a partial run, or overwrite the workspace JAR.

## If the gate stops

Retain the entire printed run directory, including `verification.txt`. The transcript starts before prerequisite checks and stays open through failure reporting and graceful shutdown. Keep private credentials in the separate PKI directory.

| Failure | Evidence to review |
| --- | --- |
| Maven exits unsuccessfully | `maven.stdout.log` and `maven.stderr.log` contain the original streams. `maven-exit.txt` records the native build command's exit code immediately on return. `maven.log` and the transcript present stdout followed by stderr and the exit code. The two groups preserve order within each stream. Surefire reports are retained when available. |
| CA or client identity cannot load | The numbered `https-*.json` identifies the request, the failing stage (`load-ca` or `load-client-credentials`) and the error. `httpResponseReceived: false` and `status: null` explicitly record that no HTTP response was received. The recorder exits nonzero on setup failure. A missing prerequisite detected before invoking the recorder appears in the transcript and `incomplete.txt`. |
| Request and shutdown both fail | `pending-primary-error.txt` or `recovery-primary-error.txt` records the original failure before shutdown. The corresponding `*-shutdown-error.txt` records the separate shutdown error. `incomplete.txt` reports the primary failure. Retain `request.json`, the response evidence, `verification.txt`, and each started JVM's stdout and stderr (`pending.log`, `pending.err`, `recovery.log`, `recovery.err` as applicable). If shutdown alone fails, it is the gate failure. Leave the database closed to inspection until the child has a confirmed clean exit. |

## Other recorded procedures

`-BuildOnly` ends after artifact inspection and writes build.json. It cannot produce a packaged HTTP PASS. The original Phase 4.1.5 development-profile procedure remains available on its approved runner with `& .\docs\engineering\verification\packaged-http-gate.ps1`. Its local-http result covers HTTP, SSE and H2. It supplies no production certificate evidence. Conversely the secure gate does not exercise SSE, PostgreSQL, Kafka or forced termination. Record each result separately.

Historical H2 2.3.232 investigations reproduced SQLState 90097 after clean close and two direct JDBC write-readiness regressions passed. These findings and the earlier HTTP 500 remain in [Phase 4](PHASE-4.md). Both packaged modes and Windows forced-exit recovery still lack a passing current run.
