# Workforce Deployment Management System

Internal office web application for managing employees, business partners and deployments. See the [MVP plan](documents/mvp-plan.md) for the stack, delivery schedule and acceptance criteria.

See the [CLI setup guide](documents/cli-setup.md) to run without Docker, seed the initial accounts and roles, and set up an office LAN host.

Designs and execution plans live under `documents/superpowers/`. Each pair shares a date and module name.

| Module | Implementation plan | Design specification |
|---|---|---|
| Employee management | [Plan](documents/superpowers/plans/2026-11-21-01-employee-management.md) | [Spec](documents/superpowers/specs/2026-11-21-01-employee-management-design.md) |
| Business partner management | [Plan](documents/superpowers/plans/2026-11-21-02-business-partner-management.md) | [Spec](documents/superpowers/specs/2026-11-21-02-business-partner-management-design.md) |
| Employee deployment management | [Plan](documents/superpowers/plans/2026-11-21-03-employee-deployment-management.md) | [Spec](documents/superpowers/specs/2026-11-21-03-employee-deployment-management-design.md) |
| Contract expiration monitoring | [Plan](documents/superpowers/plans/2026-11-21-04-contract-expiration-monitoring.md) | [Spec](documents/superpowers/specs/2026-11-21-04-contract-expiration-monitoring-design.md) |
| Authentication and role management | [Plan](documents/superpowers/plans/2026-11-21-05-authentication-and-role-management.md) | [Spec](documents/superpowers/specs/2026-11-21-05-authentication-and-role-management-design.md) |
| Dashboard | [Plan](documents/superpowers/plans/2026-11-21-06-dashboard.md) | [Spec](documents/superpowers/specs/2026-11-21-06-dashboard-design.md) |
| Workspace interface redesign | [Plan](documents/superpowers/plans/2026-11-21-07-workspace-interface-redesign.md) | [Spec](documents/superpowers/specs/2026-11-21-07-workspace-interface-redesign-design.md) |
| Query performance and loading | [Plan](documents/superpowers/plans/2026-11-22-08-query-performance.md) | [Spec](documents/superpowers/specs/2026-11-22-08-query-performance-design.md) |
| Mobile workspace and iPhone 12 support | [Plan](documents/superpowers/plans/2026-11-22-09-mobile-workspace.md) | [Spec](documents/superpowers/specs/2026-11-22-09-mobile-workspace-design.md) |
| Scheduled and on-demand database backups | [Plan](documents/superpowers/plans/2026-11-23-11-database-backups.md) | [Spec](documents/superpowers/specs/2026-11-23-11-database-backups-design.md) |
| Partner receivables | [Plan](documents/superpowers/plans/2026-11-23-12-partner-receivables.md) | [Spec](documents/superpowers/specs/2026-11-23-12-partner-receivables-design.md) |

## Run the staff registers locally

Use Node 24.15 or newer, pnpm 10.33.2 and PostgreSQL. From the repository root, set `DATABASE_URL` to a development database that the application can migrate.

```sh
pnpm install --frozen-lockfile
pnpm generate
```

The migration seeds the Administrator group with all grants and the HR group with permission to view, create and edit employee details. It also provisions the initial `admin` account when `INITIAL_ADMIN_PASSWORD` is supplied. Enter the generated password when prompted, using zsh:

```zsh
read -rs 'initial_admin_password?Initial admin password: '
INITIAL_ADMIN_PASSWORD="$initial_admin_password" pnpm migrate
unset initial_admin_password
pnpm dev
```

Running `pnpm migrate` without a password applies the database migrations. When the `admin` account already exists and is active in the Administrator group, rerunning the seed preserves its password. After signing in as `admin`, use **Administration** to create additional roles and staff accounts.

Open the Vite address printed in the terminal and sign in. The web app proxies `/api` to the local API on port 3001. Employee and partner profile and edit URLs support direct navigation and refresh.

Open **Business partners** to search the directory by name, filter by status, and view a partner profile. Named rosters require partner, employee, and deployment read grants.

Open **Receivables** with the partner and receivables view grants. The register starts with **All statuses** and supports partner, status, and due-date filters. Staff can also open a partner's balance summary from its profile. Administrator has all receivables grants. Use **Administration** to assign drafting, posting, payment, and correction grants to other roles.

For regression checks, export `DATABASE_URL` pointing to a separate, disposable PostgreSQL database. The suite uses employee identifier `0017` and cleans up its own fixtures.

```sh
pnpm migrate
pnpm test
pnpm build
```

Open **Deployments** with deployment, employee and partner read grants to inspect placements. Administrators can book active employees at active partners, extend planned dates, and record a final occupied day before today. Dates are inclusive. A completed placement retains its planned end. Overlapping employee periods return a conflict. The deployment migration reports existing conflicting IDs for review before adding its exclusion constraint.

Open **Contract expiration** to see deployments that are expiring soon or overdue. The API checks on startup and at midnight Manila time. The lead time defaults to 14 calendar days. Administrators can manage the lead time.

Set `BACKUP_DIR` to enable daily database backups at 7:00 AM Manila time when the API starts. Run `pnpm backup` for an on-demand archive. [Backup setup and restore](documents/cli-setup.md#back-up-and-restore-the-database)

### Project local database

The project container is `wdms-postgres-local` (PostgreSQL 17), bound to `127.0.0.1:55432` with persistent volume `wdms-postgres-local`. Start it after restarting Docker Desktop:

```sh
docker start wdms-postgres-local
```

The ignored `.env` uses `wdms_dev`; `.env.example` documents the local connection. Tests use the separate `wdms_test` database:

```sh
DATABASE_URL=postgresql://wdms:wdms_local_only@127.0.0.1:55432/wdms_test pnpm migrate
DATABASE_URL=postgresql://wdms:wdms_local_only@127.0.0.1:55432/wdms_test pnpm test
```
