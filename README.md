# Workforce Deployment Management System

Internal office web application for managing employees, business partners and deployments. See the [MVP plan](documents/mvp-plan.md) for the stack, delivery schedule and acceptance criteria.

Designs and execution plans live under `documents/superpowers/`. Each pair shares a date and module name.

| Module | Implementation plan | Design specification |
|---|---|---|
| Employee management | [Plan](documents/superpowers/plans/2026-11-21-01-employee-management.md) | [Spec](documents/superpowers/specs/2026-11-21-01-employee-management-design.md) |
| Business partner management | [Plan](documents/superpowers/plans/2026-11-21-02-business-partner-management.md) | [Spec](documents/superpowers/specs/2026-11-21-02-business-partner-management-design.md) |
| Employee deployment management | [Plan](documents/superpowers/plans/2026-11-21-03-employee-deployment-management.md) | [Spec](documents/superpowers/specs/2026-11-21-03-employee-deployment-management-design.md) |
| Contract expiration monitoring | [Plan](documents/superpowers/plans/2026-11-21-04-contract-expiration-monitoring.md) | [Spec](documents/superpowers/specs/2026-11-21-04-contract-expiration-monitoring-design.md) |
| Authentication and role management | [Plan](documents/superpowers/plans/2026-11-21-05-authentication-and-role-management.md) | [Spec](documents/superpowers/specs/2026-11-21-05-authentication-and-role-management-design.md) |
| Dashboard | [Plan](documents/superpowers/plans/2026-11-21-06-dashboard.md) | [Spec](documents/superpowers/specs/2026-11-21-06-dashboard-design.md) |

## Run the staff registers locally

Use Node 24.15 or newer, pnpm 10.33.2 and PostgreSQL. From the repository root, set `DATABASE_URL` to a development database that the application can migrate.

```sh
pnpm install --frozen-lockfile
pnpm generate
pnpm migrate
```

Create each staff account once. The following zsh commands prompt for a password of at least 12 characters without echoing it. Use `viewer` in place of `hr` when provisioning a read-only account.

```zsh
read -rs 'staff_password?HR password: '
print -rn -- "$staff_password" | pnpm account office-hr hr
unset staff_password
pnpm dev
```

Open the Vite address printed in the terminal and sign in. The web app proxies `/api` to the local API on port 3001. Employee and partner profile and edit URLs support direct navigation and refresh.

Open **Business partners** to search the directory by name, filter by status, and view a partner profile. The stock HR role can maintain partners and view their current deployment rosters. The stock Viewer role can read partner profiles. Named rosters require partner, employee, and deployment read grants.

For regression checks, export `DATABASE_URL` pointing to a separate, disposable PostgreSQL database. The suite uses employee identifier `0017` and cleans up its own fixtures.

```sh
pnpm migrate
pnpm test
pnpm build
```
