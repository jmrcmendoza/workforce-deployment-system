# Database backup implementation plan

Add daily 7:00 AM Manila backups to the API startup lifecycle and expose the same PostgreSQL backup routine through an on-demand CLI. [Design and acceptance criteria](../specs/2026-11-23-11-database-backups-design.md)

## 1. Build the backup routine and command

- [x] Add `apps/api/src/backup.ts` for configuration, archive creation and retention. Validate the project's `DATABASE_URL` format and the absolute, private `BACKUP_DIR`. Use one directory per database and test with separate directories and databases for development and regression checks.
- [x] Add a direct `pg` dependency to `apps/api/package.json` for a dedicated connection. Reserve a backup-specific advisory lock key distinct from the one in `apps/api/src/expiration.ts`. Acquire it before checking the final daily filename or starting a dump. Cancel on lock connection loss and close the connection in cleanup.
- [x] Spawn `pg_dump --format=custom --no-password` with explicit connection settings and a temporary password file. Apply a bounded connection timeout, table lock wait and overall run deadline. Preflight the client tools and handle process errors and cancellation. Check the finished archive with `pg_restore --list`, then publish it without replacing an existing file. Clean up privately scoped temporary artifacts and prune expired daily archives after successful publication.
- [x] Add `apps/api/src/backup-cli.ts` and `backup` scripts in the API and root `package.json` files so operators can run `pnpm backup` from the repository root. Follow the existing `account` command's `.env` loading convention. Return success only after publication and report busy, configuration and runtime failures without exposing credentials.

## 2. Start and stop the cron job with the API

- [x] Add `node-cron` to `apps/api/package.json` and update `pnpm-lock.yaml`. Implement `apps/api/src/backup-scheduler.ts` using `0 7 * * *` in `Asia/Manila`. Route the cron callback and same-day startup catch-up through the same routine. Reuse the office date helper in `apps/api/src/deployment-dates.ts` for the daily filename.
- [x] Add bounded retries for scheduled lock contention. Keep one pending retry per daily slot and stop retrying when its day or retry window ends. Log completed, failed and missed runs in the existing service output.
- [x] Wire the scheduler into `apps/api/src/server.ts` after API initialization. Keep startup responsive by running catch-up asynchronously. Add scheduler stop and child cancellation to the existing signal shutdown sequence with the HTTP server and reminder scheduler.

## 3. Verify backup and restore behavior

- [x] Add focused checks for Manila boundaries with the host set to UTC, the cron firing time, startup before and after 7:00 AM, restart deduplication, and cancellation of pending work on shutdown. Use a controllable clock so the checks run during ordinary `pnpm test`.
- [x] Test manual and scheduled overlap, missing tools, permission errors, database failure, invalid archives and an interrupted dump. Verify atomic publication, private permissions, sanitized messages, exit codes, and retention of recent daily archives and all manual archives.
- [x] Run `pnpm build` and `pnpm test` with a disposable database. Create a real dump of a seeded PostgreSQL 17 source and restore it into an empty, separately named database. Verify linked employee, partner and deployment records, accounts and roles, and migration history against the fixture. Record the archive date, restore result and checks in the rollout record.

On November 23, 2026, `pnpm build` and all 42 tests passed. A manual archive restored into an empty PostgreSQL 17 database with the synthetic employee, partner, deployment, account, role and session records, plus all nine migrations. A separate API startup produced the day's scheduled archive. Restarting the API preserved the original file, and the API continued serving requests after a backup failed because its destination was missing.

## 4. Enable and verify on the office host

- [x] Update `.env.example` and `documents/cli-setup.md` with the PostgreSQL client prerequisites, the private persistent directory, and `BACKUP_DIR` in the existing systemd service environment. Document a manual invocation under `wdms` using the same service configuration, where to find logs and archives, how to handle manual archive retention, and how to restore to a separately provisioned database.
- [ ] Provision the backup directory, confirm the client binaries are on the service account's `PATH`, set `BACKUP_DIR` in `/opt/wdms/.env`, and restart `wdms-api`. Verify scheduler registration in `journalctl -u wdms-api`, run one on-demand backup, confirm the next 7:00 AM Manila run or same-day startup catch-up, and check that restarting after the daily archive exists produces no duplicate.
