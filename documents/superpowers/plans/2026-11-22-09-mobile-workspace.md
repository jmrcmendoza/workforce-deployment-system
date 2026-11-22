# Mobile workspace and iPhone 12 implementation plan

Deliver the dashboard and compact navigation fixes first. Use the same iPhone 12 Safari release check to catch shared layout and interaction defects across the signed-in workspace and sign-in. The work is in the web app and keeps the existing routes, API contracts, permissions and Manila date rules.

## 1. Reproduce and record the Safari issue

- [ ] On an iPhone 12, open the reported deployed dashboard in Safari. Record the revision or asset fingerprint, iOS version, orientation, Page Zoom, pinch state, Safari toolbar state and the steps leading to clipping. Compare a fresh load at 100%, the reported settings if known, and search focus with the keyboard open. Capture screenshots using non-sensitive fixture data where possible.
- [ ] Use Safari Web Inspector to record `document.documentElement.clientWidth`, `scrollWidth`, and `visualViewport` width, scale and offsets before and during the symptom. Compare right edges of the compact header button, office date, right-hand tile and search field with both viewports. If the document is wider than the layout viewport, trace the first overflowing element and its computed width, intrinsic size and parent layout. If only the visual viewport shrinks, isolate whether focus, browser zoom or pinch triggers it. Compare the deployed asset with a local production build.
- [ ] Use the existing Chromium baseline as a comparison and run the same dashboard fixture in WebKit with the iPhone 12 profile. Capture browser engine, viewport and grants with the results. Real Safari sign-off covers toolbar, keyboard and zoom behavior.

**Starting points** `apps/web/index.html`, `apps/web/src/App.tsx`, `apps/web/src/Dashboard.tsx`, `apps/web/src/Reminders.tsx` and `apps/web/src/styles.css`.

## 2. Fix the dashboard and compact header

- [ ] Reserve a 44 × 44 CSS px minimum menu target and allow the header title to wrap. Check the compact disclosure and rail with the usual account, a dashboard-only account and a long username. Preserve focus and route transitions.
- [ ] Give the dashboard and its expiration section explicit compact heading and metadata layouts. Use shrinkable grid tracks and wrapping tile text. Follow the spec's two-column threshold and provide a one-column fallback. Verify the dashboard skeleton and loaded states use the same width rules.
- [ ] Stack and size the dashboard expiration controls to the content box below 768 CSS px. Scope the rules to the dashboard follow-up and share any verified generic control fix with Contract expiration and the registers. Remove an offending minimum width at the component that owns it. Keep page zoom enabled and fix any reproduced focus magnification at the field.
- [ ] Check 320 and 390 CSS px with current and long fixture data. Confirm the six counts, timestamps, menu and filter controls fit at normal scale. Verify the assignment links and keyboard behavior once the reported Safari trigger has been isolated.

## 3. Verify shared compact workflows

- [ ] At 390 CSS px, walk sign-in, employee and partner lists and details, deployments, Contract expiration, staff accounts and role groups. Include histories, rosters, loading and empty states, errors, receipts and long names or emails. Trace any overflow at its source. Use the current cards, records and shared components where they satisfy reflow and accessibility.
- [ ] Exercise deployment filters and booking with the keyboard open, including the calendar and employee picker. Verify panel and dialog body scrolling, reachable footers, tap targets, safe-area handling, validation, draft dismissal and focus return in both orientations. Reuse the current visual viewport handling and adjust it where a measured failure requires it.
- [ ] Repeat at 767, 768 and 1280 CSS px. Check the cutoff for navigation and the desktop table/dialog behavior after each shared style change. Fix any regressions that the mobile work introduces.

**Starting points** `apps/web/src/components/ui/FilterPanel.tsx`, `Dialog.tsx`, `DateField.tsx`, `EmployeePicker.tsx`, `RowActions.tsx` and the responsive record styles in `apps/web/src/styles.css`.

## 4. Add regression coverage and verify the release

- [ ] Add a focused production-build browser regression using synthetic session, dashboard, partner and reminder responses. At 390 and 320 CSS px and default scale assert the document width, tile count and layout, both edges of the compact menu and dashboard controls, and menu open and dismiss behavior. Verify a long fixture and dashboard-only grants. Choose a browser test entry point that can be rerun locally and in CI.
- [ ] Run `pnpm --filter @wdms/web build` and `pnpm --filter @wdms/web test`. Exercise the 767/768 transition and a 1280 CSS px desktop view against the built bundle. Record any regressions found and their verification results.
- [ ] Complete the [release acceptance checks](../specs/2026-11-22-09-mobile-workspace-design.md#release-acceptance) on a physical iPhone 12 over a test deployment. Record the deployed revision, the tested iOS version, portrait and landscape screenshots, and the outcome of toolbar, keyboard, VoiceOver and zoom checks before declaring iPhone 12 support.

[Design and acceptance criteria](../specs/2026-11-22-09-mobile-workspace-design.md)
