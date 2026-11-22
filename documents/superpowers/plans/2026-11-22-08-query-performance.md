# Query performance implementation plan

The web app has loading skeletons and in-document workspace navigation. The first implementation removes requests from the initial render path and adds timing for protected API calls. The office-LAN baseline and SQL profiling remain open.

## 1. Establish the baseline (PERF-1)

- [ ] Reproduce the reported wait and record the route, deployment topology, browser, and fixture sizes. Include sign-in, signed-in cold open, warm module navigation, register search, profile open, and deployment/reminder filters. Use a small synthetic fixture and a fixture based on projected office volume. Run with one staff session and a representative concurrent workload.
- [x] Add opt-in server timing for authorization, the protected handler, and total API time. Run `PERFORMANCE_TIMING=1 pnpm dev` and inspect the `Server-Timing` response header in the browser's Network panel. The header contains fixed timing names and durations.
- [ ] Record browser navigation and first settled render, TTFB, API time, transaction time, request/statement counts, and bytes on the measured deployment. Track connection setup and scheduler overlap separately. Collect at least 30 samples per measured variant and publish p50/p95 for the same journeys before and after each change.
- [ ] Capture representative SQL and use `EXPLAIN (ANALYZE, BUFFERS)` for slow read statements on representative development or staging data. Review existing keys and indexes before proposing a migration.

**Starting points** `apps/web/src/App.tsx`, `apps/web/src/api.ts`, `apps/api/src/app.ts`, `apps/api/src/db.ts`, `apps/api/src/session.ts`.

## 2. Shorten the initial request path (PERF-2)

- [x] Route ordinary clicks on supported same-origin workspace links within the mounted app using the History API. Preserve direct URLs, native link actions for modified clicks, same-path query changes, Back/Forward, focus after navigation, list scroll restoration, and URL filters. Fetch `/api/session` on initial document load and existing access-refresh events.
- [x] Defer collapsed partner history and unopened deployment filter choices. Resolve an already-selected partner label with a single record read. Render staff account rows on their own response and enable edits and creations when role choices are available.
- [x] Check browser history, rapid navigation and cancellation, and grant changes and expiration with synthetic 403/401 responses. Compare the before/after request path and time to primary content for Employees → Deployments.
- [ ] Compare the office-LAN request counts and time to primary content for each route. Measure roster/profile sequencing and parallelize independent authorized reads where the trace justifies it.

**Starting points** `App.tsx`, `listReturn.ts`, `listFilters.ts`, `Partners.tsx`, `Deployments.tsx`, `Roles.tsx`.

### Synthetic navigation comparison

Two production bundles were tested in a headless browser with one employee, deployment, and partner, a fixed 180 ms session response, and fixed 90 ms page API responses. Each build ran 30 measured Employees → Deployments transitions after one warm-up. Timing ran from activating the workspace link to the first rendered deployment row. Request counts below cover document and API requests.

| Build | Document and API requests per transition | p50 | p95 |
|---|---:|---:|---:|
| Before | 4 | 304 ms | 313 ms |
| After | 1 | 102 ms | 106 ms |

The single request after the change was `/api/deployments`. The test used synthetic responses. Database time and office-LAN performance still need measurement.

## 3. Reduce measured database and payload costs (PERF-3)

- [ ] If authorization dominates, measure the current Prisma relation lookup and compare it with one narrow query joining session, account, and role. Keep expiry, deactivation, and role changes effective on the next protected request. Check database connection and pool timing before changing pool settings.
- [ ] Compare deployment SQL that applies status and overlap predicates before fetching with the current serializer results. Project only linked fields used by each read. Add server-side limits for picker search and consider pagination for large registers, with stable tie-breakers, a way to reach all matches, and an explicit total where the UI currently reports one.
- [ ] Profile reminder and dashboard transactions. Compare fewer SQL round trips or combined projections where latency warrants it. Preserve consistent snapshots, nullable pre-run counts, and Manila date rules. For expensive substring searches, compare candidate indexes on representative search terms and workload, including write costs. Apply only migrations supported by the measurements.
- [ ] Add focused regressions for any changed query, API contract or route lifecycle. Include all deployment statuses and date boundaries, literal wildcard characters and leading-zero identifiers, equal sort values and page boundaries, empty/unavailable/stale reminders, and cross-grant access checks. Compare the new traces against the spec budgets before rollout.

**Starting points** `apps/api/src/session.ts`, `deployments.ts`, `employees.ts`, `partners.ts`, `dashboard.ts`, `expiration.ts`, `apps/api/prisma/schema.prisma`, and the relevant API tests.

## 4. Verify loading UX (PERF-4)

- [x] Add shared responsive skeletons for the session check, dashboard totals, registers, details, history and roster, administration, and pending picker/settings controls.
- [x] Render list skeletons only until the first result exists. Keep the existing updating, error, retry, empty and reminder snapshot handling. Use static placeholders for reduced motion and hide decorative geometry from assistive technology.
- [x] Check the production build with delayed synthetic responses at desktop, tablet and phone widths. Exercise populated, empty, failed, retried and denied reads, retained rows during a filter update, and reduced motion.
- [ ] Repeat the browser checks with the measured environment on desktop and phone widths. Delay responses, then exercise successful, empty, failed, retried, and denied reads. Check that prior rows remain visible during filter updates, that placeholders are never keyboard targets, and that only real controls are interactive.

**Verification** Run `pnpm build` and `pnpm test` with the existing disposable test database setup. Run the production-build timing comparison after the navigation or query changes and report the largest remaining contributor for any journey over budget.

[Design and acceptance criteria](../specs/2026-11-22-08-query-performance-design.md)
