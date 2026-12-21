# Sentinel IQ desktop recovery

## Start the application

Use the single Desktop project at `C:\Users\Alok\OneDrive\Desktop\Sentinel IQ`.
This folder has no Git metadata. See [the latest local verification](WORKSPACE.md)
for the current package, test evidence and outstanding release checks.

* Double-click **Open-SentinelIQ-Demo.cmd** for temporary, empty in-memory storage.
  It opens the dashboard after the server reports readiness. Close the console to
  end the demo. Select the checkout outage in Simulator to generate example records.
* Use **Start-SentinelIQ.cmd** for a persistent session, then open
  [the dashboard](http://127.0.0.1:8080/dashboard). New local records live in
  `data/sentineliq.mv.db`. Use `Start-SentinelIQ.cmd --check` for package integrity.
  The first build can download dependencies. The local development server uses
  loopback only. Keep it private.
* Local file-backed H2 backups run after one minute and then hourly under
  `backups`. Keep a protected copy on separate storage. Monitor disk usage and
  prune only after testing a restore. The demo skips backups.

## What survived

The December 19 reconstruction started from all 174 tracked files at commit
`3941e2c`. The initial copies were individually hash-checked. Unpublished review
work was reconstructed from the conversation and surviving code. The three
earlier archives inspected contained older code and migrations. The surviving
siqgate volume archives correspond to disposable infrastructure tests. They
were left in place. No original local H2 database was located. Do not treat
the empty demo or generated examples as historical records.

If the original H2 file turns up, preserve it unchanged. Stop the application
and test a copy in a separate directory using the matching H2 release. For an
H2 backup use the H2 Restore tool into an empty directory. Confirm incidents,
audit history, pending receipts and a rollback write before changing any live
path. Keep the recovered source and new work separately backed up.

## Historical verification from the December 19 reconstruction

The earlier JAR SHA-256 was
`dcbae879d62868cf419f4a8d8cb6e794ed4fd9c30ebd16046eedc9261d023d81`.
Packaging skipped tests. Archive integrity, 119 compiled application files,
26 frontend files, eight resources and the POM matched the local build.
The launcher package check returned zero. Simulated launcher checks covered
503, DOWN, UP and premature exit. No real browser startup was confirmed.

The frontend build, type check and 36 tests passed. Four simulator tests passed.
Completed backend reports during recovery cover 12 passing tests in five suites,
including MockMvc dashboard and ingestion requests, H2 backup and restore,
certificate authorization, anomaly detection and redaction. These were staged
runs during reconstruction. They do not establish a clean full-suite result for
the final archive. Both Compose models passed configuration checks.

The managed shell attempted unexpected telemetry and automatic review stopped
the longer Maven and HTTPS runs. The Docker engine pipe was absent. Git Bash
could not initialize the Windows MSYS directory for the shell syntax check.
Live PostgreSQL, broker, Redis, restart, production mTLS, image audits, browser
screenshots and accessibility results remain unverified. The package still
uses Spring Framework 6.2.19. Reassess CVE-2026-59281, CVE-2026-47884 and
CVE-2026-47890 on an authorized patched dependency set before production.
The older README screenshot is historical. No GitHub changes were made.
