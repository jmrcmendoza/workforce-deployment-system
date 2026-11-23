# Scheduled and on-demand database backups

Back up the Workforce Deployment Management System PostgreSQL database every day at **7:00 AM Philippine time**, including weekends. The API starts the cron schedule when it starts on a configured host. An authorized host operator can also create a backup immediately with `pnpm backup`.

## Schedule and startup

Register `0 7 * * *` with `Asia/Manila` in `apps/api/src/server.ts`, the entry point shared by development and production. Use the cron library's explicit time zone option so the schedule works on a host set to UTC. Register one scheduler per enabled API process after database initialization. The frontend and PostgreSQL service have no scheduler startup duties. [Node-cron scheduling options](https://www.nodecron.com/scheduling-options.html)

Before 7:00 AM, startup arms the next run. At or after 7:00 AM, startup also attempts the current Manila day's backup if its completed archive is missing. Skip earlier missed days. The cron callback and startup check use the same daily archive name, so an API restart around 7:00 AM cannot publish a second scheduled archive for that day. On `SIGINT` or `SIGTERM`, stop the cron schedule, cancel pending retries and end any active backup before the API finishes shutdown.

## Run a backup on demand

From the repository root, `pnpm backup` runs the same backup routine against the configured `DATABASE_URL` and exits after the attempt. Run it under the host service identity or an operator context with equivalent access to the configured database and backup directory. The command reports the completed archive path and exits with status `0` on success. It returns a nonzero status and an actionable message on failure or if a backup is already running. A manual run creates its own archive and leaves the day's scheduled run eligible.

Scheduled and manual runs share a PostgreSQL advisory lock for the source database. Hold it on a dedicated connection through archive publication, and release it on completion or failure. If contention delays a scheduled run, retry every five minutes for up to one hour while its Manila date is still current. Log a missed run after that window. A dump or validation failure is logged for operator action. A subsequent same-day API restart can catch up if the daily archive is still missing. [PostgreSQL advisory locks](https://www.postgresql.org/docs/17/functions-admin.html#FUNCTIONS-ADVISORY-LOCKS)

## Create and store archives

- **Source.** Take a full logical dump of the single database named in `DATABASE_URL`, including the application schema and data. The office host uses PostgreSQL 17 and needs `pg_dump` and `pg_restore` from the PostgreSQL 17 client tools on the API service's `PATH`. The archive covers the application database. Prepare cluster-level roles and extension packages separately when provisioning a restore target. [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html)
- **Destination.** Set `BACKUP_DIR` to a private absolute directory dedicated to one database, such as `/var/lib/wdms/backups` on the office host. Provision it with mode `0700` and ownership by `wdms`. Keep it on a persistent volume outside the checkout and the web root. Setting `BACKUP_DIR` enables scheduled backups. Leaving it unset keeps scheduling disabled and makes the manual command report missing configuration. Archives share the failure risk of their storage volume.
- **Credentials.** Support the project's direct, single-host TCP connection URL. Map its connection settings explicitly and reject unsupported connection options with a configuration error. Start `pg_dump` without a shell and with password prompting disabled. Supply the password through a temporary `0600` libpq password file in a private work directory. Give the child only the environment it needs and keep the URL, password, and raw child output out of operational logs. [PostgreSQL password file](https://www.postgresql.org/docs/17/libpq-pgpass.html)
- **Publication.** Write a PostgreSQL custom-format dump into a private work directory on the backup volume. Require a successful dump, a nonempty file and a successful `pg_restore --list` before publishing it atomically as a `0600` file without overwriting an existing archive. Use `wdms-daily-YYYY-MM-DD.dump` for the scheduled Manila date and `wdms-manual-<UTC timestamp>-<unique suffix>.dump` for operator runs. A completed daily archive also records that the scheduled slot succeeded. [PostgreSQL pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) · [PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)
- **Failure and retention.** Bound the connection, dump and shutdown waits. Clean up temporary files on exit and handle abandoned work directories on a later run. A failed or cancelled run publishes no archive and preserves existing backups. After successful publication, prune completed daily archives whose Manila date is at least 30 days old. Leave manual archives under operator control. Log cleanup failures separately from the dump result.

Use the API's service logs to record the trigger, scheduled date when applicable, result, duration and completed archive name and size. Report configuration, client tool, connection, disk and archive errors without exposing credentials or database contents. Backup setup and run failures leave API serving available.

## Restore verification

Use `pg_restore --list` for a quick archive check. Before rollout, restore an archive to a new, isolated PostgreSQL 17 database with `pg_restore --exit-on-error`. Use synthetic source data and verify employee, partner and deployment relationships, account and role records, and Prisma migration history. Before making an actual recovered database available to staff, clear restored application sessions so staff sign in again. [PostgreSQL pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html)

## Acceptance criteria

| Check | Pass condition |
| --- | --- |
| Startup and schedule | Starting the configured API at 6:59 AM Manila registers the job without an early dump. It runs at 7:00 AM on a UTC host. Starting the API after 7:00 AM creates the day's archive if it is missing. |
| Restart and overlap | A restart after success keeps the original daily archive. Concurrent API and CLI runs use the same lock. A scheduled trigger delayed by a manual backup can run after the lock clears. |
| Manual command | `pnpm backup` publishes a unique archive and prints its path on success. Missing configuration, contention and execution failures return nonzero. |
| Failure and shutdown | An unavailable database, missing binary, unwritable destination, invalid dump or interrupted child produces no completed archive. Logs identify the failure, and the API can still serve requests when the failure is confined to backups. Shutdown cancels active and pending backup work. |
| Permissions and retention | The service account can restore a `0600` archive from the private directory. Successful publication prunes only expired daily archives. Manual archives, recent daily archives and unrelated files survive. |
| Restore | A completed dump restores into an isolated database and passes the relationship, account, role and migration-history checks. |

[Implementation plan](../plans/2026-11-23-11-database-backups.md)
