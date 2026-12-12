# Phase 3 frontend verification

The working baseline was the Windows workspace. Before editing, 101 project files matched the available Desktop Sentinel IQ.zip byte for byte, 14 differed, and nine workspace files were absent from that archive. These counts exclude generated outputs, dependencies, databases and Git metadata. The workspace contained the Phase 2 changes and both recovery harness files.

## Commands executed in frontend

| Command | Result |
| --- | --- |
| npm install --save-dev jsdom@26 --fetch-retries=0 --fetch-timeout=5000 --no-audit --no-fund | Added the DOM test environment |
| npm test | Vitest 1.6.1, one suite, 10 passed, zero failed or skipped |
| npm run build | TypeScript passed. Vite 5.4.21 transformed 2,158 modules and emitted the production bundle in dist |

## Checks in useRealtimeStream.test.tsx

| Cases | Observed result |
| --- | --- |
| Real App under Strict Mode | One constructor call and ten distinct named listeners. Header and Dashboard reflected the same connection state across navigation. |
| Cleanup during backoff and with an open connection (two cases) | Registered listeners removed, connection closed once, pending retry and refresh canceled. |
| Backoff | Delays doubled from 1 to 16 seconds, remained capped and reset after open. |
| Parsing and identity | Greeting and heartbeat stayed outside the feed. Malformed frames were ignored. Lifecycle frames for one incident kept one domain ID and seven distinct delivery IDs. |
| Ingestion, anomaly, pipeline incident and lifecycle incident (four cases) | Each burst of 100 updates produced one invalidation after 600 ms. Assertions checked the exact affected cache entries and 50-message feed bound. |
| Reconnect | Active lists and details refetched once. The unrelated simulator query stayed fresh and an inactive event query became stale. |

Tests used React DOM in jsdom, a controlled EventSource and real TanStack Query cache and observers. React Router printed v7 advisory messages and Recharts reported zero chart dimensions in jsdom. Neither warning failed a check. These tests cover frontend behavior without running a packaged backend.

RecoveryProbe.java and windows_recovery.py were present in this directory. **Automatic H2 recovery after forced termination remains UNVERIFIED.** The earlier pre-termination evidence and permission diagnosis are recorded in the engineering progress log.
