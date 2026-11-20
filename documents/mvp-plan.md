# Workforce Deployment Management System MVP plan

The planning baseline is the WDMS MVP Implementation Plan v1.0. It targets a three-day AI-assisted development sprint for one office with approximately 600 employees, fewer than 100 partners and ten authorized users. The source estimates ₱10,000–₱15,000. Production release follows successful UAT and infrastructure checks. [Source writing block](https://chatgpt.com/library?file_id=libfile_29e537ead5288191abd8d2adbffc9d3f&account_id=personal)

Each dated design defines the module contract. Its companion plan maps individual requirements to files, checkbox tasks and verification commands. Start with Module 1, using the existing session foundation from Module 5.

| Module | Implementation plan | Design specification |
|---|---|---|
| Employee management | [Plan](superpowers/plans/2026-11-21-01-employee-management.md) | [Spec](superpowers/specs/2026-11-21-01-employee-management-design.md) |
| Business partner management | [Plan](superpowers/plans/2026-11-21-02-business-partner-management.md) | [Spec](superpowers/specs/2026-11-21-02-business-partner-management-design.md) |
| Employee deployment management | [Plan](superpowers/plans/2026-11-21-03-employee-deployment-management.md) | [Spec](superpowers/specs/2026-11-21-03-employee-deployment-management-design.md) |
| Contract expiration monitoring | [Plan](superpowers/plans/2026-11-21-04-contract-expiration-monitoring.md) | [Spec](superpowers/specs/2026-11-21-04-contract-expiration-monitoring-design.md) |
| Authentication and role management | [Plan](superpowers/plans/2026-11-21-05-authentication-and-role-management.md) | [Spec](superpowers/specs/2026-11-21-05-authentication-and-role-management-design.md) |
| Dashboard | [Plan](superpowers/plans/2026-11-21-06-dashboard.md) | [Spec](superpowers/specs/2026-11-21-06-dashboard-design.md) |

## Architecture

| Component | Technology and responsibility |
|---|---|
| Frontend application, apps/web | React, TypeScript, Vite, Tailwind CSS and shadcn/ui. Bundle screens and assets for LAN use. The frontend container serves the app and reverse-proxies same-origin API requests. |
| Backend application, apps/api | Node.js, TypeScript and REST. Own validation, sessions, permissions, deployments, dashboard queries and the daily reminder scheduler. |
| Storage | Private PostgreSQL container with a persistent volume. Use Prisma ORM and versioned migrations. |
| Shared and operational files | Keep API types and conventions in packages/shared, project documentation in documents/, and Docker Compose configuration and an environment example at the root. |

Office browsers reach one LAN address. Only the backend connects to PostgreSQL. The CEO uses a company-approved private VPN or secure gateway to the same application. Keep the API and database off the public internet.

## Delivery sequence

| Stage | Work | Evidence |
|---|---|---|
| Before development | Confirm minimum record fields, deactivation policy, single-assignment and completion rules, office date/time settings, reminder limits and initial access matrix. Agree on API models, response formats, session conventions and coding standards. | Developer and client can walk through a booking, an expiry and a CEO dashboard view with the same expected results. |
| Day 1 · Foundation and master data | Initialize both apps, PostgreSQL and Prisma. Build authentication foundations, layout and employee and partner management. | A user logs in and manages both registers in development. |
| Day 2 · Deployments and authorization | Implement date validation, history, role groups, protected endpoints, booking forms, role editor and permission-aware navigation. | HR creates and updates a placement. Both histories show it. Viewer writes are denied by the API. |
| Day 3 · Monitoring and delivery | Run daily expiration processing, expose reminder settings and dashboard summaries, complete forms, add critical assignment and authorization tests, and exercise Docker deployment and recovery. | Demonstrate a working build ready for UAT. Record outcomes of the module checks and any outstanding issues. |

The developer owns architecture, shared contract approval, integration, code review and deployment. Backend, frontend and QA work may proceed in parallel after those contracts are agreed. Review code handling credentials and employee writes before release.

## Acceptance and handover

Run the core staff workflows and dashboard count fixture. Verify allowed and denied actions, office LAN access from another workstation, and data persistence after a Compose restart. Back up the test database, restore it to a separate database and verify linked employee, partner and deployment records. Record the restore result. Hand over frontend and API sources, migrations, Compose configuration, environment and operating instructions, a working demonstration, known issues and follow-up tasks.

Day 3 targets UAT readiness. Production use requires successful workflow UAT, verified authentication and authorization, credential handling and tested recovery, plus a suitable office host and network permissions. CEO remote activation depends on the company's gateway and successful access checks.

Payroll, attendance and biometrics, document storage, email/SMS integrations, advanced reporting, complex approvals, historical migration and cleanup, native mobile apps, multi-branch operations and extensive UI customization are outside the three-day scope. See the [source cross-check](specification-cross-check.md) for changes from the previous plan.
