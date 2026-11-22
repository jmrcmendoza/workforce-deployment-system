# Mobile workspace and iPhone 12 implementation plan

Deliver the dashboard and compact navigation fixes first. Use the same iPhone 12 Safari release check to catch shared layout and interaction defects across the signed-in workspace and sign-in. The work is in the web app and keeps the existing routes, API contracts, permissions and Manila date rules.

## 1. Reproduce and record the Safari issue

- [ ] On an iPhone 12, open the reported deployed dashboard in Safari. Record the revision or asset fingerprint, iOS version, orientation, Page Zoom, pinch state, Safari toolbar state and the steps leading to clipping. Compare a fresh load at 100%, the reported settings if known, and search focus with the keyboard open. Capture screenshots using non-sensitive fixture data where possible.
- [ ] Use Safari Web Inspector to record `document.documentElement.clientWidth`, `scrollWidth`, and `visualViewport` width, scale and offsets before and during the symptom. Compare right edges of the compact header button, office date, right-hand tile and search field with both viewports. If the document is wider than the layout viewport, trace the first overflowing element and its computed width, intrinsic size and parent layout. If only the visual viewport shrinks, isolate whether focus, browser zoom or pinch triggers it. Compare the deployed asset with a local production build.
- [x] Compare the Chromium baseline with the same fixture in WebKit using the iPhone 12 profile. Measure the baseline and updated builds in iOS Simulator Safari.

**Starting points** `apps/web/index.html`, `apps/web/src/App.tsx`, `apps/web/src/Dashboard.tsx`, `apps/web/src/Reminders.tsx` and `apps/web/src/styles.css`.

## 2. Fix the dashboard and compact header

- [x] Reserve a 44 × 44 CSS px minimum menu target and allow the header title to wrap. Verify compact disclosure, focus return and permitted destinations with full-access and dashboard-only accounts and a long username.
- [x] Stack compact dashboard headings and timestamps. Use shrinkable tracks and wrapping tile text, with a one-column fallback below 328 CSS px of available grid width. Use the same tracks for skeletons and loaded content.
- [x] Stack dashboard expiration controls below 768 CSS px. Let shared register searches shrink with their containers and use at least 16 CSS px text in touch and compact fields. Keep page zoom enabled.
- [x] Check 320 and 390 CSS px with current and long fixture data. Confirm counts, timestamps, menu and controls fit at normal scale. Verify assignment links, Back navigation and keyboard dismissal in WebKit.

## 3. Verify shared compact workflows

- [x] At 390 CSS px, check sign-in, employee and partner lists and details, assignments and roster history, deployments, Contract expiration, staff accounts and role groups. Constrain compact deployment cards and employee suggestions so long values can wrap.
- [x] Exercise deployment filters, the calendar, employee selection, row actions and booking form dismissal at reduced portrait and landscape heights in WebKit. Keep the row menu in the visible viewport and use a scrollable single-column form at short touch viewport heights.
- [x] Check the navigation changeover at 767 and 768 CSS px and the table and centered dialog at 1280 CSS px.

**Starting points** `apps/web/src/components/ui/FilterPanel.tsx`, `Dialog.tsx`, `DateField.tsx`, `EmployeePicker.tsx`, `RowActions.tsx` and the responsive record styles in `apps/web/src/styles.css`.

## 4. Add regression coverage and verify the release

- [x] Add a production-build WebKit regression with synthetic API responses. Assert dashboard dimensions, role access, loading and retry behavior, long record reflow, compact workflow actions and desktop behavior.
- [x] Run the web build, unit tests and browser regression suite.
- [ ] Complete the [release acceptance checks](../specs/2026-11-22-09-mobile-workspace-design.md#release-acceptance) on a physical iPhone 12 over a test deployment. Record the deployed revision, the tested iOS version, portrait and landscape screenshots, and the outcome of toolbar, keyboard, VoiceOver and zoom checks before declaring iPhone 12 support.

## Local verification

Both the baseline and the updated build measured 390 CSS px of layout and scroll width in Safari on an iPhone 12 simulator running iOS 26.5 at scale 1 with the toolbar visible. The updated view showed all six counts, the Manila date, the menu and the three filters within the horizontal bounds. The menu measured 44 × 44 CSS px and search text measured 16 CSS px. These measurements used synthetic administrator data. The deployed build and original clipping trigger still need the physical-device check.

WebKit 26.5 passed 13 production-build checks, including the 359/360 CSS px dashboard column transition and the 767/768 CSS px navigation transition. The nine web unit tests also passed. Run the browser checks with Playwright WebKit installed. [Playwright browser setup](https://playwright.dev/docs/browsers)

```sh
pnpm --filter @wdms/web exec playwright install webkit
pnpm --filter @wdms/web test:browser
pnpm --filter @wdms/web test
```

[Design and acceptance criteria](../specs/2026-11-22-09-mobile-workspace-design.md)
