# Mobile workspace and iPhone 12 support specification

iPhone 12 Safari is the minimum device release check for the mobile workspace. Staff must be able to read the dashboard, reach authorized modules, and complete existing workflows in portrait and landscape. The first pass addresses the reported dashboard and shared navigation, then checks the same layout constraints on registers, details and forms.

## Dashboard findings

The November 22 iPhone screenshot shows the right-hand totals, the Manila office date and the search field cut off at the right edge. The compact header shows the page label, but the navigation button is outside the visible header area in the capture.

The current source sets a device-width viewport, displays a compact header below 768 CSS px and uses a two-column dashboard grid in that mode. A production build at `30a4672` with local synthetic dashboard data rendered at a layout width and document scroll width of 390 CSS px in Chromium mobile emulation. The cards, date, search and menu fit at default visual scale. The menu's measured target was 40 × 44 CSS px. At 1.15× visual scale, the layout still measured 390 CSS px and the visible width fell to about 339 CSS px, clipping the same right-hand areas. The build also fit at 320, 414, 767, 768, 844 and 1280 CSS px with the same fixture.

The screenshot's Safari version, Page Zoom, pinch scale and deployed revision are unconfirmed. The visual-scale comparison is a reproduction of the symptom in emulation. Confirm the Safari trigger and deployment revision before attributing the report to any one CSS rule.

## Supported layout and input

| Condition | Required behavior |
| --- | --- |
| iPhone 12 Safari | Verify at the device's 390 CSS px portrait width and the actual landscape content width. Measure the usable height with Safari's toolbar expanded, collapsed and with the keyboard open. Record the tested iOS version. [Playwright iPhone 12 device descriptor](https://github.com/microsoft/playwright/blob/main/packages/isomorphic/deviceDescriptorsSource.json) |
| Compact workspace | Below 768 CSS px layout width, show the compact header and navigation disclosure with 16 CSS px base side gutters. At 768 CSS px and above use the existing rail. Keep the selected destination reachable when rotating across the breakpoint. |
| Reflow and zoom | Exercise 320 CSS px for reflow. At normal scale the workspace scrolls vertically, with `scrollWidth` at most `clientWidth + 1` CSS px for rounding. Page zoom and enlarged text must keep content and controls reachable. Preserve pinch zoom and the ability to pan within a magnified page. [WCAG 2.2 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) |
| Touch and field focus | Give compact navigation, toolbar, form and row action controls at least 44 × 44 CSS px of tappable area. Use at least 16 CSS px text in mobile text-entry controls to avoid unintended focus magnification, and verify the actual focus behavior in Safari. Keep visible focus outlines and programmatic labels. [Apple interaction guidance](https://developer.apple.com/design/tips/) |

## MOB-01 Dashboard

- Place the Manila office date below the main Dashboard heading on compact screens. Allow it and the expiration check timestamp to wrap. Keep heading, date and totals in reading order.
- In compact mode, show the six totals in their existing order as two equal columns when the grid has at least 328 CSS px of available width, with a 12 CSS px gap. Below that width, flow into one column. At a 390 CSS px viewport with 16 CSS px side gutters, two 173 CSS px tiles fit. Keep the three-column grid at desktop widths. Allow labels and `Unavailable` to wrap without truncation or a fixed card height. Loading uses the same layout as loaded content.
- In the dashboard's expiration section, show the heading and timestamp above the controls. In compact mode, put expiration status, employee search and business partner controls in single-column reading and focus order. Each control fits the available width. The search has an accessible name that includes employee name or identifier. Rows retain employee and partner links, planned end and the time remaining or overdue.
- Keep current, stale, unavailable, empty, updating and error messages readable, with any Refresh, Retry or Clear filters action reachable. Preserve Manila dates, existing dashboard totals and the read grants required for named assignments.

## MOB-02 Navigation and shared layouts

- Give the compact page label room to wrap and reserve the full navigation hit area inside the right gutter. Keep Open navigation and Close navigation accessible by name. Opening moves focus to the first permitted destination when one exists. Selecting a destination closes the menu and moves focus into the destination. Escape and closing the disclosure return focus to the trigger. Preserve browser Back and Forward, direct URLs and existing list return behavior.
- Reflow register toolbars, filter chips, receipts, profile fields and long names, identifiers and emails inside their containers. Use the existing compact deployment cards and responsive records for employees, partners, assignments, history and administration. Preserve names, field labels, status, links and permitted actions in a usable reading and focus order. Preserve desktop tables at widths where the rail and table fit.
- Make sign-in fields, inline validation and account actions usable on touch. Keep fixed or full-screen surfaces clear of Safari chrome, the keyboard, the notch and the home indicator. Add safe-area padding where a surface extends into those areas. [WebKit safe-area guidance](https://webkit.org/blog/7929/designing-websites-for-iphone-x/)

## MOB-03 Filters and record forms

- Keep compact record forms single-column. The form body can scroll, and users can reach Close, Cancel and the primary action when the keyboard is open or dismiss it without losing the draft. Keep focus on or return it to a visible control on open, validation and dismissal. Existing save and discard behavior applies.
- Keep the filter panel, calendar, picker suggestions and row menus inside the usable viewport, including after rotation. Long lists can scroll vertically. Month navigation, selection and closing remain usable when the calendar has limited height. Preserve typed date entry and existing date rules. Applying a filter commits the draft; closing or canceling the panel leaves the applied filters intact.

## Release acceptance

| Check | Pass condition |
| --- | --- |
| Dashboard on iPhone 12 Safari | With Page Zoom at 100% and no pinch magnification, the full date, six tiles, navigation toggle and three expiration controls fit horizontally with both Safari toolbar states. Vertical scrolling reaches all content. Try pinch and Page Zoom separately, and record the settings used to reproduce any clipping. |
| Layout boundaries | At 320 and 390 CSS px, check one and two dashboard columns respectively. At 767 and 768 CSS px, check the menu-to-rail transition. Rotate the physical phone in both directions. The page fits at normal scale and essential controls remain visible or reachable with keyboard and zoom. |
| Account and data states | Use an administrator, a dashboard-only account and a signed-out session. Verify authorized navigation, dashboard totals and named assignment visibility. Cover loading, populated, empty, stale, unavailable and failed reads with usable retry and long synthetic labels and data. |
| Touch workflows | On the phone, sign in, open the menu, filter dashboard assignments, follow a record link and return. Search a register, apply and cancel filters, and exercise a deployment form with the keyboard, picker and calendar. Check that closing or rotating an overlay leaves the underlying workflow usable. |
| Accessibility and desktop | Check VoiceOver names and reading order on iPhone, and focus movement and Escape with a keyboard. Check tablet breakpoint behavior and a 1280 CSS px desktop with the rail, tables and standard dialogs. |

[Implementation plan](../plans/2026-11-22-09-mobile-workspace.md)
