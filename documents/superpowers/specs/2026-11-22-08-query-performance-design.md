# Query performance and loading design

Staff reported a visible wait of about one second with few records. The affected route, environment, and timing breakdown are unknown. This design covers the dashboard, employee and partner registers and profiles, deployments, contract expiration, and administration. Start by measuring the reported journey alongside these routes.

## Current request paths

| Path | Observed in the code | Measure first |
|---|---|---|
| Workspace navigation | Module and record links load a new document. `App` waits for `/api/session` before it mounts the destination and starts its reads. | Document load, session duration, time until the first page request starts, and time until the primary content renders. |
| Protected API calls | Each request looks up the session, account, and role before the route handler runs. | Session lookup duration and emitted SQL statement count per request. Separate warm reads from the first connection. |
| Dashboard and expiration | The dashboard starts totals, reminder rows, and partner choices independently when granted. Dashboard counts and reminder metadata are read in a transaction. Contract expiration can request queue rows and both totals in one snapshot. | Response timing, SQL statements, transaction time, payload sizes, and which data is on the initial render path. |
| Registers and deployment search | Register search uses a 250 ms debounce. Deployment status filtering happens after the database returns deployments and both related records. The employee picker limits typed results after download. | Debounce time, API time, rows fetched versus returned, and transfer size. |
| Supporting data | Partner profiles mount deployment history while it is collapsed. The deployments register fetches the complete partner directory even with its filter panel closed. Staff accounts wait for both accounts and role choices before displaying rows. | Requests needed for initial content versus requests for a later interaction. |

## Acceptance requirements

| ID | Requirement | Acceptance |
|---|---|---|
| PERF-1 | Establish a repeatable baseline and separate browser, network, authorization, and database time. | Record p50/p95, request count, response bytes, and SQL statement count for primary journeys. Capture both small-fixture and projected-volume runs. |
| PERF-2 | Remove avoidable request sequencing and work from the initial render path. | Signed-in module and detail navigation can update in the existing document and start the newly authorized screen's reads without a separate `/api/session` round trip. Every protected request still evaluates current access on the server. Deep links, reload, sign-in/out, browser history, filter URLs, and scroll/focus return continue to work. Collapsed history and unopened optional picker data are fetched when needed. |
| PERF-3 | Keep query and response costs bounded as records grow. | Optimize the reads that miss the budget or fetch excess rows, using measured SQL and plans. Preserve sorting, literal case-insensitive search, Manila dates, grants, reminder freshness and snapshot consistency. Any list pagination preserves discoverability and distinguishes returned rows from matching totals. |
| PERF-4 | Show useful loading feedback. | The first pending read paints a responsive skeleton with an accessible status. Placeholders have no focusable controls and are hidden from assistive technology. Use static placeholders when reduced motion is requested. Keep available rows visible on refresh, and resolve loading into records, a successful empty state, an unavailable reminder snapshot, or the existing error state. |

## Proposed performance budgets

Measure a production build over the office LAN with the API and database placement recorded. Cold navigation means a fresh document with an existing session cookie. Warm navigation means moving within the signed-in workspace. Report process-cold requests separately so setup time stays visible. Use the same browser, fixture, concurrency, and network profile for before/after comparisons.

| Metric | Initial target |
|---|---:|
| Warm module or detail navigation to primary content, p95 | ≤ 350 ms |
| Cold navigation to primary content, p95 | ≤ 600 ms |
| Protected list/detail API response, p95 | ≤ 200 ms |
| Last search keystroke to settled results, including the current debounce, p95 | ≤ 550 ms |
| Route ready to paint to visible loading state on a deliberately slow response | ≤ 100 ms |

Primary content means dashboard totals, profile details, or the first usable list/empty state for the destination. Also time reminder rows, roster, and opened history independently. These are proposed budgets. The reported one-second wait has no instrumented baseline yet.

## Data and authorization

- Keep protected responses `Cache-Control: no-store` and preserve source and linked-data grants, live account/role checks, expiry, and sign-out behavior. If navigation reuses loaded data in memory, key it by account, authorization scope, and normalized request, clear it on account or grant changes and sign-out/expiry, and invalidate affected reads after writes. Validate concurrent responses and permission errors before displaying data.
- Take one Manila office date for each date-dependent read. Deployment filters, inclusive intervals, and completed rows must agree with the shared classifier. Retain one committed view of dashboard counts and reminder metadata, including `null` before the first successful check, zero after a successful empty check, and stale snapshots.
- Keep protected diagnostics free of credentials, cookies, names, identifiers, raw filter values, and SQL parameters. Record normalized route patterns, durations, status, bytes, and statement counts.

[Companion implementation plan](../plans/2026-11-22-08-query-performance.md)
